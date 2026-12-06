/**
 * Vector Studio — a Figma & OpenPencil-inspired vector editor for Grove.
 *
 * Two views: a drafts home (recent files, auto-saved, .pen import/export) and the editor —
 * design canvas with pan/zoom, draw tools, pages, layers, inspector, context menu,
 * dev mode (React/Tailwind, CSS, SVG, .pen), and AI assistant.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { FilesHome } from './FilesHome';
import { VectorEditor } from './VectorEditor';
import {
  createFile,
  latestStoreEdit,
  loadStore,
  loadStoreFromDisk,
  saveStore,
  type VectorFile,
  type VectorStore,
} from './persistence';

export interface VectorAppProps {
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}

export function VectorApp({ sidebarOpen: controlledSidebarOpen, onToggleSidebar }: VectorAppProps = {}) {
  const [store, setStore] = useState<VectorStore>(loadStore);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [localSidebarOpen, setLocalSidebarOpen] = useState(true);

  const sidebarOpen = controlledSidebarOpen ?? localSidebarOpen;
  const toggleSidebar = useCallback(() => {
    if (onToggleSidebar) onToggleSidebar();
    else setLocalSidebarOpen((v) => !v);
  }, [onToggleSidebar]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

  // Persist the whole store on every change.
  useEffect(() => {
    saveStore(store);
  }, [store]);

  // Adopt the Tauri disk copy when it is newer than localStorage.
  useEffect(() => {
    let cancelled = false;
    loadStoreFromDisk(store).then((disk) => {
      if (!disk || cancelled) return;
      setStore((s) => (latestStoreEdit(disk) > latestStoreEdit(s) ? disk : s));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateFile = useCallback((id: string, updater: (f: VectorFile) => VectorFile) => {
    setStore((s) => ({ ...s, files: s.files.map((f) => (f.id === id ? updater(f) : f)) }));
  }, []);

  const handleCreate = useCallback(() => {
    const file = createFile(`Design ${store.files.length + 1}`);
    setStore((s) => ({ ...s, files: [...s.files, file] }));
    setActiveFileId(file.id);
  }, [store.files.length]);

  const handleImportFile = useCallback((file: VectorFile) => {
    setStore((s) => ({ ...s, files: [file, ...s.files] }));
    setActiveFileId(file.id);
  }, []);

  const handleDuplicate = useCallback((id: string) => {
    setStore((s) => {
      const source = s.files.find((f) => f.id === id);
      if (!source) return s;
      const clone = JSON.parse(JSON.stringify(source)) as VectorFile;
      const fresh = createFile(`${source.name} copie`);
      clone.id = fresh.id;
      clone.name = fresh.name;
      clone.createdAt = fresh.createdAt;
      clone.updatedAt = fresh.updatedAt;
      return { ...s, files: [...s.files, clone] };
    });
  }, []);

  const handleDelete = useCallback((id: string) => {
    setStore((s) => ({ ...s, files: s.files.filter((f) => f.id !== id) }));
  }, []);

  const activeFile = store.files.find((f) => f.id === activeFileId) ?? null;

  if (!activeFile) {
    return (
      <FilesHome
        files={store.files}
        onOpen={setActiveFileId}
        onCreate={handleCreate}
        onRename={(id, name) => updateFile(id, (f) => ({ ...f, name }))}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onImportFile={handleImportFile}
      />
    );
  }

  return (
    <VectorEditor
      key={activeFile.id}
      file={activeFile}
      onBack={() => setActiveFileId(null)}
      updateFile={(updater) => updateFile(activeFile.id, updater)}
      sidebarOpen={sidebarOpen}
      onToggleSidebar={toggleSidebar}
    />
  );
}
