import React, {useState} from 'react';
import {Edit3, Phone, Plus, Trash2, UserCheck, Users, X} from 'lucide-react';
import type {EmergencyContact} from '../types/safety';
import {buildTelHref, createId, isValidPhoneInput} from '../lib/safetyUtils';

interface ContactsPanelProps {
  contacts: EmergencyContact[];
  onSaveContact: (contact: EmergencyContact) => Promise<void>;
  onDeleteContact: (id: string) => Promise<void>;
}

interface ContactFormState {
  id: string | null;
  name: string;
  phone: string;
  relationship: string;
  isPrimary: boolean;
  notes: string;
}

const EMPTY_FORM: ContactFormState = {
  id: null,
  name: '',
  phone: '',
  relationship: '',
  isPrimary: false,
  notes: '',
};

export const ContactsPanel: React.FC<ContactsPanelProps> = ({
  contacts,
  onSaveContact,
  onDeleteContact,
}) => {
  const [form, setForm] = useState<ContactFormState>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openAddForm = () => {
    setForm({
      ...EMPTY_FORM,
      isPrimary: contacts.length === 0,
    });
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (contact: EmergencyContact) => {
    setForm({
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      relationship: contact.relationship,
      isPrimary: contact.isPrimary,
      notes: contact.notes,
    });
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    const trimmedPhone = form.phone.trim();

    if (trimmedName.length < 2) {
      setFormError('Please enter a name (at least 2 characters).');
      return;
    }

    if (!isValidPhoneInput(trimmedPhone)) {
      setFormError('Please enter a valid phone number (7 to 15 digits, optional leading +).');
      return;
    }

    setSaving(true);
    setFormError(null);
    const now = new Date().toISOString();
    const existing = form.id ? contacts.find((c) => c.id === form.id) : undefined;

    const record: EmergencyContact = {
      id: form.id ?? createId('ct'),
      name: trimmedName,
      phone: trimmedPhone,
      relationship: form.relationship.trim() || 'Trusted contact',
      isPrimary: form.isPrimary,
      notes: form.notes.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await onSaveContact(record);
    setSaving(false);
    setShowForm(false);
    setForm(EMPTY_FORM);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Emergency Contacts</h1>
          <p className="mt-1 text-sm text-slate-600">
            Stored strictly on this device in local IndexedDB storage — never uploaded to any server.
          </p>
        </div>
        {!showForm && (
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#115E59] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Contact
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-slate-200 bg-white p-6"
          aria-labelledby="contact-form-heading"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 id="contact-form-heading" className="text-lg font-semibold text-slate-900">
              {form.id ? 'Edit Trusted Contact' : 'New Trusted Contact'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setFormError(null);
              }}
              aria-label="Close contact form"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-900"
            >
              {formError}
            </p>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-medium text-slate-700">
                Full name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({...form, name: e.target.value})}
                placeholder="e.g. Maya Patel"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="contact-phone" className="block text-xs font-medium text-slate-700">
                Phone number
              </label>
              <input
                id="contact-phone"
                type="tel"
                required
                maxLength={24}
                value={form.phone}
                onChange={(e) => setForm({...form, phone: e.target.value})}
                placeholder="e.g. +1 555 234 5678"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="contact-rel" className="block text-xs font-medium text-slate-700">
                Relationship
              </label>
              <input
                id="contact-rel"
                type="text"
                maxLength={50}
                value={form.relationship}
                onChange={(e) => setForm({...form, relationship: e.target.value})}
                placeholder="e.g. Sister, Roommate, Partner"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E]"
              />
            </div>

            <div>
              <label htmlFor="contact-notes" className="block text-xs font-medium text-slate-700">
                Optional note
              </label>
              <input
                id="contact-notes"
                type="text"
                maxLength={100}
                value={form.notes}
                onChange={(e) => setForm({...form, notes: e.target.value})}
                placeholder="e.g. Lives 10 minutes away"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E]"
              />
            </div>
          </div>

          <label className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isPrimary}
              onChange={(e) => setForm({...form, isPrimary: e.target.checked})}
              className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
            />
            <span>Pre-select this contact automatically during an emergency SOS</span>
          </label>

          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setFormError(null);
              }}
              className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#0F766E] px-5 py-2 text-sm font-medium text-white hover:bg-[#115E59] disabled:opacity-50"
            >
              {saving ? 'Saving…' : form.id ? 'Update Contact' : 'Save Contact'}
            </button>
          </div>
        </form>
      )}

      {contacts.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-900">No trusted contacts yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">
            Add people you trust so SHIELD HER can pre-fill SMS recipients and provide one-tap calling
            during an emergency, even when you are offline.
          </p>
          <button
            type="button"
            onClick={openAddForm}
            className="mt-5 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#115E59]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Your First Contact
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-3xl border border-slate-200 bg-white">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-900">{contact.name}</h3>
                  {contact.isPrimary && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E]">
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Primary
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  <span>{contact.relationship}</span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono tabular-nums text-slate-800">{contact.phone}</span>
                </p>
                {contact.notes && <p className="mt-1 text-xs text-slate-500">{contact.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <a
                  href={buildTelHref(contact.phone)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-900 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Phone className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
                  Call
                </a>
                <button
                  type="button"
                  onClick={() => openEditForm(contact)}
                  aria-label={`Edit ${contact.name}`}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                >
                  <Edit3 className="h-4 w-4" />
                </button>

                {confirmDeleteId === contact.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void onDeleteContact(contact.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[44px] rounded-xl bg-[#BE123C] px-3 text-xs font-semibold text-white hover:bg-[#9F1239] whitespace-nowrap"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Keep
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(contact.id)}
                    aria-label={`Delete ${contact.name}`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-[#BE123C]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
