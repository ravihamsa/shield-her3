import {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  Clock,
  EyeOff,
  History,
  Shield,
  ShieldCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  DEFAULT_PREFERENCES,
  type ActiveSafetyTimer,
  type AppPreferences,
  type AppTab,
  type EmergencyContact,
  type IncidentRecord,
} from './types/safety';
import {
  clearActiveTimer,
  clearAllIncidents,
  getActiveTimer,
  getPreferences,
  listContacts,
  listIncidents,
  listSyncQueue,
  removeContact,
  removeIncident,
  saveActiveTimer,
  saveContact,
  saveIncident,
  savePreferences,
  wipeAllLocalData,
} from './lib/db';
import {
  checkBackendHealth,
  clearRemoteSyncedHistory,
  enqueueIncidentForSync,
  flushPendingSyncQueue,
  type BackendHealth,
} from './lib/sync';
import {createId, playTimerExpiredAlert} from './lib/safetyUtils';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {useVoiceSOS} from './hooks/useVoiceSOS';
import {SafetyDashboard} from './components/SafetyDashboard';
import {ContactsPanel} from './components/ContactsPanel';
import {SafetyTimerPanel} from './components/SafetyTimerPanel';
import {HistoryPanel} from './components/HistoryPanel';
import {PrivacyOfflinePanel} from './components/PrivacyOfflinePanel';
import {SOSFlowModal} from './components/SOSFlowModal';
import {DiscreetModeView} from './components/DiscreetModeView';

const NAV_ITEMS: Array<{id: AppTab; label: string; icon: typeof Shield}> = [
  {id: 'safety', label: 'Safety', icon: Shield},
  {id: 'contacts', label: 'Contacts', icon: Users},
  {id: 'timer', label: 'Timer', icon: Clock},
  {id: 'history', label: 'History', icon: History},
  {id: 'privacy', label: 'Privacy', icon: ShieldCheck},
];

