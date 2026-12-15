import {
  clearSyncQueue,
  getOrCreateDeviceId,
  listIncidents,
  listSyncQueue,
  removeSyncQueueItem,
  saveIncident,
  saveSyncQueueItem,
} from './db';
import type {IncidentRecord, QueuedSyncAction, SyncEventPayload} from '../types/safety';

export interface BackendHealth {
  reachable: boolean;
  runtime?: string;
  javaBackendConfigured?: boolean;
  timestamp?: string;
}

export interface SyncFlushResult {
  syncedCount: number;
  remainingCount: number;
  error?: string;
}

/**
 * Strips all sensitive contact PII and raw GPS coordinates before creating a
 * privacy-minimized payload eligible for backend sync.
 */
export function buildMinimizedSyncPayload(
  incident: IncidentRecord,
  action: 'upsert' | 'delete'
): SyncEventPayload {
  if (action === 'delete') {
    return {
      clientEventId: incident.id,
      action: 'delete',
    };
  }

  const label =
    incident.type === 'safety_timer'
      ? incident.timerLabel
        ? `Safety timer: ${incident.timerLabel}`.slice(0, 120)
        : 'Safety timer check-in'
      : incident.type === 'voice_sos'
        ? 'Voice-triggered SOS event'
        : 'Emergency SOS event';

  return {
    clientEventId: incident.id,
    action: 'upsert',
    type: incident.type,
    status: incident.status,
    occurredAt: incident.createdAt,
    hasLocation: Boolean(incident.location),
    contactCountTargeted: incident.contactCountTargeted,
    summaryNote: label,
  };
}

export async function enqueueIncidentForSync(
  incident: IncidentRecord,
  action: 'upsert' | 'delete'
): Promise<QueuedSyncAction> {
  const item: QueuedSyncAction = {
    id: `sync_${incident.id}`,
    clientEventId: incident.id,
    action,
    payload: buildMinimizedSyncPayload(incident, action),
    queuedAt: new Date().toISOString(),
    attempts: 0,
  };
  await saveSyncQueueItem(item);
  return item;
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {reachable: false};
  }
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch('/api/health', {
      headers: {Accept: 'application/json'},
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    if (!res.ok) return {reachable: false};
    const data = (await res.json()) as {
      status?: string;
      runtime?: string;
      javaBackendConfigured?: boolean;
      timestamp?: string;
    };
    return {
      reachable: data.status === 'ok',
      runtime: data.runtime,
      javaBackendConfigured: Boolean(data.javaBackendConfigured),
      timestamp: data.timestamp,
    };
  } catch {
    return {reachable: false};
  }
}

export async function flushPendingSyncQueue(): Promise<SyncFlushResult> {
  const queue = await listSyncQueue();
  if (queue.length === 0) {
    return {syncedCount: 0, remainingCount: 0};
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      syncedCount: 0,
      remainingCount: queue.length,
      error: 'You are currently offline. Queued actions will sync automatically when connectivity returns.',
    };
  }

  const deviceId = await getOrCreateDeviceId();
  const batch = queue.slice(0, 50);

  try {
    const response = await fetch('/api/sync/batch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Device-Id': deviceId,
      },
      body: JSON.stringify({
        events: batch.map((item) => item.payload),
      }),
    });

    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as {error?: string};
      const message = errData.error || `Sync failed (HTTP ${response.status})`;
      for (const item of batch) {
        await saveSyncQueueItem({...item, attempts: item.attempts + 1, lastError: message});
      }
      return {syncedCount: 0, remainingCount: queue.length, error: message};
    }

    const result = (await response.json()) as {
      syncedIds: string[];
      rejectedIds: Array<{clientEventId: string; reason: string}>;
    };

    const syncedSet = new Set(result.syncedIds || []);
    const incidents = await listIncidents();
    const incidentMap = new Map(incidents.map((inc) => [inc.id, inc]));

    for (const item of batch) {
      if (syncedSet.has(item.clientEventId)) {
        await removeSyncQueueItem(item.id);
        const existing = incidentMap.get(item.clientEventId);
        if (existing && item.action === 'upsert') {
          await saveIncident({...existing, syncStatus: 'synced'});
        }
      } else {
        const rejection = (result.rejectedIds || []).find(
          (r) => r.clientEventId === item.clientEventId
        );
        await saveSyncQueueItem({
          ...item,
          attempts: item.attempts + 1,
          lastError: rejection?.reason || 'Rejected by server validation',
        });
      }
    }

    const updatedQueue = await listSyncQueue();
    return {
      syncedCount: syncedSet.size,
      remainingCount: updatedQueue.length,
    };
  } catch {
    return {
      syncedCount: 0,
      remainingCount: queue.length,
      error: 'Unable to reach the sync service. Pending actions remain safely queued on this device.',
    };
  }
}

export async function clearRemoteSyncedHistory(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    const deviceId = await getOrCreateDeviceId();
    const res = await fetch('/api/sync/records', {
      method: 'DELETE',
      headers: {'X-Device-Id': deviceId},
    });
    await clearSyncQueue();
    return res.ok;
  } catch {
    return false;
  }
}
