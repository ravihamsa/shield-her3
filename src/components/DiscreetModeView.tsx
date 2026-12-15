import React, {useEffect, useState} from 'react';
import {Plus} from 'lucide-react';

interface DiscreetModeViewProps {
  onExitDiscreet: () => void;
  onSilentTriggerSos: () => void;
}

const DEFAULT_NOTES = [
  {
    id: 'n1',
    title: 'Grocery list',
    body: 'Oat milk, fresh spinach, sourdough bread, lemons, coffee beans.',
    updated: 'Today',
  },
  {
    id: 'n2',
    title: 'Weekend reading',
    body: 'Pick up library hold before Saturday afternoon.',
    updated: 'Yesterday',
  },
];

export const DiscreetModeView: React.FC<DiscreetModeViewProps> = ({
  onExitDiscreet,
  onSilentTriggerSos,
}) => {
  const [notes, setNotes] = useState(DEFAULT_NOTES);
  const [activeId, setActiveId] = useState(DEFAULT_NOTES[0].id);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExitDiscreet();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExitDiscreet]);

  const activeNote = notes.find((n) => n.id === activeId) ?? notes[0];

  const handleAddNote = () => {
    const nextId = `n_${Date.now()}`;
    setNotes((prev) => [
      {id: nextId, title: 'Untitled note', body: '', updated: 'Just now'},
      ...prev,
    ]);
    setActiveId(nextId);
  };

  const updateActiveNote = (field: 'title' | 'body', value: string) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === activeNote.id ? {...n, [field]: value, updated: 'Just now'} : n))
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="font-display text-base font-semibold text-slate-900 whitespace-nowrap">
            Daily Notes
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddNote}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Note
            </button>
            <button
              type="button"
              onClick={onSilentTriggerSos}
              title="Prepare alert"
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
            >
              Archive
            </button>
            <button
              type="button"
              onClick={onExitDiscreet}
              className="min-h-[40px] rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
            >
              Return
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-6 p-4 sm:p-6 md:grid-cols-12">
        <aside className="space-y-2 md:col-span-4">
          {notes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => setActiveId(note.id)}
              className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                note.id === activeNote.id
                  ? 'border-slate-300 bg-white shadow-sm'
                  : 'border-transparent bg-transparent hover:bg-white/60'
              }`}
            >
              <p className="truncate text-sm font-semibold text-slate-900">
                {note.title || 'Untitled note'}
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {note.updated} · {note.body || 'Empty note'}
              </p>
            </button>
          ))}
        </aside>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 md:col-span-8">
          <input
            type="text"
            value={activeNote.title}
            onChange={(e) => updateActiveNote('title', e.target.value)}
            aria-label="Note title"
            className="w-full border-b border-slate-100 pb-3 font-display text-xl font-semibold text-slate-900 focus:outline-none"
            placeholder="Note title"
          />
          <textarea
            rows={12}
            value={activeNote.body}
            onChange={(e) => updateActiveNote('body', e.target.value)}
            aria-label="Note body"
            className="mt-4 w-full resize-none text-sm leading-relaxed text-slate-700 focus:outline-none"
            placeholder="Write a note..."
          />
        </section>
      </main>
    </div>
  );
};
