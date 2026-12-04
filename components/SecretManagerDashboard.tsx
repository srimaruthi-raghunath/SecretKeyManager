'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  FilePlus2,
  FolderOpen,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  ListFilter,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  DEFAULT_FILE_NAME,
  DEFAULT_PATH_HINT,
  ExpiryChartBucket,
  FsFileHandle,
  SecretEnvironment,
  SecretKeyEntry,
  SecretVaultFile,
  SortOption,
  getExpiryInfo,
  getVaultServerSnapshot,
  getVaultSnapshot,
  loadHandleFromIdb,
  parseSecretsJson,
  pickFileWithFsApi,
  saveHandleToIdb,
  saveVaultToDisk,
  saveVaultToLocalStorage,
  sortSecrets,
  subscribeVault,
} from '@/lib/secrets';
import SecretsTable from './SecretsTable';
import SecretModal from './SecretModal';
import CreateFileModal from './CreateFileModal';

type NavSection = 'overview' | 'expiring' | 'all' | 'storage' | 'guide';
type StatusFilter = 'all' | 'urgent' | 'soon' | 'healthy';

const emptySubscribe = () => () => {};
const SESSION_STARTED_KEY = 'secretkey_console_started_v1';
const STARTED_CHANGE_EVENT = 'secretkey-started-change';

function subscribeStarted(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(STARTED_CHANGE_EVENT, callback);
  return () => window.removeEventListener(STARTED_CHANGE_EVENT, callback);
}

function getStartedSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(SESSION_STARTED_KEY) === '1';
  } catch {
    return false;
  }
}

function getStartedServerSnapshot(): boolean {
  return false;
}

