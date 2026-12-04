'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  RotateCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  SecretKeyEntry,
  SortOption,
  getExpiryInfo,
  maskSecretValue,
} from '@/lib/secrets';

interface SecretsTableProps {
  secrets: SecretKeyEntry[];
  sortBy: SortOption;
  onChangeSort: (next: SortOption) => void;
  onEdit: (secret: SecretKeyEntry) => void;
  onDelete: (id: string) => void;
  onExtendExpiry: (id: string, days: number) => void;
}

export default function SecretsTable({
  secrets,
  sortBy,
  onChangeSort,
  onEdit,
  onDelete,
  onExtendExpiry,
}: SecretsTableProps) {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopy = async (secret: SecretKeyEntry) => {
    try {
      await navigator.clipboard.writeText(secret.value);
      setCopiedId(secret.id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === secret.id ? null : prev));
      }, 1600);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const totalPages = Math.max(1, Math.ceil(secrets.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const visibleRows = secrets.slice(startIdx, startIdx + pageSize);

  const toggleExpirySort = () => {
    onChangeSort(sortBy === 'expiry-asc' ? 'expiry-desc' : 'expiry-asc');
  };

  const toggleNameSort = () => {
    onChangeSort(sortBy === 'name-asc' ? 'expiry-asc' : 'name-asc');
  };

  if (secrets.length === 0) {
    return (
      <div className="bg-white border border-[#DADCE0] rounded-lg p-10 text-center">
        <p className="text-[15px] font-medium text-[#202124]">
          No secret keys match your current filter
        </p>
        <p className="text-[13px] text-[#5F6368] mt-1">
          Adjust the search query, status tab, or bucket filter to view your stored keys.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#DADCE0] rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#DADCE0] bg-[#F8F9FA] text-[12px] font-medium text-[#5F6368]">
              <th className="py-2.5 px-4 w-[180px] whitespace-nowrap">
                <button
                  type="button"
                  onClick={toggleExpirySort}
                  className="inline-flex items-center gap-1.5 hover:text-[#202124] cursor-pointer focus-visible:outline-none focus-visible:text-[#1A73E8]"
                >
                  <span>Expiry priority</span>
                  {sortBy === 'expiry-asc' && (
                    <ArrowUp className="w-3.5 h-3.5 text-[#1A73E8]" />
                  )}
                  {sortBy === 'expiry-desc' && (
                    <ArrowDown className="w-3.5 h-3.5 text-[#1A73E8]" />
                  )}
                </button>
              </th>
              <th className="py-2.5 px-4 min-w-[210px]">
                <button
                  type="button"
                  onClick={toggleNameSort}
                  className="inline-flex items-center gap-1.5 hover:text-[#202124] cursor-pointer focus-visible:outline-none focus-visible:text-[#1A73E8]"
                >
                  <span>Key name &amp; service</span>
                  {sortBy === 'name-asc' && (
                    <ArrowUp className="w-3.5 h-3.5 text-[#1A73E8]" />
                  )}
                </button>
              </th>
              <th className="py-2.5 px-4 min-w-[210px]">Secret value</th>
              <th className="py-2.5 px-4 text-right whitespace-nowrap w-[115px]">
                Start date
              </th>
              <th className="py-2.5 px-4 text-right whitespace-nowrap w-[115px]">
                Expires on
              </th>
              <th className="py-2.5 px-4 text-right whitespace-nowrap w-[150px]">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#E8EAED] text-[13px]">
            {visibleRows.map((secret) => {
              const expiry = getExpiryInfo(secret.expiresAt);
              const isRevealed = Boolean(revealedIds[secret.id]);
              const isCopied = copiedId === secret.id;

              const statusColor =
                expiry.urgency === 'expired' || expiry.urgency === 'critical'
                  ? 'text-[#DC2626]'
                  : expiry.urgency === 'soon'
                  ? 'text-[#B45309]'
                  : 'text-[#15803D]';

              const rowAccentBg =
                expiry.urgency === 'expired'
                  ? 'bg-[#FEF2F2]/40 hover:bg-[#FEF2F2]/70'
                  : expiry.urgency === 'critical'
                  ? 'bg-[#FFF7ED]/35 hover:bg-[#FFF7ED]/70'
                  : 'hover:bg-[#F8F9FA]';

              return (
                <tr
                  key={secret.id}
                  className={`transition-colors ${rowAccentBg}`}
                >
                  {/* Expiry Priority Cell */}
                  <td className="py-2.5 px-4 align-middle whitespace-nowrap">
                    <div className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${statusColor}`}>
                      {expiry.urgency === 'expired' || expiry.urgency === 'critical' ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : expiry.urgency === 'soon' ? (
                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{expiry.label}</span>
                    </div>
                  </td>

                  {/* Key Name & Unboxed Metadata */}
                  <td className="py-2.5 px-4 align-middle">
                    <div className="font-medium text-[#202124] truncate max-w-[280px]">
                      {secret.name}
                    </div>
                    <div className="flex items-center gap-1.5 text-[12px] text-[#5F6368] mt-0.5 truncate max-w-[300px]">
                      <span>{secret.service}</span>
                      <span aria-hidden="true">·</span>
                      <span>{secret.environment}</span>
                      {secret.notes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{secret.notes}</span>
                        </>
                      )}
                    </div>
                  </td>

                  {/* Secret Value with Mask / Reveal / Copy */}
                  <td className="py-2.5 px-4 align-middle">
                    {secret.value ? (
                      <div className="flex items-center gap-1.5">
                        <code className="font-mono text-[12px] text-[#3C4043] bg-[#F1F3F4] px-2 py-1 rounded-sm max-w-[200px] truncate select-all">
                          {isRevealed ? secret.value : maskSecretValue(secret.value)}
                        </code>
                        <button
                          type="button"
                          onClick={() => toggleReveal(secret.id)}
                          title={isRevealed ? 'Hide secret' : 'Reveal secret'}
                          aria-label={isRevealed ? `Hide ${secret.name}` : `Reveal ${secret.name}`}
                          className="p-1.5 rounded-sm text-[#5F6368] hover:text-[#202124] hover:bg-[#E8EAED] transition-colors cursor-pointer"
                        >
                          {isRevealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(secret)}
                          title="Copy secret value"
                          aria-label={`Copy ${secret.name}`}
                          className="p-1.5 rounded-sm text-[#5F6368] hover:text-[#1A73E8] hover:bg-[#E8F0FE] transition-colors cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="text-[12px] text-[#80868B] italic">
                        Not stored locally
                      </span>
                    )}
                  </td>

                  {/* Start Date */}
                  <td className="py-2.5 px-4 align-middle text-right font-mono text-[12px] text-[#5F6368] tabular-nums whitespace-nowrap">
                    {secret.startDate || '—'}
                  </td>

                  {/* Expiration Date */}
                  <td className="py-2.5 px-4 align-middle text-right font-mono text-[12px] text-[#3C4043] tabular-nums whitespace-nowrap">
                    {expiry.formattedDate}
                  </td>

                  {/* Row Actions */}
                  <td className="py-2.5 px-4 align-middle text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onExtendExpiry(secret.id, 30)}
                        title="Extend expiry by 30 days"
                        aria-label={`Extend ${secret.name} by 30 days`}
                        className="px-2 py-1 rounded-sm text-[12px] font-medium text-[#1A73E8] hover:bg-[#E8F0FE] transition-colors inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>+30d</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEdit(secret)}
                        title="Edit secret"
                        aria-label={`Edit ${secret.name}`}
                        className="p-1.5 rounded-sm text-[#5F6368] hover:text-[#202124] hover:bg-[#E8EAED] transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(secret.id)}
                        title="Delete secret"
                        aria-label={`Delete ${secret.name}`}
                        className="p-1.5 rounded-sm text-[#5F6368] hover:text-[#DC2626] hover:bg-[#FEE2E2] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Table Footer / Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5 bg-[#F8F9FA] border-t border-[#DADCE0] text-[12px] text-[#5F6368]">
        <div className="tabular-nums">
          Showing {startIdx + 1}–{Math.min(startIdx + pageSize, secrets.length)} of{' '}
          {secrets.length} {secrets.length === 1 ? 'key' : 'keys'}
        </div>

        <div className="flex items-center gap-4">
          <label className="inline-flex items-center gap-1.5">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-white border border-[#DADCE0] rounded-sm px-2 py-1 text-[#202124] font-medium focus:outline-none focus:border-[#1A73E8]"
            >
              <option value={15}>15</option>
              <option value={30}>30</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>

          {totalPages > 1 && (
            <div className="inline-flex items-center gap-1.5 tabular-nums">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-sm border border-[#DADCE0] bg-white text-[#3C4043] disabled:opacity-40 hover:bg-[#F1F3F4] cursor-pointer disabled:cursor-default"
              >
                Prev
              </button>
              <span className="px-1">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-sm border border-[#DADCE0] bg-white text-[#3C4043] disabled:opacity-40 hover:bg-[#F1F3F4] cursor-pointer disabled:cursor-default"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
