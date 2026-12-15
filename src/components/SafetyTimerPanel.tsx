import React, {useState} from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Info,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import type {ActiveSafetyTimer} from '../types/safety';
import {formatCountdownMs} from '../lib/safetyUtils';

interface SafetyTimerPanelProps {
  activeTimer: ActiveSafetyTimer | null;
  remainingMs: number;
  audioAlertsEnabled: boolean;
  onStartTimer: (minutes: number, label: string) => Promise<void>;
  onCancelTimer: (reason: 'completed' | 'cancelled') => Promise<void>;
  onExtendTimer: (extraMinutes: number) => Promise<void>;
  onEscalateExpiredTimer: () => Promise<void>;
  onToggleAudioAlerts: (enabled: boolean) => Promise<void>;
}

const PRESETS = [10, 15, 30, 45, 60];

export const SafetyTimerPanel: React.FC<SafetyTimerPanelProps> = ({
  activeTimer,
  remainingMs,
  audioAlertsEnabled,
  onStartTimer,
  onCancelTimer,
  onExtendTimer,
  onEscalateExpiredTimer,
  onToggleAudioAlerts,
}) => {
  const [selectedMinutes, setSelectedMinutes] = useState(30);
  const [customMinutes, setCustomMinutes] = useState('');
  const [label, setLabel] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setNotifPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      setNotifPermission('denied');
    }
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const minutes = customMinutes.trim() ? Number(customMinutes) : selectedMinutes;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240) {
      setFormError('Choose a duration between 1 and 240 minutes.');
      return;
    }
    setFormError(null);
    await onStartTimer(Math.round(minutes), label.trim() || 'Journey safety check-in');
    setLabel('');
    setCustomMinutes('');
  };

  const progressRatio = activeTimer
    ? Math.max(0, Math.min(1, remainingMs / (activeTimer.durationMinutes * 60 * 1000)))
    : 0;
  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Safety Timer</h1>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">
          Set an expected arrival countdown for walks, rides, or meetings. Your active deadline is
          saved locally in IndexedDB and restored automatically if you refresh the page.
        </p>

        {activeTimer ? (
          <div className="mt-6 flex flex-col items-center rounded-2xl bg-[#F8F9FA] p-6 text-center">
            {activeTimer.status === 'expired' ? (
              <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#BE123C]">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                <span>Safety timer expired — check in or escalate to SOS</span>
              </div>
            ) : (
              <p className="text-sm font-medium text-slate-700">{activeTimer.label}</p>
            )}

            <div className="relative my-4 flex h-44 w-44 items-center justify-center">
              <svg className="h-44 w-44 -rotate-90" viewBox="0 0 168 168" aria-hidden="true">
                <circle
                  cx="84"
                  cy="84"
                  r={ringRadius}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="8"
                />
                <circle
                  cx="84"
                  cy="84"
                  r={ringRadius}
                  fill="none"
                  stroke={activeTimer.status === 'expired' ? '#BE123C' : '#0F766E'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  className={`font-mono text-3xl font-bold tabular-nums ${
                    activeTimer.status === 'expired' ? 'text-[#BE123C]' : 'text-slate-900'
                  }`}
                  aria-live="polite"
                >
                  {formatCountdownMs(remainingMs)}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  {activeTimer.status === 'expired'
                    ? 'Time elapsed'
                    : `Ends ${new Date(activeTimer.expiresAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`}
                </span>
              </div>
            </div>

            {activeTimer.status === 'expired' ? (
              <div className="mt-4 grid w-full max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    void onEscalateExpiredTimer();
                  }}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#9F1239]"
                >
                  <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                  Open Emergency SOS
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onCancelTimer('completed');
                  }}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  <CheckCircle2 className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                  I&apos;m Safe — Dismiss
                </button>
              </div>
            ) : (
              <div className="mt-4 flex w-full max-w-md flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    void onCancelTimer('completed');
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59]"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  I&apos;m Safe — End Timer
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      void onExtendTimer(10);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-50"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add 10 min
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void onCancelTimer('cancelled');
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancel Timer
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleStart} className="mt-6 space-y-5">
            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900"
              >
                {formError}
              </p>
            )}

            <div>
              <span className="block text-xs font-medium text-slate-700">Quick duration</span>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {PRESETS.map((mins) => {
                  const active = !customMinutes.trim() && selectedMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => {
                        setSelectedMinutes(mins);
                        setCustomMinutes('');
                      }}
                      className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold transition-colors ${
                        active
                          ? 'border-[#0F766E] bg-[#0F766E] text-white'
                          : 'border-slate-200 bg-[#F8F9FA] text-slate-800 hover:border-slate-300'
                      }`}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="timer-custom-min" className="block text-xs font-medium text-slate-700">
                  Or custom minutes (1–240)
                </label>
                <input
                  id="timer-custom-min"
                  type="number"
                  min={1}
                  max={240}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  placeholder="e.g. 20"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0F766E]"
                />
              </div>

              <div>
                <label htmlFor="timer-label" className="block text-xs font-medium text-slate-700">
                  Journey or activity label
                </label>
                <input
                  id="timer-label"
                  type="text"
                  maxLength={80}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Walk from train station"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#115E59]"
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              Start Safety Timer
            </button>
          </form>
        )}
      </section>

      {/* Alert Settings & Honest Background Limitations */}
      <aside className="space-y-6 lg:col-span-5">
        <section className="rounded-3xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">Expiry Alerts</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Configure how SHIELD HER notifies you when a timer finishes.
          </p>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Browser Notifications</p>
                <p className="text-xs text-slate-600">
                  Status:{' '}
                  {notifPermission === 'granted'
                    ? 'Enabled'
                    : notifPermission === 'denied'
                      ? 'Blocked in browser settings'
                      : notifPermission === 'unsupported'
                        ? 'Not supported on this device'
                        : 'Not requested yet'}
                </p>
              </div>
              {notifPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => {
                    void requestNotifications();
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  Allow
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-4">
              <div>
                <p className="text-sm font-medium text-slate-900">In-App Audio Chime</p>
                <p className="text-xs text-slate-600">
                  Plays an offline tone when the timer reaches 00:00 while open.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={audioAlertsEnabled}
                onClick={() => {
                  void onToggleAudioAlerts(!audioAlertsEnabled);
                }}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  audioAlertsEnabled
                    ? 'border-[#0F766E] bg-[#0F766E] text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {audioAlertsEnabled ? (
                  <>
                    <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                    On
                  </>
                ) : (
                  <>
                    <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Muted
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="background-warning-heading"
          className="rounded-3xl border border-amber-200 bg-amber-50/70 p-6"
        >
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
            <div>
              <h2 id="background-warning-heading" className="text-sm font-semibold text-amber-950">
                Important: Browser Background Limitations
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-amber-900">
                Web apps cannot reliably wake a locked phone or run timers after you force-close the
                browser. Your timer deadline is preserved across refreshes, and will alert immediately
                when you return to SHIELD HER, but it will never automatically send an SMS in the
                background. Keep this tab open or set a native phone alarm as backup.
              </p>
            </div>
          </div>
        </section>
      </aside>
    </div>
  );
};