export default function App() {
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<AppTab>('safety');
  const [isHydrating, setIsHydrating] = useState(true);
  const [discreetMode, setDiscreetMode] = useState(false);

  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [activeTimer, setActiveTimer] = useState<ActiveSafetyTimer | null>(null);
  const [remainingTimerMs, setRemainingTimerMs] = useState(0);
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({reachable: false});

  // SOS modal state
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosTriggerSource, setSosTriggerSource] = useState<'manual' | 'voice' | 'timer'>('manual');
  const [sosPhraseMatched, setSosPhraseMatched] = useState<string | undefined>(undefined);
  const [sosTimerLabel, setSosTimerLabel] = useState<string | undefined>(undefined);

  const preferencesRef = useRef(preferences);
  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  const refreshLocalState = useCallback(async () => {
    const [loadedContacts, loadedIncidents, loadedTimer, loadedQueue, loadedPrefs] =
      await Promise.all([
        listContacts(),
        listIncidents(),
        getActiveTimer(),
        listSyncQueue(),
        getPreferences(),
      ]);
    setContacts(loadedContacts);
    setIncidents(loadedIncidents);
    setActiveTimer(loadedTimer);
    setRemainingTimerMs(loadedTimer ? Math.max(0, loadedTimer.expiresAt - Date.now()) : 0);
    setPendingSyncCount(loadedQueue.length);
    setPreferences(loadedPrefs);
  }, []);

  const syncQueueNow = useCallback(async () => {
    setIsSyncing(true);
    const result = await flushPendingSyncQueue();
    setIsSyncing(false);
    setPendingSyncCount(result.remainingCount);
    if (result.error) {
      setSyncFeedback(result.error);
    } else if (result.syncedCount > 0) {
      setSyncFeedback(
        `Synchronized ${result.syncedCount} anonymized event${result.syncedCount === 1 ? '' : 's'} with the backend.`
      );
      const updatedIncidents = await listIncidents();
      setIncidents(updatedIncidents);
    } else {
      setSyncFeedback('Everything is up to date.');
    }
  }, []);

  // Initial IndexedDB hydration
  useEffect(() => {
    let active = true;
    const boot = async () => {
      await refreshLocalState();
      if (!active) return;
      setIsHydrating(false);
      const health = await checkBackendHealth();
      if (active) setBackendHealth(health);
    };
    void boot();
    return () => {
      active = false;
    };
  }, [refreshLocalState]);

  // Automatic queue synchronization when connectivity returns
  useEffect(() => {
    if (!isOnline) {
      setBackendHealth({reachable: false});
      return;
    }
    let cancelled = false;
    const onReconnect = async () => {
      const health = await checkBackendHealth();
      if (!cancelled) setBackendHealth(health);
      const queue = await listSyncQueue();
      if (!cancelled && queue.length > 0 && health.reachable) {
        await syncQueueNow();
      }
    };
    void onReconnect();
    return () => {
      cancelled = true;
    };
  }, [isOnline, syncQueueNow]);

  // Helper to persist incident locally and optionally enqueue anonymized sync
  const recordIncident = useCallback(
    async (record: IncidentRecord) => {
      const shouldQueue = preferencesRef.current.autoQueueSync;
      const toStore: IncidentRecord = {
        ...record,
        syncStatus: shouldQueue ? 'queued' : 'local_only',
      };
      await saveIncident(toStore);
      setIncidents(await listIncidents());

      if (shouldQueue) {
        await enqueueIncidentForSync(toStore, 'upsert');
        const q = await listSyncQueue();
        setPendingSyncCount(q.length);
        if (navigator.onLine) {
          void syncQueueNow();
        }
      }
    },
    [syncQueueNow]
  );

  const updateIncident = useCallback(
    async (record: IncidentRecord) => {
      const shouldQueue = preferencesRef.current.autoQueueSync;
      const toStore: IncidentRecord = {
        ...record,
        syncStatus: shouldQueue ? 'queued' : 'local_only',
      };
      await saveIncident(toStore);
      setIncidents(await listIncidents());

      if (shouldQueue) {
        await enqueueIncidentForSync(toStore, 'upsert');
        const q = await listSyncQueue();
        setPendingSyncCount(q.length);
        if (navigator.onLine) {
          void syncQueueNow();
        }
      }
    },
    [syncQueueNow]
  );

  // Safety Timer live countdown & expiry detection (persisted across page reloads)
  useEffect(() => {
    if (!activeTimer) {
      setRemainingTimerMs(0);
      return;
    }

    const tick = async () => {
      const remaining = Math.max(0, activeTimer.expiresAt - Date.now());
      setRemainingTimerMs(remaining);

      if (remaining === 0 && activeTimer.status === 'active') {
        const expiredTimer: ActiveSafetyTimer = {
          ...activeTimer,
          status: 'expired',
          notified: true,
        };
        setActiveTimer(expiredTimer);
        await saveActiveTimer(expiredTimer);

        if (preferencesRef.current.audioAlertsEnabled) {
          playTimerExpiredAlert();
        }

        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('SHIELD HER Safety Timer Expired', {
              body: `Your timer "${activeTimer.label}" has finished. Check in or open Emergency SOS.`,
              icon: '/pwa-192x192.png',
            });
          } catch {
            // Notification constructor may be restricted in some environments
          }
        }

        const now = new Date().toISOString();
        await recordIncident({
          id: createId('inc'),
          type: 'safety_timer',
          status: 'timer_expired',
          createdAt: now,
          updatedAt: now,
          messagePreview: `Safety timer "${activeTimer.label}" (${activeTimer.durationMinutes} min) expired without check-in.`,
          contactNames: [],
          contactCountTargeted: 0,
          timerLabel: activeTimer.label,
          timerDurationMinutes: activeTimer.durationMinutes,
          syncStatus: 'local_only',
        });
      }
    };

    void tick();
    const interval = window.setInterval(() => {
      void tick();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeTimer, recordIncident]);

  // Voice SOS integration
  const voice = useVoiceSOS({
    triggerPhrase: preferences.voiceTriggerPhrase,
    onTriggerMatched: (transcript) => {
      setDiscreetMode(false);
      setSosTriggerSource('voice');
      setSosPhraseMatched(transcript);
      setSosTimerLabel(undefined);
      setSosModalOpen(true);
    },
  });

  // Contact handlers
  const handleSaveContact = async (contact: EmergencyContact) => {
    await saveContact(contact);
    setContacts(await listContacts());
  };

  const handleDeleteContact = async (id: string) => {
    await removeContact(id);
    setContacts(await listContacts());
  };

  // Timer handlers
  const handleStartTimer = async (minutes: number, label: string) => {
    const startedAt = Date.now();
    const expiresAt = startedAt + minutes * 60 * 1000;
    const timer: ActiveSafetyTimer = {
      id: 'current',
      label,
      durationMinutes: minutes,
      startedAt,
      expiresAt,
      status: 'active',
      alertSoundEnabled: preferences.audioAlertsEnabled,
      notified: false,
    };
    await saveActiveTimer(timer);
    setActiveTimer(timer);
    setRemainingTimerMs(expiresAt - Date.now());

    const now = new Date().toISOString();
    await recordIncident({
      id: createId('inc'),
      type: 'safety_timer',
      status: 'timer_started',
      createdAt: now,
      updatedAt: now,
      messagePreview: `Started ${minutes}-minute safety timer: ${label}.`,
      contactNames: [],
      contactCountTargeted: 0,
      timerLabel: label,
      timerDurationMinutes: minutes,
      syncStatus: 'local_only',
    });
  };

  const handleCancelTimer = async (reason: 'completed' | 'cancelled') => {
    const previous = activeTimer;
    await clearActiveTimer();
    setActiveTimer(null);
    setRemainingTimerMs(0);

    if (previous) {
      const now = new Date().toISOString();
      await recordIncident({
        id: createId('inc'),
        type: 'safety_timer',
        status: reason === 'completed' ? 'timer_completed' : 'timer_cancelled',
        createdAt: now,
        updatedAt: now,
        messagePreview:
          reason === 'completed'
            ? `Marked safe and ended safety timer: ${previous.label}.`
            : `Cancelled safety timer: ${previous.label}.`,
        contactNames: [],
        contactCountTargeted: 0,
        timerLabel: previous.label,
        timerDurationMinutes: previous.durationMinutes,
        syncStatus: 'local_only',
      });
    }
  };

  const handleExtendTimer = async (extraMinutes: number) => {
    if (!activeTimer) return;
    const updated: ActiveSafetyTimer = {
      ...activeTimer,
      durationMinutes: activeTimer.durationMinutes + extraMinutes,
      expiresAt: activeTimer.expiresAt + extraMinutes * 60 * 1000,
      status: 'active',
      notified: false,
    };
    await saveActiveTimer(updated);
    setActiveTimer(updated);
    setRemainingTimerMs(Math.max(0, updated.expiresAt - Date.now()));
  };

  const handleEscalateExpiredTimer = async () => {
    const label = activeTimer?.label;
    await clearActiveTimer();
    setActiveTimer(null);
    setRemainingTimerMs(0);
    setSosTriggerSource('timer');
    setSosPhraseMatched(undefined);
    setSosTimerLabel(label);
    setSosModalOpen(true);
  };

  // History deletion
  const handleDeleteIncident = async (id: string) => {
    const existing = incidents.find((i) => i.id === id);
    await removeIncident(id);
    setIncidents(await listIncidents());

    if (existing && preferences.autoQueueSync) {
      await enqueueIncidentForSync(existing, 'delete');
      const q = await listSyncQueue();
      setPendingSyncCount(q.length);
      if (navigator.onLine) {
        void syncQueueNow();
      }
    }
  };

  const handleUpdatePreferences = async (next: AppPreferences) => {
    setPreferences(next);
    await savePreferences(next);
  };

  const handleClearHistory = async () => {
    await clearAllIncidents();
    await clearRemoteSyncedHistory();
    setIncidents([]);
    setPendingSyncCount(0);
    setSyncFeedback('Incident history cleared from this device.');
  };

  const handleWipeAllData = async () => {
    voice.stopListening();
    await wipeAllLocalData();
    await clearRemoteSyncedHistory();
    setContacts([]);
    setIncidents([]);
    setActiveTimer(null);
    setRemainingTimerMs(0);
    setPendingSyncCount(0);
    setPreferences(DEFAULT_PREFERENCES);
    setSyncFeedback('All local contacts, history, timers, and synced logs have been erased.');
  };

  const openManualSos = () => {
    setSosTriggerSource('manual');
    setSosPhraseMatched(undefined);
    setSosTimerLabel(undefined);
    setSosModalOpen(true);
  };

  if (discreetMode) {
    return (
      <>
        <DiscreetModeView
          onExitDiscreet={() => setDiscreetMode(false)}
          onSilentTriggerSos={() => {
            setDiscreetMode(false);
            openManualSos();
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20 md:pb-8">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('safety')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SHIELD HER
          </button>

          {/* Zone 2: 5 Concise Single-Line Nav Links (Desktop) */}
          <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative min-h-[44px] text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#0F766E]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#0F766E]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (Discreet Cover Screen) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setDiscreetMode(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <EyeOff className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              Discreet View
            </button>
          </div>
        </div>
      </header>

      {/* Non-intrusive Offline Banner */}
      {!isOnline && (
        <div
          role="status"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
            <span>
              Offline mode — SOS message preparation, saved contacts, timers, and history remain
              available locally.
            </span>
          </div>
        </div>
      )}

      {/* Expired Safety Timer Alert Bar (visible from any tab) */}
      {activeTimer?.status === 'expired' && (
        <div
          role="alert"
          className="border-b border-rose-200 bg-rose-50 px-4 py-3 text-rose-950"
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#BE123C]" aria-hidden="true" />
              <span>Safety timer &ldquo;{activeTimer.label}&rdquo; has expired.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleEscalateExpiredTimer();
                }}
                className="min-h-[38px] rounded-lg bg-[#BE123C] px-3.5 text-xs font-semibold text-white hover:bg-[#9F1239] whitespace-nowrap"
              >
                Open SOS
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCancelTimer('completed');
                }}
                className="min-h-[38px] rounded-lg border border-rose-300 bg-white px-3.5 text-xs font-semibold text-slate-900 hover:bg-rose-50 whitespace-nowrap"
              >
                I&apos;m Safe
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {isHydrating ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
            Loading your local safety workspace…
          </div>
        ) : (
          <>
            {activeTab === 'safety' && (
              <SafetyDashboard
                contacts={contacts}
                activeTimer={activeTimer}
                remainingTimerMs={remainingTimerMs}
                preferences={preferences}
                voiceStatus={voice.status}
                voiceError={voice.errorMessage}
                lastHeard={voice.lastHeard}
                isVoiceSupported={voice.isSupported}
                onStartVoice={() => {
                  void voice.startListening();
                }}
                onStopVoice={voice.stopListening}
                onUpdatePreferences={handleUpdatePreferences}
                onTriggerManualSos={openManualSos}
                onQuickStartTimer={async (minutes, label) => {
                  await handleStartTimer(minutes, label);
                  setActiveTab('timer');
                }}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'contacts' && (
              <ContactsPanel
                contacts={contacts}
                onSaveContact={handleSaveContact}
                onDeleteContact={handleDeleteContact}
              />
            )}

            {activeTab === 'timer' && (
              <SafetyTimerPanel
                activeTimer={activeTimer}
                remainingMs={remainingTimerMs}
                audioAlertsEnabled={preferences.audioAlertsEnabled}
                onStartTimer={handleStartTimer}
                onCancelTimer={handleCancelTimer}
                onExtendTimer={handleExtendTimer}
                onEscalateExpiredTimer={handleEscalateExpiredTimer}
                onToggleAudioAlerts={async (enabled) => {
                  await handleUpdatePreferences({...preferences, audioAlertsEnabled: enabled});
                }}
              />
            )}

            {activeTab === 'history' && (
              <HistoryPanel incidents={incidents} onDeleteIncident={handleDeleteIncident} />
            )}

            {activeTab === 'privacy' && (
              <PrivacyOfflinePanel
                isOnline={isOnline}
                pendingSyncCount={pendingSyncCount}
                isSyncing={isSyncing}
                syncFeedback={syncFeedback}
                backendHealth={backendHealth}
                preferences={preferences}
                onUpdatePreferences={handleUpdatePreferences}
                onSyncNow={syncQueueNow}
                onClearHistory={handleClearHistory}
                onWipeAllData={handleWipeAllData}
              />
            )}
          </>
        )}
      </main>

      {/* Fixed Mobile Bottom Tab Bar (Thumb-Zone Navigation, <= 15% combined sticky height) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-[#0F766E]' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Emergency SOS Confirmation & Dispatch Flow */}
      <SOSFlowModal
        isOpen={sosModalOpen}
        triggerSource={sosTriggerSource}
        triggerPhraseMatched={sosPhraseMatched}
        timerLabel={sosTimerLabel}
        countdownSeconds={preferences.sosCountdownSeconds}
        defaultNote={preferences.defaultSosNote}
        contacts={contacts}
        onClose={() => setSosModalOpen(false)}
        onRecordIncident={recordIncident}
        onUpdateIncident={updateIncident}
        onNavigateToContacts={() => setActiveTab('contacts')}
      />
    </div>
  );
}
