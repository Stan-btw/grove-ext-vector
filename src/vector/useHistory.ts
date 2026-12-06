/** Vector Studio — undo/redo history over document snapshots. */

import { useCallback, useRef, useState } from 'react';
import type { VectorDocument } from './types';

const MAX_ENTRIES = 60;

export interface History {
  canUndo: boolean;
  canRedo: boolean;
  /** Record `before` as an undo point. Clears the redo stack. */
  push: (before: VectorDocument) => void;
  /** Like `push`, but rapid calls with the same key collapse into one entry
   *  (color scrubbing, arrow-key nudges, typing in the inspector). */
  pushBurst: (before: VectorDocument, key: string) => void;
  undo: () => void;
  redo: () => void;
  /** Drop both stacks (e.g. when switching pages). */
  clear: () => void;
}

export function useHistory(
  docRef: React.MutableRefObject<VectorDocument>,
  setDoc: (doc: VectorDocument) => void
): History {
  const [undoStack, setUndoStack] = useState<VectorDocument[]>([]);
  const [redoStack, setRedoStack] = useState<VectorDocument[]>([]);
  const burstRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  const push = useCallback((before: VectorDocument) => {
    setUndoStack((stack) => [...stack.slice(-(MAX_ENTRIES - 1)), before]);
    setRedoStack([]);
  }, []);

  const pushBurst = useCallback(
    (before: VectorDocument, key: string) => {
      const now = Date.now();
      const sameBurst = burstRef.current.key === key && now - burstRef.current.at < 800;
      if (!sameBurst) push(before);
      burstRef.current = { key, at: now };
    },
    [push]
  );

  const undo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setRedoStack((redo) => [...redo, docRef.current]);
      setDoc(previous);
      return stack.slice(0, -1);
    });
  }, [docRef, setDoc]);

  const redo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setUndoStack((undoStackPrev) => [...undoStackPrev, docRef.current]);
      setDoc(next);
      return stack.slice(0, -1);
    });
  }, [docRef, setDoc]);

  const clear = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    push,
    pushBurst,
    undo,
    redo,
    clear,
  };
}
