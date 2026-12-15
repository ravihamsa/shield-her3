import React, {useEffect, useState} from 'react';
import {
  CloudUpload,
  Download,
  Lock,
  MapPin,
  Mic,
  Bell,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {AppPreferences} from '../types/safety';
import {exportLocalBackup, isUsingMemoryFallback} from '../lib/db';
import type {BackendHealth} from '../lib/sync';
import {PWAInstallButton} from './PWAInstallButton';

interface PrivacyOfflinePanelProps {
  isOnline: boolean;
  pendingSyncCount: number;
  isSyncing: boolean;
  syncFeedback: string | null;
  backendHealth: BackendHealth;
  preferences: AppPreferences;
  onUpdatePreferences: (next: AppPreferences) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onWipeAllData: () => Promise<void>;
}

type PermState = 'granted' | 'denied' | 'prompt' | 'unknown';

export const PrivacyOfflinePanel: React.FC<PrivacyOfflinePanelProps> = ({
  isOnline,
  pendingSyncCount,
  isSyncing,
  syncFeedback,
  backendHealth,
  preferences,
  onUpdatePreferences,
  onSyncNow,
  onClearHistory,
  onWipeAllData,
}) => {
  const [geoPerm, setGeoPerm] = useState<PermState>('unknown');
  const [micPerm, setMicPerm] = useState<PermState>('unknown');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [permFeedback, setPermFeedback] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'history' | 'wipe' | null>(null);
  const [defaultNoteDraft, setDefaultNoteDraft] = useState(preferences.defaultSosNote);

  useEffect(() => {
    setDefaultNoteDraft(preferences.defaultSosNote);
  }, [preferences.defaultSosNote]);

  useEffect(() => {
    const queryPermissions = async () => {
      if (typeof navigator === 'undefined' || !navigator.permissions) return;
      try {
        const g = await navigator.permissions.query({name: 'geolocation'});
        setGeoPerm(g.state as PermState);
      } catch {
        setGeoPerm('unknown');
      }
      try {
        const m = await navigator.permissions.query({name: 'microphone' as PermissionName});
        setMicPerm(m.state as PermState);
      } catch {
        setMicPerm('unknown');
      }
    };
    void queryPermissions();
  }, []);

  const requestLocationPermission = () => {
    if (!('geolocation' in navigator)) {
      setPermFeedback('Geolocation is not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setGeoPerm('granted');
        setPermFeedback('Location permission granted for SOS preparation.');
      },
      () => {
        setGeoPerm('denied');
        setPermFeedback('Location permission was denied. You can update it in browser site settings.');
      },
      {timeout: 8000}
    );
  };

  const requestMicrophonePermission = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermFeedback('Microphone access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      stream.getTracks().forEach((t) => t.stop());
      setMicPerm('granted');
      setPermFeedback('Microphone permission granted for Voice SOS.');
    } catch {
      setMicPerm('denied');
      setPermFeedback('Microphone permission was denied. Update browser settings to enable Voice SOS.');
    }
  };

  const requestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotifPerm('unsupported');
      return;
    }
    const result = await Notification.requestPermission();
    setNotifPerm(result);
    setPermFeedback(
      result === 'granted'
        ? 'Notifications enabled for expired safety timers.'
        : 'Notifications were not enabled.'
    );
  };

  const handleExportData = async () => {
    const snapshot = await exportLocalBackup();
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shield-her-local-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const formatPermLabel = (p: string) => {
    if (p === 'granted') return 'Allowed';
    if (p === 'denied') return 'Blocked';
    if (p === 'prompt' || p === 'default') return 'Ask when used';
    if (p === 'unsupported') return 'Unsupported';
    return 'Managed by browser';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Privacy, Offline &amp; Preferences
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Control how SHIELD HER stores your information, handles permissions, and synchronizes
          offline actions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Offline & Sync Queue */}
        <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Offline Support &amp; Sync Queue</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Core features work without internet using service-worker caching and local IndexedDB.
              </p>
            </div>
            <PWAInstallButton variant="primary" />
          </div>

          <dl className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-[#F8F9FA] px-4 text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="flex items-center gap-2 text-slate-600">
                {isOnline ? (
                  <Wifi className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-4 w-4 text-amber-700" aria-hidden="true" />
                )}
                Network status
              </dt>
              <dd className="font-medium text-slate-900">{isOnline ? 'Online' : 'Offline'}</dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600">Local device storage</dt>
              <dd className="font-medium text-slate-900">
                {isUsingMemoryFallback() ? 'Session memory fallback' : 'IndexedDB active'}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600">Pending sync actions</dt>
              <dd className="font-mono font-medium tabular-nums text-slate-900">
                {pendingSyncCount}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600">Sync service</dt>
              <dd className="text-right text-xs font-medium text-slate-800">
                {backendHealth.reachable
                  ? backendHealth.runtime === 'java-spring-boot'
                    ? 'Connected (Java Spring Boot API)'
                    : 'Connected (Sync API ready)'
                  : 'Offline / queued locally'}
              </dd>
            </div>
          </dl>

          <div className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 p-4">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Queue anonymized incident timestamps for backend sync
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                When enabled, only event type, status, and timestamp are queued for sync. Contact
                names, phone numbers, and exact GPS coordinates stay strictly on your device.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.autoQueueSync}
              onClick={() => {
                void onUpdatePreferences({
                  ...preferences,
                  autoQueueSync: !preferences.autoQueueSync,
                });
              }}
              className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                preferences.autoQueueSync
                  ? 'border-[#0F766E] bg-[#0F766E] text-white'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {preferences.autoQueueSync ? 'Enabled' : 'Local Only'}
            </button>
          </div>

          {syncFeedback && (
            <p
              role="status"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
            >
              {syncFeedback}
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              void onSyncNow();
            }}
            disabled={isSyncing || pendingSyncCount === 0}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSyncing ? (
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <CloudUpload className="h-4 w-4" aria-hidden="true" />
            )}
            {isSyncing
              ? 'Synchronizing…'
              : pendingSyncCount > 0
                ? `Sync ${pendingSyncCount} Queued Action${pendingSyncCount === 1 ? '' : 's'}`
                : 'All Eligible Actions Synced'}
          </button>
        </section>

        {/* Permissions & SOS Timing */}
        <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Device Permissions</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Permissions are only requested when you choose to use location, voice, or timer
              notifications.
            </p>
          </div>

          {permFeedback && (
            <p
              role="status"
              className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900"
            >
              {permFeedback}
            </p>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-3.5">
              <div className="flex items-center gap-3">
                <MapPin className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Location</p>
                  <p className="text-xs text-slate-600">{formatPermLabel(geoPerm)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={requestLocationPermission}
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
              >
                Check
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-3.5">
              <div className="flex items-center gap-3">
                <Mic className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Microphone</p>
                  <p className="text-xs text-slate-600">{formatPermLabel(micPerm)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void requestMicrophonePermission();
                }}
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
              >
                Check
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-3.5">
              <div className="flex items-center gap-3">
                <Bell className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                <div>
                  <p className="text-sm font-medium text-slate-900">Notifications</p>
                  <p className="text-xs text-slate-600">{formatPermLabel(notifPerm)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void requestNotificationPermission();
                }}
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-slate-50"
              >
                Check
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <label htmlFor="sos-countdown-select" className="block text-xs font-medium text-slate-700">
              SOS confirmation countdown
            </label>
            <select
              id="sos-countdown-select"
              value={preferences.sosCountdownSeconds}
              onChange={(e) => {
                void onUpdatePreferences({
                  ...preferences,
                  sosCountdownSeconds: Number(e.target.value),
                });
              }}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0F766E]"
            >
              <option value={3}>3 seconds (fast cancel window)</option>
              <option value={5}>5 seconds (recommended)</option>
              <option value={8}>8 seconds (extra cancel window)</option>
            </select>

            <label htmlFor="default-sos-note" className="mt-4 block text-xs font-medium text-slate-700">
              Default emergency message note
            </label>
            <textarea
              id="default-sos-note"
              rows={2}
              maxLength={200}
              value={defaultNoteDraft}
              onChange={(e) => setDefaultNoteDraft(e.target.value)}
              onBlur={() => {
                if (defaultNoteDraft.trim() !== preferences.defaultSosNote) {
                  void onUpdatePreferences({
                    ...preferences,
                    defaultSosNote: defaultNoteDraft.trim() || preferences.defaultSosNote,
                  });
                }
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E]"
            />
          </div>
        </section>
      </div>

      {/* Privacy Principles & User Data Control */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-[#0F766E]" aria-hidden="true" />
              <h2>Privacy &amp; Safety Honesty</h2>
            </div>
            <ul className="space-y-2 text-sm leading-relaxed text-slate-600">
              <li className="flex items-start gap-2">
                <Lock className="mt-1 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span>
                  Your trusted contacts, phone numbers, and exact GPS coordinates are stored locally
                  on your device in IndexedDB and are excluded from server sync payloads.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Lock className="mt-1 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span>
                  SHIELD HER opens your device&apos;s SMS or sharing screen so you stay in control.
                  It never falsely claims that a text message was delivered or that emergency
                  dispatch was contacted.
                </span>
              </li>
            </ul>
          </div>

          <div className="flex flex-col justify-center gap-2.5 lg:col-span-5">
            <button
              type="button"
              onClick={() => {
                void handleExportData();
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Local Data (JSON)
            </button>

            {confirmAction === 'history' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onClearHistory();
                    setConfirmAction(null);
                  }}
                  className="min-h-[44px] flex-1 rounded-xl bg-[#BE123C] px-4 text-sm font-semibold text-white hover:bg-[#9F1239]"
                >
                  Confirm Clear History
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('history')}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                <Trash2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                Clear Incident History
              </button>
            )}

            {confirmAction === 'wipe' ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onWipeAllData();
                    setConfirmAction(null);
                  }}
                  className="min-h-[44px] flex-1 rounded-xl bg-[#BE123C] px-4 text-sm font-semibold text-white hover:bg-[#9F1239]"
                >
                  Confirm Wipe Everything
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmAction('wipe')}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-medium text-[#BE123C] hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Erase All Local &amp; Synced Data
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
