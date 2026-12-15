import type {LocationSnapshot} from '../types/safety';

export function createId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${random}`;
}

/**
 * Strips any characters outside safe telephone URI symbols to prevent scheme or header injection.
 */
export function sanitizePhoneForUri(phone: string): string {
  const trimmed = phone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasLeadingPlus ? `+${digits}` : digits;
}

export function isValidPhoneInput(phone: string): boolean {
  const cleaned = sanitizePhoneForUri(phone);
  const digitCount = cleaned.replace(/\D/g, '').length;
  return digitCount >= 7 && digitCount <= 15;
}

export function buildSmsHref(phones: string[], body: string): string {
  const safePhones = phones.map(sanitizePhoneForUri).filter((p) => p.length >= 7);
  const recipientPart = safePhones.join(',');
  const encodedBody = encodeURIComponent(body);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const separator = isIOS ? '&' : '?';
  return `sms:${recipientPart}${separator}body=${encodedBody}`;
}

export function buildTelHref(phone: string): string {
  const safe = sanitizePhoneForUri(phone);
  return `tel:${safe}`;
}

export function buildEmergencyMessage(params: {
  customNote: string;
  location?: LocationSnapshot;
  locationError?: string;
  triggerSource: 'manual' | 'voice' | 'timer';
  timerLabel?: string;
}): string {
  const timeString = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  const header =
    params.triggerSource === 'timer'
      ? `SHIELD HER Alert (Safety timer expired${params.timerLabel ? `: ${params.timerLabel}` : ''})`
      : params.triggerSource === 'voice'
        ? 'SHIELD HER Emergency SOS (Voice Trigger)'
        : 'SHIELD HER Emergency SOS';

  const lines = [header, params.customNote.trim() || 'I need help. Please check on me immediately.'];

  if (params.location) {
    lines.push(
      `Location (${timeString}): ${params.location.latitude.toFixed(5)}, ${params.location.longitude.toFixed(5)} (±${Math.round(params.location.accuracyMeters)}m)`
    );
    lines.push(`Map: ${params.location.mapsUrl}`);
  } else {
    lines.push(`Time: ${timeString}`);
    lines.push(
      params.locationError
        ? `Location unavailable: ${params.locationError}`
        : 'Location was not attached to this message.'
    );
  }

  return lines.join('\n');
}

export interface LocationCaptureResult {
  location?: LocationSnapshot;
  error?: string;
}

export function captureCurrentLocation(timeoutMs = 10000): Promise<LocationCaptureResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve({error: 'Geolocation is not supported by this browser.'});
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const {latitude, longitude, accuracy} = position.coords;
        const mapsUrl = `https://www.openstreetmap.org/?mlat=${latitude.toFixed(6)}&mlon=${longitude.toFixed(6)}#map=16/${latitude.toFixed(6)}/${longitude.toFixed(6)}`;
        resolve({
          location: {
            latitude,
            longitude,
            accuracyMeters: accuracy,
            capturedAt: new Date().toISOString(),
            mapsUrl,
          },
        });
      },
      (err) => {
        switch (err.code) {
          case err.PERMISSION_DENIED:
            resolve({error: 'Location permission was denied. You can still send an SOS message without coordinates.'});
            break;
          case err.POSITION_UNAVAILABLE:
            resolve({error: 'Device location could not be determined right now.'});
            break;
          case err.TIMEOUT:
            resolve({error: 'Location request timed out. Try moving near a window or send without coordinates.'});
            break;
          default:
            resolve({error: 'Unable to retrieve your current location.'});
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 15000,
      }
    );
  });
}

export function playTimerExpiredAlert(): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tones = [784, 988, 784, 988];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.22);
      gain.gain.setValueAtTime(0.001, now + idx * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.22 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.22 + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.22);
      osc.stop(now + idx * 0.22 + 0.2);
    });
  } catch {
    // Ignore audio context blocks when autoplay policy restricts sound
  }
}

export function formatCountdownMs(ms: number): string {
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatTimestamp(iso: string): {date: string; time: string} {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return {date: 'Unknown date', time: ''};
  }
  return {
    date: d.toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'}),
    time: d.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'}),
  };
}

export function formatStatusLabel(status: string): string {
  const map: Record<string, string> = {
    prepared: 'SOS Prepared',
    share_opened: 'Share / SMS Opened',
    cancelled: 'Cancelled Before Sending',
    location_failed: 'Prepared Without Location',
    timer_started: 'Timer Started',
    timer_completed: 'Arrived Safely',
    timer_expired: 'Timer Expired',
    timer_cancelled: 'Timer Cancelled',
    escalated: 'Escalated to SOS',
  };
  return map[status] ?? status;
}
