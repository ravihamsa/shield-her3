import React, {useState} from 'react';
import {
  AlertOctagon,
  Clock,
  Mic,
  MicOff,
  ShieldAlert,
  Users,
  ArrowRight,
  Check,
} from 'lucide-react';
import type {
  ActiveSafetyTimer,
  AppPreferences,
  AppTab,
  EmergencyContact,
} from '../types/safety';
import type {VoiceStatus} from '../hooks/useVoiceSOS';
import {formatCountdownMs} from '../lib/safetyUtils';
import {PWAInstallButton} from './PWAInstallButton';

interface SafetyDashboardProps {
  contacts: EmergencyContact[];
  activeTimer: ActiveSafetyTimer | null;
  remainingTimerMs: number;
  preferences: AppPreferences;
  voiceStatus: VoiceStatus;
  voiceError: string | null;
  lastHeard: string;
  isVoiceSupported: boolean;
  onStartVoice: () => void;
  onStopVoice: () => void;
  onUpdatePreferences: (next: AppPreferences) => Promise<void>;
  onTriggerManualSos: () => void;
  onQuickStartTimer: (minutes: number, label: string) => Promise<void>;
  onNavigate: (tab: AppTab) => void;
}

export const SafetyDashboard: React.FC<SafetyDashboardProps> = ({
  contacts,
  activeTimer,
  remainingTimerMs,
  preferences,
  voiceStatus,
  voiceError,
  lastHeard,
  isVoiceSupported,
  onStartVoice,
  onStopVoice,
  onUpdatePreferences,
  onTriggerManualSos,
  onQuickStartTimer,
  onNavigate,
}) => {
  const [phraseDraft, setPhraseDraft] = useState(preferences.voiceTriggerPhrase);
  const [phraseSaved, setPhraseSaved] = useState(false);

  const handleSavePhrase = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phraseDraft.trim();
    if (cleaned.length < 3) return;
    await onUpdatePreferences({...preferences, voiceTriggerPhrase: cleaned});
    setPhraseSaved(true);
    window.setTimeout(() => setPhraseSaved(false), 2000);
  };

  const voiceStatusLabel = (() => {
    switch (voiceStatus) {
      case 'listening':
        return `Listening for "${preferences.voiceTriggerPhrase}"`;
      case 'permission_denied':
        return 'Microphone permission blocked';
      case 'unsupported':
        return 'Voice recognition unavailable in this browser';
      case 'error':
        return 'Voice listener paused';
      default:
        return 'Microphone off';
    }
  })();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Primary Focal Anchor: Emergency SOS Hub */}
      <section
        aria-labelledby="sos-hub-heading"
        className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-lg">
            <h1 id="sos-hub-heading" className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Personal Safety Hub
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
              Trigger an emergency message with your GPS location and trusted contacts. A brief
              confirmation countdown prevents accidental alerts.
            </p>
          </div>
          <PWAInstallButton variant="subtle" />
        </div>

        {/* Dominant Emergency Trigger */}
        <div className="my-8 flex flex-col items-center justify-center rounded-2xl bg-[#F8F9FA] px-4 py-10 text-center">
          <button
            type="button"
            onClick={onTriggerManualSos}
            aria-label="Trigger Emergency SOS"
            className="group relative flex h-44 w-44 flex-col items-center justify-center rounded-full bg-[#BE123C] text-white shadow-lg shadow-rose-900/20 transition-transform duration-150 hover:bg-[#9F1239] active:scale-[0.97] sm:h-48 sm:w-48"
          >
            <AlertOctagon className="h-10 w-10" aria-hidden="true" />
            <span className="mt-2 font-display text-2xl font-bold tracking-tight">SOS</span>
            <span className="mt-0.5 text-xs font-medium text-rose-100">Tap for help</span>
          </button>

          <p className="mt-5 max-w-sm text-xs leading-relaxed text-slate-600">
            Includes a {preferences.sosCountdownSeconds}-second cancel window before capturing
            location and opening your SMS or share interface.
          </p>
        </div>

        {/* Readiness Summary Row (Clean unboxed metadata with hairline separators) */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onNavigate('contacts')}
            className="flex min-h-[56px] items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Trusted Contacts</p>
                <p className="text-xs text-slate-600">
                  {contacts.length === 0
                    ? 'None saved yet — add a contact'
                    : `${contacts.length} saved on this device`}
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('timer')}
            className="flex min-h-[56px] items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:bg-slate-50"
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  activeTimer?.status === 'expired'
                    ? 'bg-rose-50 text-[#BE123C]'
                    : activeTimer
                      ? 'bg-teal-50 text-[#0F766E]'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Safety Timer</p>
                <p className="font-mono text-xs tabular-nums text-slate-600">
                  {activeTimer
                    ? activeTimer.status === 'expired'
                      ? 'Timer expired — action needed'
                      : `${formatCountdownMs(remainingTimerMs)} remaining`
                    : 'No active countdown'}
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Secondary Column: Voice SOS & Quick Journey Timer */}
      <div className="space-y-6 lg:col-span-5">
        {/* Voice SOS Panel */}
        <section
          aria-labelledby="voice-sos-heading"
          className="rounded-3xl border border-slate-200 bg-white p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="voice-sos-heading" className="text-lg font-semibold text-slate-900">
                Voice SOS
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Works while this page remains open on supported browsers.
              </p>
            </div>
            <span className="text-xs font-medium text-slate-600">
              {voiceStatus === 'listening' ? 'Active' : 'Standby'}
            </span>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-4">
            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900">
              {voiceStatus === 'listening' ? (
                <Mic className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              ) : (
                <MicOff className="h-4 w-4 text-slate-500" aria-hidden="true" />
              )}
              <span>{voiceStatusLabel}</span>
            </div>

            {voiceStatus === 'listening' && lastHeard && (
              <p className="mt-2 truncate text-xs text-slate-600">
                Heard: &ldquo;{lastHeard}&rdquo;
              </p>
            )}

            {voiceError && (
              <p role="alert" className="mt-2 text-xs leading-relaxed text-amber-800">
                {voiceError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap gap-2.5">
              {voiceStatus === 'listening' ? (
                <button
                  type="button"
                  onClick={onStopVoice}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                  Stop Listening
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onStartVoice}
                  disabled={!isVoiceSupported}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  Start Voice Listener
                </button>
              )}

              <button
                type="button"
                onClick={onTriggerManualSos}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-[#BE123C] transition-colors hover:bg-rose-100 whitespace-nowrap"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                Manual SOS
              </button>
            </div>
          </div>

          <form onSubmit={handleSavePhrase} className="mt-4">
            <label htmlFor="voice-phrase-input" className="block text-xs font-medium text-slate-700">
              Voice trigger phrase
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="voice-phrase-input"
                type="text"
                value={phraseDraft}
                onChange={(e) => setPhraseDraft(e.target.value)}
                minLength={3}
                maxLength={50}
                placeholder="e.g. help me now"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E]"
              />
              <button
                type="submit"
                disabled={phraseDraft.trim().length < 3}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {phraseSaved ? (
                  <>
                    <Check className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                    Saved
                  </>
                ) : (
                  'Save'
                )}
              </button>
            </div>
          </form>
        </section>

        {/* Quick Journey Timer */}
        <section
          aria-labelledby="quick-timer-heading"
          className="rounded-3xl border border-slate-200 bg-white p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="quick-timer-heading" className="text-lg font-semibold text-slate-900">
              Quick Journey Timer
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('timer')}
              className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap"
            >
              Custom timer
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Start a check-in countdown before walking or commuting. Timer state survives page reloads.
          </p>

          {activeTimer ? (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-4">
              <p className="text-xs font-medium text-slate-600">
                {activeTimer.label || 'Active safety check-in'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {activeTimer.status === 'expired'
                  ? '00:00 — Expired'
                  : formatCountdownMs(remainingTimerMs)}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('timer')}
                className="mt-3 min-h-[44px] w-full rounded-xl bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
              >
                Manage Active Timer
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {[15, 30, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    void onQuickStartTimer(mins, `${mins}-minute journey check-in`);
                  }}
                  className="min-h-[48px] rounded-xl border border-slate-200 bg-[#F8F9FA] px-3 py-2 text-sm font-semibold text-slate-900 transition-colors hover:border-[#0F766E] hover:bg-teal-50/40"
                >
                  {mins} min
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
