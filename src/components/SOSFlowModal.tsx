import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import type {EmergencyContact, IncidentRecord, LocationSnapshot} from '../types/safety';
import {
  buildEmergencyMessage,
  buildSmsHref,
  buildTelHref,
  captureCurrentLocation,
  createId,
} from '../lib/safetyUtils';

interface SOSFlowModalProps {
  isOpen: boolean;
  triggerSource: 'manual' | 'voice' | 'timer';
  triggerPhraseMatched?: string;
  timerLabel?: string;
  countdownSeconds: number;
  defaultNote: string;
  contacts: EmergencyContact[];
  onClose: () => void;
  onRecordIncident: (record: IncidentRecord) => Promise<void>;
  onUpdateIncident: (record: IncidentRecord) => Promise<void>;
  onNavigateToContacts: () => void;
}

export const SOSFlowModal: React.FC<SOSFlowModalProps> = ({
  isOpen,
  triggerSource,
  triggerPhraseMatched,
  timerLabel,
  countdownSeconds,
  defaultNote,
  contacts,
  onClose,
  onRecordIncident,
  onUpdateIncident,
  onNavigateToContacts,
}) => {
  const [stage, setStage] = useState<'confirm' | 'active'>('confirm');
  const [secondsLeft, setSecondsLeft] = useState(countdownSeconds);
  const [capturingLocation, setCapturingLocation] = useState(false);
  const [location, setLocation] = useState<LocationSnapshot | undefined>(undefined);
  const [locationError, setLocationError] = useState<string | undefined>(undefined);
  const [customNote, setCustomNote] = useState(defaultNote);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [activeIncident, setActiveIncident] = useState<IncidentRecord | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Reset modal state whenever opened
  useEffect(() => {
    if (!isOpen) return;
    setStage(countdownSeconds > 0 ? 'confirm' : 'active');
    setSecondsLeft(Math.max(1, countdownSeconds));
    setLocation(undefined);
    setLocationError(undefined);
    setCustomNote(defaultNote);
    setActiveIncident(null);
    setActionFeedback(null);
    setCopied(false);

    const primaryIds = contacts.filter((c) => c.isPrimary).map((c) => c.id);
    setSelectedContactIds(primaryIds.length > 0 ? primaryIds : contacts.map((c) => c.id));
  }, [isOpen, countdownSeconds, defaultNote, contacts]);

  const selectedContacts = useMemo(
    () => contacts.filter((c) => selectedContactIds.includes(c.id)),
    [contacts, selectedContactIds]
  );

  const generatedMessage = useMemo(
    () =>
      buildEmergencyMessage({
        customNote,
        location,
        locationError,
        triggerSource,
        timerLabel,
      }),
    [customNote, location, locationError, triggerSource, timerLabel]
  );

  const smsHref = useMemo(
    () => buildSmsHref(selectedContacts.map((c) => c.phone), generatedMessage),
    [selectedContacts, generatedMessage]
  );

  const activateSos = async () => {
    setStage('active');
    setCapturingLocation(true);
    setActionFeedback(null);

    const locResult = await captureCurrentLocation(9000);
    setCapturingLocation(false);
    setLocation(locResult.location);
    setLocationError(locResult.error);

    const now = new Date().toISOString();
    const messagePreview = buildEmergencyMessage({
      customNote,
      location: locResult.location,
      locationError: locResult.error,
      triggerSource,
      timerLabel,
    });

    const record: IncidentRecord = {
      id: createId('inc'),
      type: triggerSource === 'voice' ? 'voice_sos' : 'sos',
      status: locResult.location ? 'prepared' : 'location_failed',
      createdAt: now,
      updatedAt: now,
      location: locResult.location,
      locationError: locResult.error,
      messagePreview,
      contactNames: selectedContacts.map((c) => c.name),
      contactCountTargeted: selectedContacts.length,
      timerLabel,
      voiceTriggerMatched: triggerPhraseMatched,
      syncStatus: 'local_only',
    };

    setActiveIncident(record);
    await onRecordIncident(record);
  };

  // Countdown ticker while in confirmation stage
  useEffect(() => {
    if (!isOpen || stage !== 'confirm') return;
    if (secondsLeft <= 0) {
      void activateSos();
      return;
    }
    const timer = window.setTimeout(() => {
      setSecondsLeft((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, stage, secondsLeft]);

  // If countdownSeconds === 0 on open, activate immediately
  useEffect(() => {
    if (isOpen && stage === 'active' && !activeIncident && !capturingLocation) {
      void activateSos();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, stage]);

  if (!isOpen) return null;

  const handleCancelBeforeActivation = async () => {
    const now = new Date().toISOString();
    const cancelledRecord: IncidentRecord = {
      id: createId('inc'),
      type: triggerSource === 'voice' ? 'voice_sos' : 'sos',
      status: 'cancelled',
      createdAt: now,
      updatedAt: now,
      messagePreview: 'Emergency SOS was cancelled before activation.',
      contactNames: [],
      contactCountTargeted: 0,
      voiceTriggerMatched: triggerPhraseMatched,
      timerLabel,
      syncStatus: 'local_only',
    };
    await onRecordIncident(cancelledRecord);
    onClose();
  };

  const handleRetryLocation = async () => {
    setCapturingLocation(true);
    setLocationError(undefined);
    const locResult = await captureCurrentLocation(10000);
    setCapturingLocation(false);
    setLocation(locResult.location);
    setLocationError(locResult.error);

    if (activeIncident) {
      const updatedMessage = buildEmergencyMessage({
        customNote,
        location: locResult.location,
        locationError: locResult.error,
        triggerSource,
        timerLabel,
      });
      const updated: IncidentRecord = {
        ...activeIncident,
        status: locResult.location ? 'prepared' : 'location_failed',
        location: locResult.location,
        locationError: locResult.error,
        messagePreview: updatedMessage,
        updatedAt: new Date().toISOString(),
      };
      setActiveIncident(updated);
      await onUpdateIncident(updated);
    }
  };

  const markShareOpened = async (methodLabel: string) => {
    setActionFeedback(
      `${methodLabel} opened. Please confirm and send the message inside your messaging app.`
    );
    if (!activeIncident) return;
    const updated: IncidentRecord = {
      ...activeIncident,
      status: 'share_opened',
      messagePreview: generatedMessage,
      contactNames: selectedContacts.map((c) => c.name),
      contactCountTargeted: selectedContacts.length,
      updatedAt: new Date().toISOString(),
    };
    setActiveIncident(updated);
    await onUpdateIncident(updated);
  };

  const handleWebShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) {
      setActionFeedback('Native sharing is not supported in this browser. Use Open SMS or Copy Message.');
      return;
    }
    try {
      await navigator.share({
        title: 'SHIELD HER Emergency Alert',
        text: generatedMessage,
      });
      await markShareOpened('Device share sheet');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'AbortError') {
        setActionFeedback('Unable to open share sheet. Use Open SMS or Copy Message instead.');
      }
    }
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(generatedMessage);
      setCopied(true);
      setActionFeedback('Emergency message copied to clipboard. Paste it into any messaging app.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setActionFeedback('Clipboard access was blocked. Select and copy the message text manually.');
    }
  };

  const toggleContact = (id: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sos-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" aria-hidden="true" />

        {stage === 'confirm' ? (
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-[#BE123C]">
              <AlertTriangle className="h-8 w-8" aria-hidden="true" />
            </div>

            <h2 id="sos-modal-title" className="mt-4 text-2xl font-bold text-slate-900">
              Confirm Emergency SOS
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {triggerSource === 'voice'
                ? `Voice trigger detected ("${triggerPhraseMatched ?? ''}"). Preparing your emergency message and location.`
                : 'Preparing your location and emergency message for your trusted contacts.'}
            </p>

            <div className="my-6 flex flex-col items-center">
              <div
                className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#BE123C] font-mono text-4xl font-bold tabular-nums text-[#BE123C]"
                aria-live="assertive"
              >
                {secondsLeft}
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Activating automatically in {secondsLeft} {secondsLeft === 1 ? 'second' : 'seconds'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  void handleCancelBeforeActivation();
                }}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50"
              >
                Cancel SOS
              </button>
              <button
                type="button"
                onClick={() => {
                  void activateSos();
                }}
                className="min-h-[48px] w-full rounded-xl bg-[#BE123C] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#9F1239]"
              >
                Activate Now
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="sos-modal-title" className="text-xl font-bold text-slate-900">
                  Emergency Message Ready
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Saved locally to your incident log. Choose how to send this alert.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close emergency dialog"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Location status */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <MapPin className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                  <span>Current Location</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void handleRetryLocation();
                  }}
                  disabled={capturingLocation}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${capturingLocation ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {capturingLocation ? (
                <div className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" />
                  <span>Requesting GPS coordinates from your device…</span>
                </div>
              ) : location ? (
                <div className="mt-2 space-y-1 text-sm text-slate-700">
                  <p className="font-mono text-xs tabular-nums text-slate-800">
                    {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)} · Accuracy ±
                    {Math.round(location.accuracyMeters)}m
                  </p>
                  <p className="text-xs text-slate-500">
                    Map link included in your message below. Coordinates stay on your device.
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-amber-800">
                  {locationError || 'Location was not captured. You can still send your message right away.'}
                </p>
              )}
            </div>

            {/* Trusted Contacts selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Trusted Contacts ({selectedContacts.length} selected)
                </h3>
                {contacts.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateToContacts();
                    }}
                    className="text-xs font-medium text-[#0F766E] underline underline-offset-4 hover:text-[#115E59]"
                  >
                    Add contacts
                  </button>
                )}
              </div>

              {contacts.length === 0 ? (
                <p className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-600">
                  No trusted contacts saved yet. You can still open SMS, share, or copy the message below.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                  {contacts.map((contact) => {
                    const checked = selectedContactIds.includes(contact.id);
                    return (
                      <div
                        key={contact.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleContact(contact.id)}
                            className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {contact.name}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {contact.relationship || 'Trusted contact'} ·{' '}
                              <span className="font-mono tabular-nums">{contact.phone}</span>
                            </p>
                          </div>
                        </label>
                        <a
                          href={buildTelHref(contact.phone)}
                          aria-label={`Call ${contact.name}`}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Editable Message */}
            <div className="space-y-2">
              <label htmlFor="sos-custom-note" className="block text-sm font-semibold text-slate-900">
                Emergency Note
              </label>
              <textarea
                id="sos-custom-note"
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                maxLength={240}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E]"
                placeholder="Add brief context (optional)"
              />
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-medium text-slate-500">Message preview</p>
                <pre className="mt-1.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                  {generatedMessage}
                </pre>
              </div>
            </div>

            {actionFeedback && (
              <div
                role="status"
                className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
              >
                {actionFeedback}
              </div>
            )}

            {/* Primary send/share actions */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <a
                href={smsHref}
                onClick={() => {
                  void markShareOpened('SMS messaging app');
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9F1239] whitespace-nowrap"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Open SMS
              </a>
              <button
                type="button"
                onClick={() => {
                  void handleWebShare();
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                Share Alert
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopyMessage();
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    Copy Text
                  </>
                )}
              </button>
            </div>

            {/* Honest delivery disclosure */}
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
              Honest notice: SHIELD HER prepares your message and opens your phone&apos;s SMS or
              sharing screen. It cannot send texts automatically or verify carrier delivery. If you
              are in immediate danger, call local emergency services directly.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
