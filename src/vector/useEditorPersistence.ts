import { useCallback, useEffect } from 'react';
import { createPage, type VectorFile } from './persistence';
import { applyAutoLayoutDeep } from './autoLayout';
import { createDocument, makeShapeId, type VectorDocument, type VectorShape } from './types';
import type { EditorStateReturned } from './useEditorState';

interface UseEditorPersistenceProps {
  state: EditorStateReturned;
  updateFile: (updater: (f: VectorFile) => VectorFile) => void;
}

export function useEditorPersistence({ state, updateFile }: UseEditorPersistenceProps) {
  const {
    doc,
    setDoc,
    setSelectedIds,
    docRef,
    activePageIdRef,
    setActivePageId,
    setSaved,
    lastSavedDocRef,
    history,
    file,
  } = state;

  /** Write the live document into its page in the file store. */
  const flushDoc = useCallback(
    (current: VectorDocument) => {
      if (lastSavedDocRef.current === current) return;
      lastSavedDocRef.current = current;
      updateFile((f) => ({
        ...f,
        updatedAt: Date.now(),
        pages: f.pages.map((p) => (p.id === activePageIdRef.current ? { ...p, doc: current } : p)),
      }));
    },
    [updateFile, activePageIdRef, lastSavedDocRef]
  );

  // Auto layout: re-run the (idempotent) layout pass after every change.
  useEffect(() => {
    if (applyAutoLayoutDeep(doc.shapes) !== doc.shapes) {
      setDoc((d) => ({ ...d, shapes: applyAutoLayoutDeep(d.shapes) }));
    }
  }, [doc.shapes, setDoc]);

  // Autosave (debounced) with a saved indicator.
  useEffect(() => {
    if (lastSavedDocRef.current === doc) return;
    setSaved(false);
    const handle = setTimeout(() => {
      flushDoc(doc);
      setSaved(true);
    }, 400);
    return () => clearTimeout(handle);
  }, [doc, flushDoc, lastSavedDocRef, setSaved]);

  const switchPage = useCallback(
    (id: string) => {
      if (id === activePageIdRef.current) return;
      flushDoc(docRef.current);
      const target = file.pages.find((p) => p.id === id);
      if (!target) return;
      updateFile((f) => ({ ...f, activePageId: id }));
      setActivePageId(id);
      lastSavedDocRef.current = target.doc;
      setDoc(target.doc);
      setSelectedIds([]);
      history.clear();
      setSaved(true);
    },
    [file.pages, flushDoc, updateFile, history, activePageIdRef, setActivePageId, lastSavedDocRef, setDoc, setSelectedIds]
  );

  const addPage = useCallback(() => {
    flushDoc(docRef.current);
    const page = createPage(`Page ${file.pages.length + 1}`, createDocument());
    updateFile((f) => ({ ...f, pages: [...f.pages, page], activePageId: page.id }));
    setActivePageId(page.id);
    lastSavedDocRef.current = page.doc;
    setDoc(page.doc);
    setSelectedIds([]);
    history.clear();
  }, [file.pages.length, flushDoc, updateFile, history, docRef, setActivePageId, lastSavedDocRef, setDoc, setSelectedIds]);

  const deletePage = useCallback(
    (id: string) => {
      const remaining = file.pages.filter((p) => p.id !== id);
      if (remaining.length === 0) return;
      updateFile((f) => ({
        ...f,
        pages: f.pages.filter((p) => p.id !== id),
        activePageId: id === activePageIdRef.current ? remaining[0].id : f.activePageId,
      }));
      if (id === activePageIdRef.current) {
        setActivePageId(remaining[0].id);
        lastSavedDocRef.current = remaining[0].doc;
        setDoc(remaining[0].doc);
        setSelectedIds([]);
        history.clear();
      }
    },
    [file.pages, updateFile, history, activePageIdRef, setActivePageId, lastSavedDocRef, setDoc, setSelectedIds]
  );

  const duplicatePage = useCallback(
    (id: string) => {
      flushDoc(docRef.current);
      const source = file.pages.find((p) => p.id === id);
      if (!source) return;
      const clone = JSON.parse(JSON.stringify(source.doc)) as VectorDocument;

      const cloneShapesWithNewIds = (shapes: VectorShape[]): VectorShape[] => {
        return shapes.map((s) => {
          const fresh = { ...s, id: makeShapeId() };
          if (fresh.type === 'group' || fresh.type === 'frame') {
            fresh.children = cloneShapesWithNewIds(fresh.children);
          }
          return fresh;
        });
      };
      clone.shapes = cloneShapesWithNewIds(clone.shapes);

      const page = createPage(`${source.name} copie`, clone);
      updateFile((f) => ({ ...f, pages: [...f.pages, page], activePageId: page.id }));
      setActivePageId(page.id);
      lastSavedDocRef.current = page.doc;
      setDoc(page.doc);
      setSelectedIds([]);
      history.clear();
    },
    [file.pages, flushDoc, updateFile, history, docRef, setActivePageId, lastSavedDocRef, setDoc, setSelectedIds]
  );

  return {
    flushDoc,
    switchPage,
    addPage,
    deletePage,
    duplicatePage,
  };
}

export type EditorPersistenceReturned = ReturnType<typeof useEditorPersistence>;
