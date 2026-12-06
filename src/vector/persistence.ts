/**
 * Vector Studio — multi-file persistence (localStorage autosave).
 *
 * The store holds every design file (Figma-style drafts). Each file has one
 * or more pages, each page owning its own document. The legacy v1 key (one
 * bare document) is migrated into the first file on load.
 */

import { createDocument, type VectorDocument } from './types';
import { formatDate, formatRelativeTime } from '../ui/i18nFormat';

export const LEGACY_STORAGE_KEY = 'grove.vector.document.v1';
export const STORAGE_KEY = 'grove.vector.studio.v2';

export interface VectorPage {
  id: string;
  name: string;
  doc: VectorDocument;
}

export interface VectorFile {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  pages: VectorPage[];
  activePageId: string;
}

export interface VectorStore {
  files: VectorFile[];
}

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createPage(name = 'Page 1', doc?: VectorDocument): VectorPage {
  return { id: makeId('page'), name, doc: doc ?? createDocument() };
}

export function createFile(name: string, doc?: VectorDocument): VectorFile {
  const page = createPage('Page 1', doc);
  const now = Date.now();
  return { id: makeId('file'), name, createdAt: now, updatedAt: now, pages: [page], activePageId: page.id };
}

export function loadStore(): VectorStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as VectorStore;
      if (parsed && Array.isArray(parsed.files) && parsed.files.every((f) => Array.isArray(f.pages))) {
        return parsed;
      }
    }
  } catch {
    // fall through
  }
  // Migrate the v1 single-document key, or seed a starter file.
  try {
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as VectorDocument;
      if (parsed && Array.isArray(parsed.shapes)) {
        return { files: [createFile('Mon premier design', parsed)] };
      }
    }
  } catch {
    // fall through
  }
  // First launch: a single empty draft (Figma-style blank canvas).
  return { files: [createFile('Nouveau design')] };
}

export function saveStore(store: VectorStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // storage full — non-fatal
  }
  void saveStoreToDisk(store);
}

// ─── Disk mirror (Tauri only — survives webview storage resets) ───────────────

let diskPathPromise: Promise<string | null> | null = null;

function diskPath(): Promise<string | null> {
  diskPathPromise ??= (async () => {
    try {
      if (!window.grove?.getHome || !window.grove.anansi?.writeFile) return null;
      const home = await window.grove.getHome();
      return home ? `${home}/.grove/vector-studio.json` : null;
    } catch {
      return null;
    }
  })();
  return diskPathPromise;
}

export function latestStoreEdit(store: VectorStore): number {
  return store.files.reduce((max, f) => Math.max(max, f.updatedAt), 0);
}

async function saveStoreToDisk(store: VectorStore) {
  const path = await diskPath();
  if (!path) return;
  await window.grove.anansi.writeFile(path, JSON.stringify(store)).catch(() => {});
}

/**
 * Read the disk copy; returns it only when strictly newer than `current`
 * (e.g. the webview's localStorage was cleared or is stale).
 */
export async function loadStoreFromDisk(current: VectorStore): Promise<VectorStore | null> {
  const path = await diskPath();
  if (!path) return null;
  try {
    const result = await window.grove.anansi.readFile(path);
    if (!result.ok || !result.content) return null;
    const parsed = JSON.parse(result.content) as VectorStore;
    if (!parsed || !Array.isArray(parsed.files) || parsed.files.length === 0) return null;
    if (!parsed.files.every((f) => Array.isArray(f.pages))) return null;
    return latestStoreEdit(parsed) > latestStoreEdit(current) ? parsed : null;
  } catch {
    return null;
  }
}

/** Relative "modified" label ("just now", "5 minutes ago"…). */
export function relativeTime(timestamp: number): string {
  const seconds = Math.max(0, (Date.now() - timestamp) / 1000);
  if (seconds < 45) return formatRelativeTime(0, 'second');
  if (seconds < 3600) return formatRelativeTime(-Math.round(seconds / 60), 'minute');
  if (seconds < 86400) return formatRelativeTime(-Math.round(seconds / 3600), 'hour');
  if (seconds < 86400 * 30) return formatRelativeTime(-Math.round(seconds / 86400), 'day');
  return formatDate(timestamp);
}
