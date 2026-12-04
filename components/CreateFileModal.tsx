'use client';

import React, { useState } from 'react';
import { FilePlus2, FolderOpen, X } from 'lucide-react';
import {
  DEFAULT_FILE_NAME,
  SecretEnvironment,
  SecretKeyEntry,
  addDaysToToday,
  createId,
  formatDateInput,
} from '@/lib/secrets';

interface CreateFileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateFile: (fileName: string, initialSecret: SecretKeyEntry | null) => Promise<void>;
}

export default function CreateFileModal({
  isOpen,
  onClose,
  onCreateFile,
}: CreateFileModalProps) {
  const [fileName, setFileName] = useState(DEFAULT_FILE_NAME);
  const [includeFirstKey, setIncludeFirstKey] = useState(true);
  const [keyName, setKeyName] = useState('');
  const [keyValue, setKeyValue] = useState('');
  const [service, setService] = useState('');
  const [environment, setEnvironment] = useState<SecretEnvironment>('Production');
  const [startDate, setStartDate] = useState(formatDateInput(new Date()));
  const [expiresAt, setExpiresAt] = useState(addDaysToToday(30));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalizedName = (fileName.trim() || DEFAULT_FILE_NAME).endsWith('.json')
      ? fileName.trim() || DEFAULT_FILE_NAME
      : `${fileName.trim()}.json`;

    let initialSecret: SecretKeyEntry | null = null;
    if (includeFirstKey && (keyName.trim() || keyValue.trim())) {
      if (!keyName.trim()) {
        setError('Please enter a key name, or uncheck adding an initial key.');
        return;
      }
      if (!expiresAt) {
        setError('Please choose an expiration date for the initial key.');
        return;
      }
      const nowIso = new Date().toISOString();
      initialSecret = {
        id: createId(),
        name: keyName.trim(),
        value: keyValue.trim(),
        service: service.trim() || 'General',
        environment,
        startDate: startDate || null,
        expiresAt,
        notes: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    setIsSaving(true);
    try {
      await onCreateFile(normalizedName, initialSecret);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create file.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-file-modal-title"
    >
      <div className="bg-white border border-[#DADCE0] rounded-lg w-full max-w-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8EAED]">
          <div className="flex items-center gap-2">
            <FilePlus2 className="w-4 h-4 text-[#1A73E8]" />
            <h2 id="create-file-modal-title" className="text-[16px] font-semibold text-[#202124]">
              Create Secret File
            </h2>
          </div>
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
          <div className="flex items-start gap-2.5 p-3 rounded-md bg-[#F8F9FA] border border-[#E8EAED] text-[12px] text-[#3C4043]">
            <FolderOpen className="w-4 h-4 text-[#1A73E8] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Your keys are saved immediately in browser <span className="font-mono">localStorage</span> and exported to <span className="font-mono font-medium">Documents/{DEFAULT_FILE_NAME}</span> on your machine (no server database required).
            </p>
          </div>

          {error && (
            <div className="px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-md text-[12px]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="vault-file-name" className="block font-medium text-[#3C4043] mb-1">
              File name
            </label>
            <input
              id="vault-file-name"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="mysecret.json"
              className="w-full px-3 py-2 border border-[#DADCE0] rounded-md font-mono text-[13px] text-[#202124] focus:outline-none focus:border-[#1A73E8] focus:ring-1 focus:ring-[#1A73E8]"
            />
          </div>

          <div className="pt-1 border-t border-[#E8EAED]">
            <label className="inline-flex items-center gap-2 font-medium text-[#202124] cursor-pointer">
              <input
                type="checkbox"
                checked={includeFirstKey}
                onChange={(e) => setIncludeFirstKey(e.target.checked)}
                className="rounded border-[#DADCE0] text-[#1A73E8] focus:ring-[#1A73E8]"
              />
              <span>Add your first secret key inside this file</span>
            </label>
          </div>

          {includeFirstKey && (
            <div className="space-y-3 p-3.5 rounded-md bg-[#F8F9FA] border border-[#E8EAED]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="init-key-name" className="block text-[12px] font-medium text-[#3C4043] mb-1">
                    Key name
                  </label>
                  <input
                    id="init-key-name"
                    type="text"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="e.g. OPENAI_API_KEY"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#DADCE0] rounded-md font-mono text-[12px] text-[#202124] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
                <div>
                  <label htmlFor="init-service" className="block text-[12px] font-medium text-[#3C4043] mb-1">
                    Service
                  </label>
                  <input
                    id="init-service"
                    type="text"
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    placeholder="e.g. OpenAI"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#DADCE0] rounded-md text-[12px] text-[#202124] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="init-key-value" className="block text-[12px] font-medium text-[#3C4043] mb-1">
                    Secret value <span className="font-normal text-[#5F6368]">(optional)</span>
                  </label>
                  <input
                    id="init-key-value"
                    type="password"
                    value={keyValue}
                    onChange={(e) => setKeyValue(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-2.5 py-1.5 bg-white border border-[#DADCE0] rounded-md font-mono text-[12px] text-[#202124] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
                <div>
                  <label htmlFor="init-env" className="block text-[12px] font-medium text-[#3C4043] mb-1">
                    Environment
                  </label>
                  <select
                    id="init-env"
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value as SecretEnvironment)}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#DADCE0] rounded-md text-[12px] text-[#202124] focus:outline-none focus:border-[#1A73E8]"
                  >
                    <option value="Production">Production</option>
                    <option value="Staging">Staging</option>
                    <option value="Development">Development</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="init-start" className="block text-[12px] font-medium text-[#3C4043] mb-1">
                    Start date
                  </label>
                  <input
                    id="init-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#DADCE0] rounded-md font-mono text-[12px] text-[#202124] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
                <div>
                  <label htmlFor="init-expiry" className="block text-[12px] font-medium text-[#3C4043] mb-1">
                    Expiration date
                  </label>
                  <input
                    id="init-expiry"
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#DADCE0] rounded-md font-mono text-[12px] text-[#202124] focus:outline-none focus:border-[#1A73E8]"
                  />
                </div>
              </div>
            </div>
          )}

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
              disabled={isSaving}
              className="px-4 py-2 rounded-md bg-[#1A73E8] text-white font-medium hover:bg-[#1765CC] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSaving ? 'Creating...' : 'Create & Save File'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
