export type IncidentType = 'sos' | 'safety_timer' | 'voice_sos';

export type IncidentStatus =
  | 'prepared'
  | 'share_opened'
  | 'cancelled'
  | 'location_failed'
  | 'timer_started'
  | 'timer_completed'
  | 'timer_expired'
  | 'timer_cancelled'
  | 'escalated';

export type SyncStatus = 'local_only' | 'queued' | 'synced' | 'sync_failed';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
  isPrimary: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocationSnapshot {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
  mapsUrl: string;
}

export interface IncidentRecord {
  id: string;
  type: IncidentType;
  status: IncidentStatus;
  createdAt: string;
  updatedAt: string;
  location?: LocationSnapshot;
  locationError?: string;
  messagePreview: string;
  contactNames: string[];
  contactCountTargeted: number;
  timerLabel?: string;
  timerDurationMinutes?: number;
  voiceTriggerMatched?: string;
  syncStatus: SyncStatus;
}

export interface ActiveSafetyTimer {
  id: string;
  label: string;
  durationMinutes: number;
  startedAt: number;
  expiresAt: number;
  status: 'active' | 'expired';
  alertSoundEnabled: boolean;
  notified: boolean;
}

export interface SyncEventPayload {
  clientEventId: string;
  action: 'upsert' | 'delete';
  type?: IncidentType;
  status?: IncidentStatus;
  occurredAt?: string;
  hasLocation?: boolean;
  contactCountTargeted?: number;
  summaryNote?: string;
}

export interface QueuedSyncAction {
  id: string;
  clientEventId: string;
  action: 'upsert' | 'delete';
  payload: SyncEventPayload;
  queuedAt: string;
  attempts: number;
  lastError?: string;
}

export interface AppPreferences {
  voiceTriggerPhrase: string;
  sosCountdownSeconds: number;
  autoQueueSync: boolean;
  audioAlertsEnabled: boolean;
  defaultSosNote: string;
}

export type AppTab = 'safety' | 'contacts' | 'timer' | 'history' | 'privacy';

export const DEFAULT_PREFERENCES: AppPreferences = {
  voiceTriggerPhrase: 'help me now',
  sosCountdownSeconds: 5,
  autoQueueSync: true,
  audioAlertsEnabled: true,
  defaultSosNote: 'I need assistance right now. Please check on me or contact local help.',
};
