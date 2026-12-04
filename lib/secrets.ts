export type SecretEnvironment = 'Production' | 'Staging' | 'Development' | 'Other';

export interface SecretKeyEntry {
  id: string;
  name: string;
  value: string;
  service: string;
  environment: SecretEnvironment;
  startDate: string | null; // YYYY-MM-DD
  expiresAt: string | null; // YYYY-MM-DD
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SecretVaultFile {
  version: number;
  fileName: string;
  defaultPathHint: string;
  updatedAt: string;
  secrets: SecretKeyEntry[];
}

export type ExpiryUrgency = 'expired' | 'critical' | 'soon' | 'healthy';

export type ExpiryChartBucket =
  | 'expired'
  | 'week'
  | 'twoWeeks'
  | 'month'
  | 'quarter'
  | 'later';

export type SortOption =
  | 'expiry-asc'
  | 'expiry-desc'
  | 'name-asc'
  | 'updated-desc';

export interface ExpiryInfo {
  urgency: ExpiryUrgency;
  bucket: ExpiryChartBucket;
  daysRemaining: number | null;
  label: string;
  formattedDate: string;
}

export const DEFAULT_FILE_NAME = 'mysecret.json';
export const DEFAULT_PATH_HINT = 'Documents/mysecret.json';
const STORAGE_VAULT_KEY = 'secretkey_console_vault_v1';

// Minimal File System Access API types for TypeScript safety
export interface FsFileHandle {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface WindowWithFs extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    startIn?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FsFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    startIn?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<FsFileHandle>;
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return formatDateInput(d);
}

export function addDaysToDate(baseDateStr: string | null, days: number): string {
  const base =
    baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)
      ? new Date(`${baseDateStr}T00:00:00`)
      : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : base;
  safeBase.setDate(safeBase.getDate() + days);
  return formatDateInput(safeBase);
}

