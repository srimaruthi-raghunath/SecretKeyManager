'use client';

import React, { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import {
  SecretEnvironment,
  SecretKeyEntry,
  addDaysToDate,
  addDaysToToday,
  createId,
  formatDateInput,
} from '@/lib/secrets';

interface SecretModalProps {
  isOpen: boolean;
  editingSecret: SecretKeyEntry | null;
  onClose: () => void;
  onSave: (entry: SecretKeyEntry) => void;
}

const ENVIRONMENTS: SecretEnvironment[] = [
  'Production',
  'Staging',
  'Development',
  'Other',
];

function SecretModalForm({
  editingSecret,
  onClose,
  onSave,
}: Omit<SecretModalProps, 'isOpen'>) {
  const todayStr = formatDateInput(new Date());
  const [name, setName] = useState(editingSecret?.name ?? '');
  const [value, setValue] = useState(editingSecret?.value ?? '');
  const [service, setService] = useState(editingSecret?.service ?? '');
  const [environment, setEnvironment] = useState<SecretEnvironment>(
    editingSecret?.environment ?? 'Production'
  );
  const [startDate, setStartDate] = useState<string>(
    editingSecret ? (editingSecret.startDate || '') : todayStr
  );
  const [expiresAt, setExpiresAt] = useState<string>(
    editingSecret ? (editingSecret.expiresAt || addDaysToToday(30)) : addDaysToToday(30)
  );
  const [notes, setNotes] = useState(editingSecret?.notes ?? '');
  const [showValue, setShowValue] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Key name is required.');
      return;
    }
    if (!expiresAt) {
      setError('Expiration date is required.');
      return;
    }

    const nowIso = new Date().toISOString();
    const entry: SecretKeyEntry = {
      id: editingSecret?.id || createId(),
      name: name.trim(),
      value: value.trim(),
      service: service.trim() || 'General',
      environment,
      startDate: startDate || null,
      expiresAt,
      notes: notes.trim(),
      createdAt: editingSecret?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    onSave(entry);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="secret-modal-title"
    >
      <div className="bg-white border border-[#DADCE0] rounded-lg w-full max-w-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8EAED]">
          <h2 id="secret-modal-title" className="text-[16px] font-semibold text-[#202124]">
            {editingSecret ? 'Edit Secret Key' : 'Add Secret Key'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-[#5F6368] hover:bg-[#F1F3F4] hover:text-[#202124] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-[13px]">
          {error && (
            <div className="px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-md text-[12px]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="secret-name" className="block font-medium text-[#3C4043] mb-1">
              Key name
            </label>
            <input
              id="secret-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. STRIPE_LIVE_SECRET"
              className="w-full px-3 py-2 border border-[#DADCE0] rounded-md font-mono text-[13px] text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
              autoFocus
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="secret-value" className="font-medium text-[#3C4043]">
                Secret value <span className="font-normal text-[#5F6368]">(optional)</span>
              </label>
            </div>
            <div className="relative flex items-center">
              <input
                id="secret-value"
                type={showValue ? 'text' : 'password'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Optional — leave blank if stored elsewhere"
                className="w-full pl-3 pr-10 py-2 border border-[#DADCE0] rounded-md font-mono text-[13px] text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
              />
              <button
                type="button"
                onClick={() => setShowValue((s) => !s)}
                aria-label={showValue ? 'Hide value' : 'Show value'}
                className="absolute right-2 p-1 text-[#5F6368] hover:text-[#202124] cursor-pointer"
              >
                {showValue ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="secret-service" className="block font-medium text-[#3C4043] mb-1">
                Service / Provider
              </label>
              <input
                id="secret-service"
                type="text"
                value={service}
                onChange={(e) => setService(e.target.value)}
                placeholder="e.g. Stripe, AWS, GitHub"
                className="w-full px-3 py-2 border border-[#DADCE0] rounded-md text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="secret-env" className="block font-medium text-[#3C4043] mb-1">
                Environment
              </label>
              <select
                id="secret-env"
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as SecretEnvironment)}
                className="w-full px-3 py-2 border border-[#DADCE0] rounded-md bg-white text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
              >
                {ENVIRONMENTS.map((env) => (
                  <option key={env} value={env}>
                    {env}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="secret-start" className="block font-medium text-[#3C4043] mb-1">
                Start date
              </label>
              <input
                id="secret-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border border-[#DADCE0] rounded-md font-mono text-[13px] text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
              />
            </div>

            <div>
              <label htmlFor="secret-expiry" className="block font-medium text-[#3C4043] mb-1">
                Expiration date
              </label>
              <input
                id="secret-expiry"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                required
                className="w-full px-3 py-2 border border-[#DADCE0] rounded-md font-mono text-[13px] text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
              />
            </div>
          </div>

          <div>
            <div className="text-[12px] text-[#5F6368] mb-1.5">
              Quick expiration from start date:
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: '+7 days', days: 7 },
                { label: '+30 days', days: 30 },
                { label: '+90 days', days: 90 },
                { label: '+1 year', days: 365 },
              ].map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => setExpiresAt(addDaysToDate(startDate, preset.days))}
                  className="px-2.5 py-1 text-[12px] font-medium text-[#3C4043] bg-[#F1F3F4] hover:bg-[#E8EAED] rounded-md transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="secret-notes" className="block font-medium text-[#3C4043] mb-1">
              Notes (optional)
            </label>
            <input
              id="secret-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Where key is stored or rotation owner"
              className="w-full px-3 py-2 border border-[#DADCE0] rounded-md text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E8EAED]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DADCE0] bg-white text-[#3C4043] font-medium hover:bg-[#F8F9FA] cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#1A73E8] text-white font-medium hover:bg-[#1765CC] cursor-pointer whitespace-nowrap shrink-0"
            >
              {editingSecret ? 'Save changes' : 'Save to local vault'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SecretModal({
  isOpen,
  editingSecret,
  onClose,
  onSave,
}: SecretModalProps) {
  if (!isOpen) return null;
  return (
    <SecretModalForm
      key={editingSecret?.id ?? 'new'}
      editingSecret={editingSecret}
      onClose={onClose}
      onSave={onSave}
    />
  );
}