export default function SecretManagerDashboard() {
  const vault = useSyncExternalStore(
    subscribeVault,
    getVaultSnapshot,
    getVaultServerSnapshot
  );
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const started = useSyncExternalStore(
    subscribeStarted,
    getStartedSnapshot,
    getStartedServerSnapshot
  );
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Filters & sorting (defaults to impending expiry first)
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [envFilter, setEnvFilter] = useState<SecretEnvironment | 'All'>('All');
  const [bucketFilter, setBucketFilter] = useState<ExpiryChartBucket | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortOption>('expiry-asc');

  // Modals & file handles
  const [secretModalOpen, setSecretModalOpen] = useState(false);
  const [editingSecret, setEditingSecret] = useState<SecretKeyEntry | null>(null);
  const [createFileModalOpen, setCreateFileModalOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const [fileHandle, setFileHandle] = useState<FsFileHandle | null>(null);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Restore linked FileSystemFileHandle from IndexedDB across page reloads
  useEffect(() => {
    let active = true;
    loadHandleFromIdb().then((savedHandle) => {
      if (active && savedHandle) {
        setFileHandle(savedHandle);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    setTimeout(() => {
      setFeedback((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  };

  const persistVault = (nextVault: SecretVaultFile): SecretVaultFile => {
    const sortedVault: SecretVaultFile = {
      ...nextVault,
      updatedAt: new Date().toISOString(),
      secrets: sortSecrets(nextVault.secrets, 'expiry-asc'),
    };
    saveVaultToLocalStorage(sortedVault);
    return sortedVault;
  };

  const syncVaultWithDisk = async (
    nextVault: SecretVaultFile,
    actionLabel: string
  ) => {
    const sortedVault = persistVault(nextVault);
    if (!autoSaveEnabled) {
      showToast('success', `${actionLabel} in localStorage.`);
      return;
    }

    const res = await saveVaultToDisk(sortedVault, fileHandle, {
      allowDownloadFallback: true,
    });
    if (res.handle) {
      setFileHandle(res.handle);
    }

    if (res.method === 'file-system-handle' || res.method === 'picker') {
      showToast(
        'success',
        `${actionLabel} and auto-saved ${sortedVault.secrets.length} keys to ${res.fileName}.`
      );
    } else if (res.method === 'download') {
      showToast(
        'success',
        `${actionLabel} and downloaded updated ${res.fileName} (${sortedVault.secrets.length} keys).`
      );
    } else {
      showToast('success', `${actionLabel} in localStorage.`);
    }
  };

  const secrets = useMemo(() => vault?.secrets ?? [], [vault]);

  // Metrics for GSC KPI strip
  const metrics = useMemo(() => {
    let urgent = 0; // expired or <= 7d
    let soon = 0; // 8-30d
    let healthy = 0; // >30d or never
    const bucketCounts: Record<ExpiryChartBucket, number> = {
      expired: 0,
      week: 0,
      twoWeeks: 0,
      month: 0,
      quarter: 0,
      later: 0,
    };

    for (const s of secrets) {
      const info = getExpiryInfo(s.expiresAt);
      bucketCounts[info.bucket] += 1;
      if (info.urgency === 'expired' || info.urgency === 'critical') {
        urgent += 1;
      } else if (info.urgency === 'soon') {
        soon += 1;
      } else {
        healthy += 1;
      }
    }

    return {
      total: secrets.length,
      urgent,
      soon,
      healthy,
      bucketCounts,
    };
  }, [secrets]);

  // Filtered and sorted secrets for active view
  const displayedSecrets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = secrets.filter((s) => {
      const info = getExpiryInfo(s.expiresAt);

      if (activeNav === 'expiring') {
        if (info.urgency !== 'expired' && info.urgency !== 'critical' && info.urgency !== 'soon') {
          return false;
        }
      }

      if (statusFilter === 'urgent') {
        if (info.urgency !== 'expired' && info.urgency !== 'critical') return false;
      } else if (statusFilter === 'soon') {
        if (info.urgency !== 'soon') return false;
      } else if (statusFilter === 'healthy') {
        if (info.urgency !== 'healthy') return false;
      }

      if (bucketFilter !== 'all' && info.bucket !== bucketFilter) {
        return false;
      }

      if (envFilter !== 'All' && s.environment !== envFilter) {
        return false;
      }

      if (q) {
        const haystack = `${s.name} ${s.service} ${s.environment} ${s.notes}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    return sortSecrets(filtered, sortBy);
  }, [secrets, activeNav, statusFilter, bucketFilter, envFilter, searchQuery, sortBy]);

  // Parse a selected or dropped JSON File (read-only on load so no browser write warning appears)
  const processLoadedFile = async (file: File, handle?: FsFileHandle) => {
    try {
      const text = await file.text();
      const { vault: parsedVault, importedCount } = parseSecretsJson(text, file.name);

      persistVault(parsedVault);
      if (handle) {
        setFileHandle(handle);
        await saveHandleToIdb(handle);
      }
      showToast(
        'success',
        `Loaded ${importedCount} ${importedCount === 1 ? 'key' : 'keys'} from ${file.name} into localStorage.`
      );

      setBucketFilter('all');
      setStatusFilter('all');
      if (activeNav === 'storage') setActiveNav('overview');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to parse JSON file.');
    }
  };

  const handleBrowseFile = async () => {
    const res = await pickFileWithFsApi();
    if (res.supported) {
      if (res.cancelled || !res.file) return;
      await processLoadedFile(res.file, res.handle);
      return;
    }
    // Fallback to standard hidden <input type="file">
    fileInputRef.current?.click();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processLoadedFile(file);
  };

  const handleCreateFile = async (fileName: string, initialSecret: SecretKeyEntry | null) => {
    const newVault: SecretVaultFile = {
      version: 1,
      fileName: fileName || DEFAULT_FILE_NAME,
      defaultPathHint: DEFAULT_PATH_HINT,
      updatedAt: new Date().toISOString(),
      secrets: initialSecret ? [initialSecret] : [],
    };

    const sortedNew = persistVault(newVault);
    const saveResult = await saveVaultToDisk(sortedNew, null);
    if (saveResult.handle) {
      setFileHandle(saveResult.handle);
      await saveHandleToIdb(saveResult.handle);
    }

    if (saveResult.method === 'cancelled') {
      showToast('success', 'Vault initialized in localStorage. You can export to Documents/mysecret.json anytime.');
    } else {
      showToast(
        'success',
        `Created ${saveResult.fileName} and linked auto-save.`
      );
    }
    setActiveNav('overview');
  };

  const handleSaveSecret = async (entry: SecretKeyEntry) => {
    const baseVault: SecretVaultFile = vault ?? {
      version: 1,
      fileName: DEFAULT_FILE_NAME,
      defaultPathHint: DEFAULT_PATH_HINT,
      updatedAt: new Date().toISOString(),
      secrets: [],
    };

    const exists = baseVault.secrets.some((s) => s.id === entry.id);
    const nextSecrets = exists
      ? baseVault.secrets.map((s) => (s.id === entry.id ? entry : s))
      : [entry, ...baseVault.secrets];

    await syncVaultWithDisk(
      {
        ...baseVault,
        secrets: nextSecrets,
      },
      exists ? `Updated "${entry.name}"` : `Added "${entry.name}"`
    );
  };

  const handleExtendExpiry = async (id: string, days: number) => {
    if (!vault) return;
    const nextSecrets = vault.secrets.map((s) => {
      if (s.id !== id) return s;
      // Extend from today or existing future date
      const base = s.expiresAt ? new Date(`${s.expiresAt}T00:00:00`) : new Date();
      const today = new Date();
      const anchor = base > today ? base : today;
      anchor.setDate(anchor.getDate() + days);
      const y = anchor.getFullYear();
      const m = String(anchor.getMonth() + 1).padStart(2, '0');
      const d = String(anchor.getDate()).padStart(2, '0');
      return {
        ...s,
        expiresAt: `${y}-${m}-${d}`,
        updatedAt: new Date().toISOString(),
      };
    });
    await syncVaultWithDisk(
      { ...vault, secrets: nextSecrets },
      `Extended expiration by ${days} days`
    );
  };

  const handleConfirmDelete = async (id: string) => {
    if (!vault) return;
    const target = vault.secrets.find((s) => s.id === id);
    setPendingDeleteId(null);
    await syncVaultWithDisk(
      {
        ...vault,
        secrets: vault.secrets.filter((s) => s.id !== id),
      },
      target ? `Deleted "${target.name}"` : 'Deleted secret key'
    );
  };

  const handleSyncToDisk = async () => {
    const activeVault: SecretVaultFile = vault ?? {
      version: 1,
      fileName: DEFAULT_FILE_NAME,
      defaultPathHint: DEFAULT_PATH_HINT,
      updatedAt: new Date().toISOString(),
      secrets: [],
    };
    const res = await saveVaultToDisk(activeVault, fileHandle);
    if (res.handle) {
      setFileHandle(res.handle);
      await saveHandleToIdb(res.handle);
    }
    if (res.method === 'file-system-handle') {
      showToast('success', `Synced ${activeVault.secrets.length} keys directly to ${res.fileName}.`);
    } else if (res.method === 'picker' || res.method === 'download') {
      showToast('success', `Saved ${res.fileName} (${activeVault.secrets.length} keys).`);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const firstItem = e.dataTransfer.items?.[0] as
      | (DataTransferItem & { getAsFileSystemHandle?: () => Promise<FsFileHandle | null> })
      | undefined;
    let droppedHandle: FsFileHandle | undefined;
    if (firstItem?.getAsFileSystemHandle) {
      try {
        const h = await firstItem.getAsFileSystemHandle();
        if (h) droppedHandle = h;
      } catch {
        // Ignore if handle unavailable
      }
    }
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processLoadedFile(file, droppedHandle);
    }
  };

  const activeFileName = vault?.fileName || DEFAULT_FILE_NAME;

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'expiring',
      label: 'Expiring Soon',
      icon: <Clock className="w-4 h-4" />,
      count: metrics.urgent + metrics.soon,
    },
    {
      id: 'all',
      label: 'All Secrets',
      icon: <ListFilter className="w-4 h-4" />,
      count: metrics.total,
    },
    {
      id: 'storage',
      label: 'File & Storage',
      icon: <HardDrive className="w-4 h-4" />,
    },
    {
      id: 'guide',
      label: 'Guide',
      icon: <BookOpen className="w-4 h-4" />,
    },
  ];

  const sectionTitle =
    activeNav === 'overview'
      ? 'Overview'
      : activeNav === 'expiring'
      ? 'Expiring Soon'
      : activeNav === 'all'
      ? 'All Secrets'
      : activeNav === 'storage'
      ? 'File & Storage'
      : 'Guide';

  const handleStartSession = () => {
    try {
      window.sessionStorage.setItem(SESSION_STARTED_KEY, '1');
    } catch {
      // Ignore sessionStorage restrictions gracefully
    }
    window.dispatchEvent(new Event(STARTED_CHANGE_EVENT));
  };

  if (!hydrated) {
    return <main className="min-h-screen bg-white" />;
  }

  if (!started) {
    return (
      <main className="min-h-screen bg-white text-[#202124] flex flex-col items-center justify-center px-6 text-center">
        <h1 className="font-display text-[28px] sm:text-[32px] font-semibold tracking-tight text-[#202124]">
          SecretKey Manager
        </h1>
        <button
          type="button"
          onClick={handleStartSession}
          className="mt-5 inline-flex items-center justify-center px-7 py-2.5 rounded-md bg-[#1A73E8] text-white text-[14px] font-medium hover:bg-[#1765CC] transition-colors cursor-pointer"
        >
          Start
        </button>
      </main>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F8F9FA] text-[#202124]">
      {/* Hidden File Input Fallback for all browsers & iframes */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar (GSC Navigation Rail) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[248px] bg-white border-r border-[#DADCE0] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-[#E8EAED]">
          <button
            type="button"
            onClick={() => {
              setActiveNav('overview');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-md bg-[#1A73E8] text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </span>
            <span className="font-display text-[16px] font-semibold tracking-tight text-[#202124]">
              SecretKey Console
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="p-1 rounded-md text-[#5F6368] hover:bg-[#F1F3F4] lg:hidden cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active File Context */}
        <div className="px-4 py-3.5 border-b border-[#E8EAED]">
          <div className="text-[11px] font-medium text-[#5F6368] mb-1">
            Active local file
          </div>
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#202124] truncate">
            <FileJson className="w-4 h-4 text-[#1A73E8] shrink-0" />
            <span className="font-mono truncate">{activeFileName}</span>
          </div>
          <div className="text-[12px] text-[#5F6368] mt-0.5 tabular-nums">
            {metrics.total} {metrics.total === 1 ? 'key' : 'keys'} ·{' '}
            {fileHandle ? 'Auto-save linked' : 'localStorage synced'}
          </div>
          <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#3C4043] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSaveEnabled}
              onChange={(e) => setAutoSaveEnabled(e.target.checked)}
              className="rounded border-[#DADCE0] text-[#1A73E8] focus:ring-[#1A73E8]"
            />
            <span>Auto-save every key to .json</span>
          </label>
        </div>

        {/* Nav Links */}
        <nav aria-label="Primary" className="flex-1 px-2.5 py-3 space-y-1">
          {navItems.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                  if (item.id !== 'expiring') {
                    setStatusFilter('all');
                  }
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-r-full text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#E8F0FE] text-[#1967D2]'
                    : 'text-[#3C4043] hover:bg-[#F1F3F4]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className={isActive ? 'text-[#1967D2]' : 'text-[#5F6368]'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && (
                  <span
                    className={`text-[12px] tabular-nums ${
                      isActive ? 'text-[#1967D2] font-semibold' : 'text-[#5F6368]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom File Quick Actions */}
        <div className="p-3 border-t border-[#E8EAED] space-y-2">
          <button
            type="button"
            onClick={handleSyncToDisk}
            disabled={!vault || vault.secrets.length === 0}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-[#DADCE0] bg-white text-[13px] font-medium text-[#3C4043] hover:bg-[#F8F9FA] disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-default whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#1A73E8]" />
            <span>Save {activeFileName}</span>
          </button>
          <p className="text-[11px] text-[#5F6368] text-center truncate">
            Default path: {DEFAULT_PATH_HINT}
          </p>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, max 2 actions on right */}
        <header className="h-14 bg-white border-b border-[#DADCE0] px-4 sm:px-6 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="p-1.5 rounded-md text-[#5F6368] hover:bg-[#F1F3F4] lg:hidden cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-[14px] min-w-0">
              <span className="text-[#5F6368] hidden sm:inline whitespace-nowrap">
                Local Vault
              </span>
              <span className="text-[#DADCE0] hidden sm:inline">/</span>
              <span className="font-mono text-[13px] text-[#5F6368] hidden md:inline truncate max-w-[180px]">
                {activeFileName}
              </span>
              <span className="text-[#DADCE0] hidden md:inline">/</span>
              <h1 className="font-semibold text-[#202124] truncate">
                {sectionTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleBrowseFile}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#DADCE0] bg-white text-[13px] font-medium text-[#3C4043] hover:bg-[#F8F9FA] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-4 h-4 text-[#5F6368]" />
              <span>Load File</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingSecret(null);
                setSecretModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#1A73E8] text-white text-[13px] font-medium hover:bg-[#1765CC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Secret</span>
            </button>
          </div>
        </header>

        {/* Feedback Toast Banner */}
        {feedback && (
          <div className="px-4 sm:px-6 pt-4 max-w-[1240px] w-full mx-auto">
            <div
              role="status"
              className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border text-[13px] ${
                feedback.type === 'success'
                  ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Dismiss message"
                className="p-0.5 hover:opacity-75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-[1240px] w-full mx-auto space-y-6">
          {!hydrated ? (
            /* Clean skeleton preserving exact layout geometry */
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-24 bg-white border border-[#DADCE0] rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-48 bg-white border border-[#DADCE0] rounded-lg animate-pulse" />
            </div>
          ) : activeNav === 'storage' ? (
            /* File & Storage: Clean .json Preview */
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="space-y-6"
            >
              <div className="bg-white border border-[#DADCE0] rounded-lg p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <div className="flex items-center gap-2">
                        <FileJson className="w-4 h-4 text-[#1A73E8]" />
                        <h2 className="text-[15px] font-semibold text-[#202124]">
                          <span className="font-mono">{activeFileName}</span> Preview
                        </h2>
                      </div>
                      <span className="text-[#DADCE0]" aria-hidden="true">|</span>
                      <span className="text-[13px] font-medium text-[#1A73E8] tabular-nums">
                        Total keys in .json preview: {metrics.total}
                      </span>
                    </div>
                    <p className="text-[13px] text-[#5F6368] mt-1">
                      Stored locally in browser <span className="font-mono">localStorage</span> · zero server transmission
                    </p>
                  </div>
                </div>

                <pre className="bg-[#F8F9FA] border border-[#E8EAED] rounded-md p-4 text-[12px] font-mono text-[#3C4043] overflow-x-auto max-h-[540px]">
                  {vault
                    ? JSON.stringify(
                        {
                          ...vault,
                          secrets: vault.secrets.map((s) => ({
                            ...s,
                            value: s.value ? '••••••••' + s.value.slice(-4) : '',
                          })),
                        },
                        null,
                        2
                      )
                    : '// localStorage is currently empty. Load or create mysecret.json to preview.'}
                </pre>
              </div>
            </motion.div>
          ) : activeNav === 'guide' ? (
            /* User Guide: Container-free section-by-section points */
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="max-w-3xl space-y-6 pb-8"
            >
              <div
                role="note"
                className="flex items-start gap-3 rounded-lg border border-[#FDE293] border-l-4 border-l-[#F9AB00] bg-[#FEF7E0] px-4 py-3 text-[13px] leading-relaxed text-[#7C4A03]"
              >
                <AlertTriangle className="w-4 h-4 text-[#B06000] shrink-0 mt-0.5" />
                <p>
                  <span className="font-semibold text-[#5F3702]">Note:</span> When you use this app, Save your{' '}
                  <span className="font-mono font-medium text-[#5F3702]">mysecret.json</span> file in{' '}
                  <span className="font-mono font-medium text-[#5F3702]">Documents/mysecret.json</span>. OneDrive will automatically sync it to the cloud, ensuring it&apos;s always available whenever you need it.
                </p>
              </div>

              <section>
                <h2 className="text-[16px] font-semibold text-[#202124] mb-2.5">
                  1. How to Add Secret
                </h2>
                <ol className="space-y-2 text-[13px] text-[#3C4043] leading-relaxed pl-1">
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">a.</span>
                    <span>
                      Click <span className="font-medium text-[#202124]">Add Secret</span> in the top bar (or on the start panel).
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">b.</span>
                    <span>
                      Enter the <span className="font-medium">Key name</span>, <span className="font-medium">Service / Provider</span>, and <span className="font-medium">Environment</span> (<span className="font-mono">Production</span>, <span className="font-mono">Staging</span>, <span className="font-mono">Development</span>, or <span className="font-mono">Other</span>).
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">c.</span>
                    <span>
                      <span className="font-medium text-[#202124]">Secret value is optional</span>—enter it if you want it stored locally, or leave it blank if you keep sensitive values in another vault and only want to track renewal dates here.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">d.</span>
                    <span>
                      Set the <span className="font-medium">Start date</span> and <span className="font-medium">Expiration date</span> (or click a quick preset: <span className="font-mono">+7 days</span>, <span className="font-mono">+30 days</span>, <span className="font-mono">+90 days</span>, or <span className="font-mono">+1 year</span>), add optional <span className="font-medium">Notes</span>, and click <span className="font-medium text-[#202124]">Save to local vault</span>.
                    </span>
                  </li>
                </ol>
              </section>

              <section className="border-t border-[#E8EAED] pt-6">
                <h2 className="text-[16px] font-semibold text-[#202124] mb-2.5">
                  2. How to Load Your Existing Secret File
                </h2>
                <ol className="space-y-2 text-[13px] text-[#3C4043] leading-relaxed pl-1">
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">a.</span>
                    <span>
                      Click <span className="font-medium text-[#202124]">Load File</span> in the top bar or choose <span className="font-medium text-[#202124]">Load Existing File</span> on the start panel.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">b.</span>
                    <span>
                      Select your <span className="font-mono">.json</span> file (such as <span className="font-mono">mysecret.json</span>), or drag and drop the <span className="font-mono">.json</span> file directly onto the start panel.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">c.</span>
                    <span>
                      Your stored keys load immediately into the dashboard without any login or server upload, automatically sorted by earliest expiration date.
                    </span>
                  </li>
                </ol>
              </section>

              <section className="border-t border-[#E8EAED] pt-6">
                <h2 className="text-[16px] font-semibold text-[#202124] mb-2.5">
                  3. Where Data Stores &amp; Auto-Save
                </h2>
                <ol className="space-y-2 text-[13px] text-[#3C4043] leading-relaxed pl-1">
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">a.</span>
                    <span>
                      All keys are saved locally in your browser&apos;s <span className="font-mono">localStorage</span> and in your local <span className="font-mono">.json</span> file (default location: <span className="font-mono">{DEFAULT_PATH_HINT}</span>).
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">b.</span>
                    <span>
                      Keep <span className="font-medium text-[#202124]">Auto-save every key to .json</span> checked in the sidebar so every added, edited, extended, or deleted key automatically saves back to your <span className="font-mono">.json</span> file.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">c.</span>
                    <span>
                      You can also click <span className="font-medium text-[#202124]">Save {activeFileName}</span> in the sidebar anytime to manually save your file, or open <span className="font-medium text-[#202124]">File &amp; Storage</span> to preview the live <span className="font-mono">.json</span> contents.
                    </span>
                  </li>
                </ol>
              </section>

              <section className="border-t border-[#E8EAED] pt-6">
                <h2 className="text-[16px] font-semibold text-[#202124] mb-2.5">
                  4. Track Your Secrets, Expiry Priority &amp; 0 to 1 Year Days Tracking
                </h2>
                <ol className="space-y-2 text-[13px] text-[#3C4043] leading-relaxed pl-1">
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">a.</span>
                    <span>
                      Keys are sorted automatically by <span className="font-medium text-[#202124]">Expiry priority (Soonest first)</span> so overdue and urgent keys always stay at the top of the table.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">b.</span>
                    <div>
                      <span>
                        <span className="font-medium text-[#202124]">Overview</span> tracks every key across <span className="font-medium">0 days to 1 year+</span> using clickable filter cards:
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 mt-2 text-[12px] text-[#5F6368]">
                        <div><span className="font-medium text-[#DC2626]">Expired</span> — Past expiration date (overdue)</div>
                        <div><span className="font-medium text-[#C2410C]">0–7 days</span> — Critical immediate rotation</div>
                        <div><span className="font-medium text-[#B45309]">8–14 days</span> — Urgent two-week window</div>
                        <div><span className="font-medium text-[#A16207]">15–30 days</span> — Expiring within 1 month</div>
                        <div><span className="font-medium text-[#1A73E8]">31–90 days</span> — Upcoming quarterly renewal</div>
                        <div><span className="font-medium text-[#15803D]">90 days+</span> — Healthy (including +1 year keys)</div>
                      </div>
                    </div>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">c.</span>
                    <span>
                      Click any card in <span className="font-medium text-[#202124]">Overview</span> (or open <span className="font-medium text-[#202124]">Expiring Soon</span> in the sidebar) to filter keys needing attention, and use the search box or environment dropdown to narrow your list.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-medium text-[#1A73E8] shrink-0">d.</span>
                    <span>
                      Once a key is rotated, click <span className="font-medium text-[#1A73E8]">+30d</span> on that row to extend its expiration date by 30 days, or click the edit icon to set a new start and expiration date.
                    </span>
                  </li>
                </ol>
              </section>
            </motion.div>
          ) : secrets.length === 0 ? (
            /* First-Visit / Empty State with clear Load File & Create Secret File options */
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`bg-white border rounded-lg p-8 sm:p-10 transition-colors ${
                isDragging ? 'border-[#1A73E8] bg-[#E8F0FE]/25' : 'border-[#DADCE0]'
              }`}
            >
              <div className="max-w-2xl">
                <h2 className="text-[22px] font-semibold text-[#202124] tracking-tight text-balance">
                  Manage your local secrets with automatic expiry priority
                </h2>
                <p className="text-[14px] text-[#5F6368] mt-2 leading-relaxed">
                  No login or server database required. Load an existing <span className="font-mono text-[#3C4043]">mysecret.json</span> file from your computer or create a new secret file stored by default in <span className="font-mono text-[#3C4043]">{DEFAULT_PATH_HINT}</span> and cached in browser <span className="font-mono text-[#3C4043]">localStorage</span>.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-7">
                  <button
                    type="button"
                    onClick={handleBrowseFile}
                    className="flex flex-col items-start text-left p-5 rounded-lg border border-[#DADCE0] bg-[#F8F9FA] hover:border-[#1A73E8] hover:bg-[#E8F0FE]/40 transition-colors cursor-pointer group"
                  >
                    <div className="w-9 h-9 rounded-md bg-white border border-[#DADCE0] flex items-center justify-center text-[#1A73E8] mb-3 group-hover:border-[#1A73E8]">
                      <FolderOpen className="w-4 h-4" />
                    </div>
                    <span className="text-[15px] font-semibold text-[#202124]">
                      Load Existing File
                    </span>
                    <span className="text-[13px] text-[#5F6368] mt-1 leading-snug">
                      Browse or drop <span className="font-mono">mysecret.json</span> to parse keys into localStorage and sort by expiry.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCreateFileModalOpen(true)}
                    className="flex flex-col items-start text-left p-5 rounded-lg border border-[#1A73E8] bg-[#E8F0FE]/30 hover:bg-[#E8F0FE]/60 transition-colors cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-md bg-[#1A73E8] text-white flex items-center justify-center mb-3">
                      <FilePlus2 className="w-4 h-4" />
                    </div>
                    <span className="text-[15px] font-semibold text-[#202124]">
                      Create Secret File
                    </span>
                    <span className="text-[13px] text-[#5F6368] mt-1 leading-snug">
                      Initialize <span className="font-mono">Documents/mysecret.json</span> on your machine and add your first key.
                    </span>
                  </button>
                </div>

                <div className="mt-6 pt-5 border-t border-[#E8EAED] flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#5F6368]">
                  <span>
                    Tip: You can also drag and drop a JSON file anywhere on this panel.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSecret(null);
                      setSecretModalOpen(true);
                    }}
                    className="font-medium text-[#1A73E8] hover:underline cursor-pointer"
                  >
                    Or add a single key directly →
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            /* Populated GSC-style Dashboard */
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="space-y-5"
            >
              {/* GSC KPI Summary Strip: Total Keys + 6 Expiry Windows (Shown on Overview) */}
              {activeNav === 'overview' && (
                <section
                  aria-label="Secret key summary metrics"
                  className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setBucketFilter('all');
                    }}
                    aria-pressed={statusFilter === 'all' && bucketFilter === 'all'}
                    className={`text-left bg-white border rounded-lg px-3.5 py-3 transition-colors cursor-pointer ${
                      statusFilter === 'all' && bucketFilter === 'all'
                        ? 'border-[#1A73E8] ring-1 ring-[#1A73E8]'
                        : 'border-[#DADCE0] hover:border-[#BDC1C6]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[#3C4043] truncate">
                        Total keys
                      </span>
                      <span className="text-[11px] text-[#5F6368] truncate">
                        All
                      </span>
                    </div>
                    <div className="text-xl font-semibold text-[#202124] tabular-nums mt-1">
                      {metrics.total}
                    </div>
                  </button>

                  {(
                    [
                      {
                        key: 'expired',
                        label: 'Expired',
                        sub: 'Overdue',
                        textColor: 'text-[#DC2626]',
                        activeRing: 'border-[#DC2626] ring-1 ring-[#DC2626]',
                      },
                      {
                        key: 'week',
                        label: '0–7 days',
                        sub: 'Critical',
                        textColor: 'text-[#C2410C]',
                        activeRing: 'border-[#EA580C] ring-1 ring-[#EA580C]',
                      },
                      {
                        key: 'twoWeeks',
                        label: '8–14 days',
                        sub: 'Urgent',
                        textColor: 'text-[#B45309]',
                        activeRing: 'border-[#D97706] ring-1 ring-[#D97706]',
                      },
                      {
                        key: 'month',
                        label: '15–30 days',
                        sub: 'Expiring soon',
                        textColor: 'text-[#A16207]',
                        activeRing: 'border-[#CA8A04] ring-1 ring-[#CA8A04]',
                      },
                      {
                        key: 'quarter',
                        label: '31–90 days',
                        sub: 'Upcoming',
                        textColor: 'text-[#1A73E8]',
                        activeRing: 'border-[#1A73E8] ring-1 ring-[#1A73E8]',
                      },
                      {
                        key: 'later',
                        label: '90 days+',
                        sub: 'Healthy',
                        textColor: 'text-[#15803D]',
                        activeRing: 'border-[#16A34A] ring-1 ring-[#16A34A]',
                      },
                    ] as const
                  ).map((b) => {
                    const count = metrics.bucketCounts[b.key];
                    const isSelected = bucketFilter === b.key;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => {
                          setBucketFilter(isSelected ? 'all' : b.key);
                          setStatusFilter('all');
                        }}
                        aria-pressed={isSelected}
                        className={`text-left bg-white border rounded-lg px-3.5 py-3 transition-colors cursor-pointer ${
                          isSelected
                            ? b.activeRing
                            : 'border-[#DADCE0] hover:border-[#BDC1C6]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-medium text-[#3C4043] truncate">
                            {b.label}
                          </span>
                          <span className="text-[11px] text-[#5F6368] truncate">
                            {b.sub}
                          </span>
                        </div>
                        <div
                          className={`text-xl font-semibold tabular-nums mt-1 ${
                            count > 0 ? b.textColor : 'text-[#80868B]'
                          }`}
                        >
                          {count}
                        </div>
                      </button>
                    );
                  })}
                </section>
              )}

              {/* Search, Filter & Priority Sort Toolbar */}
              <div className="bg-white border border-[#DADCE0] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-4 h-4 text-[#5F6368] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by key name, service, notes..."
                      aria-label="Filter secret keys"
                      className="w-full pl-9 pr-3 py-1.5 border border-[#DADCE0] rounded-md text-[13px] text-[#202124] placeholder:text-[#80868B] focus:outline-none focus:border-[#1A73E8]"
                    />
                  </div>

                  {activeNav !== 'expiring' && (
                    <div className="inline-flex items-center bg-[#F1F3F4] p-0.5 rounded-md text-[12px]">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'urgent', label: 'Critical' },
                          { id: 'soon', label: 'Soon' },
                          { id: 'healthy', label: 'Healthy' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            statusFilter === tab.id
                              ? 'bg-white text-[#202124] shadow-xs'
                              : 'text-[#5F6368] hover:text-[#202124]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
                  <select
                    aria-label="Filter by environment"
                    value={envFilter}
                    onChange={(e) =>
                      setEnvFilter(e.target.value as SecretEnvironment | 'All')
                    }
                    className="bg-white border border-[#DADCE0] rounded-md px-2.5 py-1.5 text-[#3C4043] font-medium focus:outline-none focus:border-[#1A73E8]"
                  >
                    <option value="All">All environments</option>
                    <option value="Production">Production</option>
                    <option value="Staging">Staging</option>
                    <option value="Development">Development</option>
                    <option value="Other">Other</option>
                  </select>

                  <select
                    aria-label="Sort secrets"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="bg-white border border-[#DADCE0] rounded-md px-2.5 py-1.5 text-[#3C4043] font-medium focus:outline-none focus:border-[#1A73E8]"
                  >
                    <option value="expiry-asc">Priority: Expiry (Soonest first)</option>
                    <option value="expiry-desc">Expiry (Latest first)</option>
                    <option value="name-asc">Key Name (A–Z)</option>
                    <option value="updated-desc">Recently Updated</option>
                  </select>
                </div>
              </div>

              {/* Priority Secrets Table */}
              <SecretsTable
                secrets={displayedSecrets}
                sortBy={sortBy}
                onChangeSort={setSortBy}
                onEdit={(secret) => {
                  setEditingSecret(secret);
                  setSecretModalOpen(true);
                }}
                onDelete={(id) => setPendingDeleteId(id)}
                onExtendExpiry={handleExtendExpiry}
              />
            </motion.div>
          )}
        </main>
      </div>

      {/* Add / Edit Secret Modal */}
      <SecretModal
        isOpen={secretModalOpen}
        editingSecret={editingSecret}
        onClose={() => {
          setSecretModalOpen(false);
          setEditingSecret(null);
        }}
        onSave={handleSaveSecret}
      />

      {/* Create Secret File Modal */}
      <CreateFileModal
        isOpen={createFileModalOpen}
        onClose={() => setCreateFileModalOpen(false)}
        onCreateFile={handleCreateFile}
      />

      {/* Confirm Delete Modal (replaces window.confirm cleanly) */}
      {pendingDeleteId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#DADCE0] rounded-lg max-w-sm w-full p-5 shadow-lg">
            <h3 className="text-[15px] font-semibold text-[#202124]">
              Delete secret key?
            </h3>
            <p className="text-[13px] text-[#5F6368] mt-1.5">
              This removes the key from browser <span className="font-mono">localStorage</span>. Export your <span className="font-mono">{activeFileName}</span> file to update your local disk copy.
            </p>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setPendingDeleteId(null)}
                className="px-3.5 py-1.5 rounded-md border border-[#DADCE0] text-[13px] font-medium text-[#3C4043] hover:bg-[#F8F9FA] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleConfirmDelete(pendingDeleteId)}
                className="px-3.5 py-1.5 rounded-md bg-[#DC2626] text-white text-[13px] font-medium hover:bg-[#B91C1C] cursor-pointer"
              >
                Delete key
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
