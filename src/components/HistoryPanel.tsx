import React, {useMemo, useState} from 'react';
import {
  AlertOctagon,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  MapPin,
  Mic,
  Trash2,
  X,
} from 'lucide-react';
import type {IncidentRecord} from '../types/safety';
import {formatStatusLabel, formatTimestamp} from '../lib/safetyUtils';

interface HistoryPanelProps {
  incidents: IncidentRecord[];
  onDeleteIncident: (id: string) => Promise<void>;
}

type HistoryFilter = 'all' | 'sos' | 'safety_timer';

export const HistoryPanel: React.FC<HistoryPanelProps> = ({incidents, onDeleteIncident}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return incidents;
    if (filter === 'sos') {
      return incidents.filter((item) => item.type === 'sos' || item.type === 'voice_sos');
    }
    return incidents.filter((item) => item.type === 'safety_timer');
  }, [incidents, filter]);

  const syncLabel = (syncStatus: IncidentRecord['syncStatus']) => {
    switch (syncStatus) {
      case 'synced':
        return 'Synced';
      case 'queued':
        return 'Queued for sync';
      case 'sync_failed':
        return 'Sync retry pending';
      default:
        return 'On-device only';
    }
  };

  const eventTitle = (item: IncidentRecord) => {
    if (item.type === 'voice_sos') return 'Voice SOS';
    if (item.type === 'safety_timer') return item.timerLabel || 'Safety Timer';
    return 'Emergency SOS';
  };

  const handleConfirmDelete = async (id: string) => {
    await onDeleteIncident(id);
    setConfirmDeleteId(null);
    if (selectedIncident?.id === id) {
      setSelectedIncident(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Incident History</h1>
          <p className="mt-1 text-sm text-slate-600">
            Local record of SOS preparations and safety timer events stored in IndexedDB.
          </p>
        </div>

        {/* Functional segmented filter buttons */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1" role="tablist" aria-label="Filter incidents">
          {(
            [
              {id: 'all', label: 'All'},
              {id: 'sos', label: 'SOS Events'},
              {id: 'safety_timer', label: 'Safety Timers'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
            <History className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-900">No recorded events</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            {filter === 'all'
              ? 'When you activate SOS or use a Safety Timer, dates, times, and statuses will appear here.'
              : 'No events match this filter yet.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white">
          {filtered.map((item) => {
            const {date, time} = formatTimestamp(item.createdAt);
            const isSos = item.type === 'sos' || item.type === 'voice_sos';
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-slate-50"
              >
                <button
                  type="button"
                  onClick={() => setSelectedIncident(item)}
                  className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3.5 text-left"
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isSos ? 'bg-rose-50 text-[#BE123C]' : 'bg-teal-50 text-[#0F766E]'
                    }`}
                  >
                    {item.type === 'voice_sos' ? (
                      <Mic className="h-5 w-5" aria-hidden="true" />
                    ) : isSos ? (
                      <AlertOctagon className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Clock className="h-5 w-5" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {eventTitle(item)}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">
                        {formatStatusLabel(item.status)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {date} {time}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{syncLabel(item.syncStatus)}</span>
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </button>

                {confirmDeleteId === item.id ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void handleConfirmDelete(item.id);
                      }}
                      className="min-h-[40px] rounded-xl bg-[#BE123C] px-3 text-xs font-semibold text-white hover:bg-[#9F1239] whitespace-nowrap"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[40px] rounded-xl border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(item.id)}
                    aria-label={`Delete ${eventTitle(item)} record from ${date}`}
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-[#BE123C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Incident Detail Dialog */}
      {selectedIncident && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="incident-detail-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="incident-detail-title" className="text-xl font-bold text-slate-900">
                  {eventTitle(selectedIncident)}
                </h2>
                <p className="mt-1 font-mono text-xs tabular-nums text-slate-500">
                  {formatTimestamp(selectedIncident.createdAt).date} ·{' '}
                  {formatTimestamp(selectedIncident.createdAt).time}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                aria-label="Close incident details"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-5 divide-y divide-slate-100 text-sm">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Status</dt>
                <dd className="font-medium text-slate-900">
                  {formatStatusLabel(selectedIncident.status)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-slate-500">Storage & Sync</dt>
                <dd className="font-medium text-slate-900">
                  {syncLabel(selectedIncident.syncStatus)}
                </dd>
              </div>
              {selectedIncident.contactNames.length > 0 && (
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-slate-500">Contacts Selected</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {selectedIncident.contactNames.join(', ')}
                  </dd>
                </div>
              )}
              {selectedIncident.voiceTriggerMatched && (
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-slate-500">Voice Match</dt>
                  <dd className="text-right font-medium text-slate-900">
                    &ldquo;{selectedIncident.voiceTriggerMatched}&rdquo;
                  </dd>
                </div>
              )}
              {selectedIncident.timerDurationMinutes && (
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-slate-500">Timer Duration</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {selectedIncident.timerDurationMinutes} min
                  </dd>
                </div>
              )}
            </dl>

            {selectedIncident.location ? (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <MapPin className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                    Captured Coordinates (On-Device)
                  </span>
                  {selectedIncident.location.mapsUrl.startsWith('https://www.openstreetmap.org/') && (
                    <a
                      href={selectedIncident.location.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline"
                    >
                      Open Map
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
                <p className="mt-1.5 font-mono text-xs tabular-nums text-slate-700">
                  {selectedIncident.location.latitude.toFixed(5)},{' '}
                  {selectedIncident.location.longitude.toFixed(5)} (±
                  {Math.round(selectedIncident.location.accuracyMeters)}m)
                </p>
              </div>
            ) : selectedIncident.locationError ? (
              <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Location note: {selectedIncident.locationError}
              </p>
            ) : null}

            <div className="mt-4 rounded-2xl border border-slate-200 bg-[#F8F9FA] p-4">
              <p className="text-xs font-medium text-slate-500">Recorded Message / Summary</p>
              <pre className="mt-1.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
                {selectedIncident.messagePreview}
              </pre>
            </div>

            <div className="mt-6 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  void handleConfirmDelete(selectedIncident.id);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-medium text-[#BE123C] hover:bg-rose-100"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete Record
              </button>
              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
