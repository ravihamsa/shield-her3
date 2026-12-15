import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Strict validation for optional standalone Java Spring Boot backend URL from server env only
function resolveJavaBackendUrl(): string | null {
  const raw = process.env.JAVA_BACKEND_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

const JAVA_BACKEND_ORIGIN = resolveJavaBackendUrl();

type IncidentEventType = 'sos' | 'safety_timer' | 'voice_sos';
type IncidentStatus =
  | 'prepared'
  | 'share_opened'
  | 'cancelled'
  | 'location_failed'
  | 'timer_started'
  | 'timer_completed'
  | 'timer_expired'
  | 'timer_cancelled'
  | 'escalated';

interface SyncedRecord {
  clientEventId: string;
  deviceId: string;
  action: 'upsert' | 'delete';
  type: IncidentEventType;
  status: IncidentStatus;
  occurredAt: string;
  hasLocation: boolean;
  contactCountTargeted: number;
  summaryNote: string;
  syncedAt: string;
}

const ALLOWED_TYPES = new Set<IncidentEventType>(['sos', 'safety_timer', 'voice_sos']);
const ALLOWED_STATUSES = new Set<IncidentStatus>([
  'prepared',
  'share_opened',
  'cancelled',
  'location_failed',
  'timer_started',
  'timer_completed',
  'timer_expired',
  'timer_cancelled',
  'escalated',
]);
const DEVICE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const EVENT_ID_PATTERN = /^[a-zA-Z0-9_-]{4,80}$/;

// Privacy-minimized in-memory store scoped strictly by deviceId (mirrors Java SafetySyncService)
const deviceRecords = new Map<string, Map<string, SyncedRecord>>();
const MAX_RECORDS_PER_DEVICE = 250;

function extractValidatedDeviceId(req: Request): string | null {
  const raw = req.header('x-device-id');
  if (!raw || !DEVICE_ID_PATTERN.test(raw)) {
    return null;
  }
  return raw;
}

function getDeviceBucket(deviceId: string): Map<string, SyncedRecord> {
  let bucket = deviceRecords.get(deviceId);
  if (!bucket) {
    bucket = new Map<string, SyncedRecord>();
    deviceRecords.set(deviceId, bucket);
  }
  return bucket;
}

async function proxyToJavaBackend(req: Request, res: Response): Promise<boolean> {
  if (!JAVA_BACKEND_ORIGIN) return false;
  try {
    const targetUrl = new URL(req.originalUrl, JAVA_BACKEND_ORIGIN);
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const deviceId = req.header('x-device-id');
    if (deviceId && DEVICE_ID_PATTERN.test(deviceId)) {
      headers['X-Device-Id'] = deviceId;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(targetUrl.toString(), {
      method: req.method,
      headers,
      body:
        req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
          ? JSON.stringify(req.body ?? {})
          : undefined,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const bodyText = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.send(bodyText);
    return true;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '64kb'}));

  // Basic security headers safe for iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health endpoint
  app.get('/api/health', async (req: Request, res: Response) => {
    if (await proxyToJavaBackend(req, res)) return;
    res.json({
      status: 'ok',
      service: 'shield-her-sync-api',
      runtime: JAVA_BACKEND_ORIGIN ? 'java-fallback-node' : 'node-java-contract-bridge',
      javaBackendConfigured: Boolean(JAVA_BACKEND_ORIGIN),
      timestamp: new Date().toISOString(),
    });
  });

  // Batch sync endpoint for offline queue items (privacy-minimized: no phone numbers or raw coordinates stored)
  app.post('/api/sync/batch', async (req: Request, res: Response) => {
    if (await proxyToJavaBackend(req, res)) return;

    const deviceId = extractValidatedDeviceId(req);
    if (!deviceId) {
      res.status(400).json({error: 'Valid X-Device-Id header is required.'});
      return;
    }

    const body = req.body as {events?: unknown};
    if (!body || !Array.isArray(body.events)) {
      res.status(400).json({error: 'Request body must include an events array.'});
      return;
    }

    if (body.events.length > 50) {
      res.status(400).json({error: 'Maximum batch size is 50 events.'});
      return;
    }

    const bucket = getDeviceBucket(deviceId);
    const syncedIds: string[] = [];
    const rejectedIds: Array<{clientEventId: string; reason: string}> = [];
    const syncedAt = new Date().toISOString();

    for (const rawItem of body.events) {
      if (!rawItem || typeof rawItem !== 'object') {
        rejectedIds.push({clientEventId: 'unknown', reason: 'Invalid event payload.'});
        continue;
      }

      const item = rawItem as Record<string, unknown>;
      const clientEventId = typeof item.clientEventId === 'string' ? item.clientEventId.trim() : '';
      const action = item.action === 'delete' ? 'delete' : item.action === 'upsert' ? 'upsert' : null;

      if (!EVENT_ID_PATTERN.test(clientEventId)) {
        rejectedIds.push({clientEventId: clientEventId || 'unknown', reason: 'Invalid clientEventId format.'});
        continue;
      }

      if (!action) {
        rejectedIds.push({clientEventId, reason: 'Action must be upsert or delete.'});
        continue;
      }

      // Enforce privacy rule: reject payloads attempting to transmit sensitive contact PII
      if ('contacts' in item || 'phone' in item || 'phoneNumber' in item || 'latitude' in item || 'longitude' in item) {
        rejectedIds.push({
          clientEventId,
          reason: 'Sensitive contact details or raw coordinates are kept strictly on-device and not accepted by sync.',
        });
        continue;
      }

      if (action === 'delete') {
        bucket.delete(clientEventId);
        syncedIds.push(clientEventId);
        continue;
      }

      const type = item.type as IncidentEventType;
      const status = item.status as IncidentStatus;
      const occurredAt = typeof item.occurredAt === 'string' ? item.occurredAt : '';
      const parsedDate = Date.parse(occurredAt);
      const hasLocation = Boolean(item.hasLocation);
      const contactCountTargeted =
        typeof item.contactCountTargeted === 'number' &&
        Number.isInteger(item.contactCountTargeted) &&
        item.contactCountTargeted >= 0 &&
        item.contactCountTargeted <= 50
          ? item.contactCountTargeted
          : 0;
      const summaryNote =
        typeof item.summaryNote === 'string' ? item.summaryNote.trim().slice(0, 140) : '';

      if (!ALLOWED_TYPES.has(type) || !ALLOWED_STATUSES.has(status) || Number.isNaN(parsedDate)) {
        rejectedIds.push({clientEventId, reason: 'Invalid event type, status, or timestamp.'});
        continue;
      }

      if (bucket.size >= MAX_RECORDS_PER_DEVICE && !bucket.has(clientEventId)) {
        const oldestKey = bucket.keys().next().value;
        if (oldestKey) bucket.delete(oldestKey);
      }

      bucket.set(clientEventId, {
        clientEventId,
        deviceId,
        action: 'upsert',
        type,
        status,
        occurredAt: new Date(parsedDate).toISOString(),
        hasLocation,
        contactCountTargeted,
        summaryNote,
        syncedAt,
      });
      syncedIds.push(clientEventId);
    }

    res.json({
      syncedIds,
      rejectedIds,
      totalStoredForDevice: bucket.size,
      serverTimestamp: syncedAt,
    });
  });

  // List synced privacy-minimized records for this device
  app.get('/api/sync/records', async (req: Request, res: Response) => {
    if (await proxyToJavaBackend(req, res)) return;

    const deviceId = extractValidatedDeviceId(req);
    if (!deviceId) {
      res.status(400).json({error: 'Valid X-Device-Id header is required.'});
      return;
    }

    const bucket = deviceRecords.get(deviceId);
    const records = bucket
      ? Array.from(bucket.values()).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      : [];

    res.json({
      records,
      count: records.length,
      serverTimestamp: new Date().toISOString(),
    });
  });

  // Delete single synced record for this device
  app.delete('/api/sync/records/:clientEventId', async (req: Request, res: Response) => {
    if (await proxyToJavaBackend(req, res)) return;

    const deviceId = extractValidatedDeviceId(req);
    if (!deviceId) {
      res.status(400).json({error: 'Valid X-Device-Id header is required.'});
      return;
    }

    const rawEventId = req.params.clientEventId;
    const clientEventId = typeof rawEventId === 'string' ? rawEventId : '';
    if (!EVENT_ID_PATTERN.test(clientEventId)) {
      res.status(400).json({error: 'Invalid event ID.'});
      return;
    }

    const bucket = deviceRecords.get(deviceId);
    const deleted = bucket ? bucket.delete(clientEventId) : false;
    res.json({deleted, clientEventId});
  });

  // Clear all synced records for this device
  app.delete('/api/sync/records', async (req: Request, res: Response) => {
    if (await proxyToJavaBackend(req, res)) return;

    const deviceId = extractValidatedDeviceId(req);
    if (!deviceId) {
      res.status(400).json({error: 'Valid X-Device-Id header is required.'});
      return;
    }

    deviceRecords.delete(deviceId);
    res.json({cleared: true, serverTimestamp: new Date().toISOString()});
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SHIELD HER server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