export function normalizeDateString(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const str = String(raw).trim();
  if (!str || str.toLowerCase() === 'never' || str.toLowerCase() === 'none') {
    return null;
  }
  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const parsed = new Date(`${str}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : str;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatDateInput(parsed);
}

export function getExpiryInfo(expiresAt: string | null): ExpiryInfo {
  if (!expiresAt) {
    return {
      urgency: 'healthy',
      bucket: 'later',
      daysRemaining: null,
      label: 'No expiry',
      formattedDate: 'Never',
    };
  }

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = expiresAt.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return {
      urgency: 'healthy',
      bucket: 'later',
      daysRemaining: null,
      label: 'No expiry',
      formattedDate: 'Never',
    };
  }

  const targetMidnight = new Date(parts[0], parts[1] - 1, parts[2]);
  const diffMs = targetMidnight.getTime() - todayMidnight.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  let urgency: ExpiryUrgency;
  let bucket: ExpiryChartBucket;
  let label: string;

  if (diffDays < 0) {
    urgency = 'expired';
    bucket = 'expired';
    const overdue = Math.abs(diffDays);
    label = overdue === 1 ? 'Expired 1d ago' : `Expired ${overdue}d ago`;
  } else if (diffDays === 0) {
    urgency = 'critical';
    bucket = 'week';
    label = 'Expires today';
  } else if (diffDays <= 7) {
    urgency = 'critical';
    bucket = 'week';
    label = diffDays === 1 ? '1d left' : `${diffDays}d left`;
  } else if (diffDays <= 14) {
    urgency = 'soon';
    bucket = 'twoWeeks';
    label = `${diffDays}d left`;
  } else if (diffDays <= 30) {
    urgency = 'soon';
    bucket = 'month';
    label = `${diffDays}d left`;
  } else if (diffDays <= 90) {
    urgency = 'healthy';
    bucket = 'quarter';
    label = `${diffDays}d left`;
  } else {
    urgency = 'healthy';
    bucket = 'later';
    label = `${diffDays}d left`;
  }

  return {
    urgency,
    bucket,
    daysRemaining: diffDays,
    label,
    formattedDate: expiresAt,
  };
}

export function sortSecrets(
  secrets: SecretKeyEntry[],
  sortBy: SortOption = 'expiry-asc'
): SecretKeyEntry[] {
  const copy = [...secrets];

  copy.sort((a, b) => {
    if (sortBy === 'name-asc') {
      return a.name.localeCompare(b.name);
    }

    if (sortBy === 'updated-desc') {
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    }

    const infoA = getExpiryInfo(a.expiresAt);
    const infoB = getExpiryInfo(b.expiresAt);
    const daysA = infoA.daysRemaining;
    const daysB = infoB.daysRemaining;

    if (sortBy === 'expiry-asc') {
      // Keys with an expiration date always prioritize ahead of "Never expires"
      if (daysA === null && daysB === null) return a.name.localeCompare(b.name);
      if (daysA === null) return 1;
      if (daysB === null) return -1;
      if (daysA !== daysB) return daysA - daysB;
      return a.name.localeCompare(b.name);
    }

    // expiry-desc: Never expires or furthest date first
    if (daysA === null && daysB === null) return a.name.localeCompare(b.name);
    if (daysA === null) return -1;
    if (daysB === null) return 1;
    if (daysA !== daysB) return daysB - daysA;
    return a.name.localeCompare(b.name);
  });

  return copy;
}

export function maskSecretValue(value: string): string {
  if (!value) return '••••••••';
  if (value.length <= 6) return '•'.repeat(Math.max(value.length, 6));
  const tail = value.slice(-4);
  return `••••••••••••${tail}`;
}

export function normalizeEnvironment(raw: unknown): SecretEnvironment {
  const val = String(raw || '').trim().toLowerCase();
  if (val.startsWith('prod')) return 'Production';
  if (val.startsWith('stag')) return 'Staging';
  if (val.startsWith('dev') || val.startsWith('local')) return 'Development';
  return 'Other';
}

function normalizeEntry(raw: Record<string, unknown>, fallbackName?: string): SecretKeyEntry {
  const nowIso = new Date().toISOString();
  const name = String(
    raw.name ?? raw.key ?? raw.keyName ?? raw.title ?? fallbackName ?? 'Untitled Key'
  ).trim();
  const value = String(raw.value ?? raw.secret ?? raw.token ?? raw.apiKey ?? '').trim();
  const service = String(raw.service ?? raw.provider ?? raw.platform ?? raw.category ?? 'General').trim();
  const startDate = normalizeDateString(
    raw.startDate ?? raw.start ?? raw.issuedAt ?? raw.validFrom ?? null
  );
  const expiresAt = normalizeDateString(
    raw.expiresAt ?? raw.expiry ?? raw.expiration ?? raw.expires ?? raw.expiryDate ?? null
  );
  const notes = String(raw.notes ?? raw.description ?? '').trim();

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createId(),
    name: name || 'Untitled Key',
    value,
    service: service || 'General',
    environment: normalizeEnvironment(raw.environment ?? raw.env ?? 'Production'),
    startDate,
    expiresAt,
    notes,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso,
  };
}

export function parseSecretsJson(
  rawText: string,
  fileName = DEFAULT_FILE_NAME
): { vault: SecretVaultFile; importedCount: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON syntax. Please verify the selected file is valid JSON.');
  }

  let rawItems: SecretKeyEntry[] = [];

  if (Array.isArray(parsed)) {
    rawItems = parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => normalizeEntry(item, `KEY_${idx + 1}`));
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidateArray = obj.secrets ?? obj.keys ?? obj.items ?? obj.data;

    if (Array.isArray(candidateArray)) {
      rawItems = candidateArray
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => normalizeEntry(item, `KEY_${idx + 1}`));
    } else {
      // Support flat key-value JSON map e.g. { "STRIPE_KEY": "sk_...", "DB_KEY": { value: "...", expiresAt: "..." } }
      const reservedKeys = new Set(['version', 'fileName', 'defaultPathHint', 'updatedAt']);
      rawItems = Object.entries(obj)
        .filter(([k]) => !reservedKeys.has(k))
        .map(([k, v]) => {
          if (typeof v === 'string' || typeof v === 'number') {
            return normalizeEntry({ name: k, value: String(v) }, k);
          }
          if (v && typeof v === 'object') {
            return normalizeEntry(v as Record<string, unknown>, k);
          }
          return normalizeEntry({ name: k, value: '' }, k);
        });
    }
  } else {
    throw new Error('Unsupported JSON root type. Expected an object or an array of secret keys.');
  }

  const resolvedFileName =
    parsed &&
    typeof parsed === 'object' &&
    !Array.isArray(parsed) &&
    typeof (parsed as Record<string, unknown>).fileName === 'string'
      ? String((parsed as Record<string, unknown>).fileName)
      : fileName;

  return {
    vault: {
      version: 1,
      fileName: resolvedFileName || DEFAULT_FILE_NAME,
      defaultPathHint: DEFAULT_PATH_HINT,
      updatedAt: new Date().toISOString(),
      secrets: sortSecrets(rawItems, 'expiry-asc'),
    },
    importedCount: rawItems.length,
  };
}

let cachedRawVault: string | null = null;
let cachedParsedVault: SecretVaultFile | null = null;
const VAULT_CHANGE_EVENT = 'secretkey-vault-change';

export function subscribeVault(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === STORAGE_VAULT_KEY) callback();
  };
  const onCustom = () => callback();
  window.addEventListener('storage', onStorage);
  window.addEventListener(VAULT_CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(VAULT_CHANGE_EVENT, onCustom);
  };
}

export function getVaultServerSnapshot(): SecretVaultFile | null {
  return null;
}

export function getVaultSnapshot(): SecretVaultFile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_VAULT_KEY);
    if (raw === cachedRawVault) {
      return cachedParsedVault;
    }
    cachedRawVault = raw;
    if (!raw) {
      cachedParsedVault = null;
      return null;
    }
    const parsed = JSON.parse(raw) as SecretVaultFile;
    if (!parsed || !Array.isArray(parsed.secrets)) {
      cachedParsedVault = null;
      return null;
    }
    cachedParsedVault = {
      version: parsed.version || 1,
      fileName: parsed.fileName || DEFAULT_FILE_NAME,
      defaultPathHint: parsed.defaultPathHint || DEFAULT_PATH_HINT,
      updatedAt: parsed.updatedAt || new Date().toISOString(),
      secrets: sortSecrets(parsed.secrets, 'expiry-asc'),
    };
    return cachedParsedVault;
  } catch {
    cachedRawVault = null;
    cachedParsedVault = null;
    return null;
  }
}

export function loadVaultFromLocalStorage(): SecretVaultFile | null {
  return getVaultSnapshot();
}

export function saveVaultToLocalStorage(vault: SecretVaultFile): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(vault);
  window.localStorage.setItem(STORAGE_VAULT_KEY, serialized);
  cachedRawVault = serialized;
  cachedParsedVault = vault;
  window.dispatchEvent(new Event(VAULT_CHANGE_EVENT));
}

export function clearVaultFromLocalStorage(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(STORAGE_VAULT_KEY);
  cachedRawVault = null;
  cachedParsedVault = null;
  window.dispatchEvent(new Event(VAULT_CHANGE_EVENT));
}

export function downloadVaultJson(vault: SecretVaultFile): void {
  const json = JSON.stringify(vault, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = vault.fileName || DEFAULT_FILE_NAME;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const HANDLE_DB_NAME = 'secretkey_console_handles';
const HANDLE_STORE_NAME = 'handles';
const HANDLE_RECORD_KEY = 'active_vault_file';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(HANDLE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
        db.createObjectStore(HANDLE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveHandleToIdb(handle: FsFileHandle): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(HANDLE_STORE_NAME).put(handle, HANDLE_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB storage errors gracefully
  }
}

export async function loadHandleFromIdb(): Promise<FsFileHandle | null> {
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FsFileHandle | null>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readonly');
      const req = tx.objectStore(HANDLE_STORE_NAME).get(HANDLE_RECORD_KEY);
      req.onsuccess = () => resolve((req.result as FsFileHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearHandleFromIdb(): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE_NAME, 'readwrite');
      tx.objectStore(HANDLE_STORE_NAME).delete(HANDLE_RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function ensureHandleWritePermission(
  handle: FsFileHandle,
  requestIfPrompt = true
): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    if (handle.queryPermission) {
      const state = await handle.queryPermission({ mode: 'readwrite' });
      if (state === 'granted') return 'granted';
      if (state === 'prompt' && requestIfPrompt && handle.requestPermission) {
        return await handle.requestPermission({ mode: 'readwrite' });
      }
      return state;
    }
    return 'granted';
  } catch {
    return 'denied';
  }
}

export async function saveVaultToDisk(
  vault: SecretVaultFile,
  existingHandle?: FsFileHandle | null,
  options?: { allowDownloadFallback?: boolean }
): Promise<{
  method: 'file-system-handle' | 'picker' | 'download' | 'cancelled' | 'local-only';
  handle?: FsFileHandle;
  fileName: string;
}> {
  const json = JSON.stringify(vault, null, 2);
  const allowDownloadFallback = options?.allowDownloadFallback ?? true;

  // 1. Write back in-place to already-linked file handle if available
  if (existingHandle) {
    try {
      const perm = await ensureHandleWritePermission(existingHandle, true);
      if (perm === 'granted') {
        const writable = await existingHandle.createWritable();
        await writable.write(json);
        await writable.close();
        await saveHandleToIdb(existingHandle);
        return {
          method: 'file-system-handle',
          handle: existingHandle,
          fileName: existingHandle.name,
        };
      }
      if (perm === 'denied') {
        if (!allowDownloadFallback) {
          return {
            method: 'local-only',
            fileName: vault.fileName || DEFAULT_FILE_NAME,
          };
        }
        downloadVaultJson(vault);
        return {
          method: 'download',
          fileName: vault.fileName || DEFAULT_FILE_NAME,
        };
      }
    } catch {
      // Fall through to picker or download if handle moved or is stale
    }
  }

  // 2. Try native File System Access API targeting Documents/mysecret.json
  const win = typeof window !== 'undefined' ? (window as WindowWithFs) : undefined;
  if (win?.showSaveFilePicker) {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: vault.fileName || DEFAULT_FILE_NAME,
        startIn: 'documents',
        types: [
          {
            description: 'JSON Secret Vault',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      await saveHandleToIdb(handle);
      return {
        method: 'picker',
        handle,
        fileName: handle.name,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { method: 'cancelled', fileName: vault.fileName };
      }
      // SecurityError in iframe or unsupported context -> fall back to download
    }
  }

  if (!allowDownloadFallback) {
    return {
      method: 'local-only',
      fileName: vault.fileName || DEFAULT_FILE_NAME,
    };
  }

  // 3. Universal browser download fallback (saves mysecret.json)
  downloadVaultJson(vault);
  return {
    method: 'download',
    fileName: vault.fileName || DEFAULT_FILE_NAME,
  };
}

export async function pickFileWithFsApi(): Promise<{
  supported: boolean;
  cancelled?: boolean;
  file?: File;
  handle?: FsFileHandle;
}> {
  const win = typeof window !== 'undefined' ? (window as WindowWithFs) : undefined;
  if (!win?.showOpenFilePicker) {
    return { supported: false };
  }

  try {
    const [handle] = await win.showOpenFilePicker({
      multiple: false,
      startIn: 'documents',
      types: [
        {
          description: 'JSON Secret File',
          accept: { 'application/json': ['.json'] },
        },
      ],
    });
    if (!handle) return { supported: true, cancelled: true };
    await saveHandleToIdb(handle);
    const file = await handle.getFile();
    return { supported: true, file, handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { supported: true, cancelled: true };
    }
    // In cross-origin iframe, showOpenFilePicker throws SecurityError -> fall back to <input type="file">
    return { supported: false };
  }
}
