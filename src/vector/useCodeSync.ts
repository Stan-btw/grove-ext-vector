/**
 * Vector Studio — Dev Mode code <-> canvas synchronisation.
 *
 * Generates SVG markup for the current scope (selection, or whole document),
 * tracks user edits, and applies edited markup back onto the document while
 * preserving shape ids and lock state where possible.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { documentToSvg, parseSvgCode, shapesToFragment } from './svg';
import type { VectorDocument, VectorShape } from './types';

export interface CodeSync {
  value: string;
  dirty: boolean;
  errors: string[];
  scopeLabel: string;
  onChange: (value: string) => void;
  apply: () => void;
  reset: () => void;
}

export function useCodeSync(args: {
  doc: VectorDocument;
  selectedShapes: VectorShape[];
  selectedIds: string[];
  docRef: React.MutableRefObject<VectorDocument>;
  selectedRef: React.MutableRefObject<string[]>;
  setDoc: React.Dispatch<React.SetStateAction<VectorDocument>>;
  setSelectedIds: (ids: string[]) => void;
  pushHistory: (before: VectorDocument) => void;
}): CodeSync {
  const { doc, selectedShapes, selectedIds, docRef, selectedRef, setDoc, setSelectedIds, pushHistory } =
    args;

  const [value, setValue] = useState('');
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const scopeKeyRef = useRef('');

  const generated = useMemo(
    () => (selectedShapes.length > 0 ? shapesToFragment(selectedShapes, false, doc.shapes) : documentToSvg(doc)),
    [doc, selectedShapes]
  );

  // Regenerate when the document changes (unless the user has unapplied edits)
  // and whenever the selection scope changes (edits for another scope are stale).
  useEffect(() => {
    const scopeKey = selectedIds.join(',');
    const scopeChanged = scopeKey !== scopeKeyRef.current;
    scopeKeyRef.current = scopeKey;
    if (scopeChanged || !dirty) {
      setValue(generated);
      setDirty(false);
      setErrors([]);
    }
  }, [generated, selectedIds, dirty]);

  const apply = useCallback(() => {
    const result = parseSvgCode(value);
    if (result.errors.length > 0 && result.shapes.length === 0 && value.trim()) {
      setErrors(result.errors);
      return;
    }
    setErrors(result.errors);
    pushHistory(docRef.current);

    const ids = selectedRef.current;
    if (ids.length > 0) {
      // Replace the selected shapes in place, preserving ids & lock state.
      const current = docRef.current;
      const selectedInOrder = current.shapes.filter((s) => ids.includes(s.id));
      const replacements = result.shapes.map((shape, i) => {
        const previous = selectedInOrder[i];
        return previous ? { ...shape, id: previous.id, locked: previous.locked } : shape;
      });
      const nextShapes: VectorShape[] = [];
      let inserted = false;
      for (const shape of current.shapes) {
        if (ids.includes(shape.id)) {
          if (!inserted) {
            nextShapes.push(...replacements);
            inserted = true;
          }
        } else {
          nextShapes.push(shape);
        }
      }
      if (!inserted) nextShapes.push(...replacements);
      setDoc({ ...current, shapes: nextShapes });
      setSelectedIds(replacements.map((s) => s.id));
    } else {
      setDoc((d) => ({
        width: result.width ?? d.width,
        height: result.height ?? d.height,
        background: result.background ?? d.background,
        shapes: result.shapes,
      }));
    }
    setDirty(false);
  }, [value, pushHistory, docRef, selectedRef, setDoc, setSelectedIds]);

  const reset = useCallback(() => {
    setValue(generated);
    setDirty(false);
    setErrors([]);
  }, [generated]);

  const onChange = useCallback(
    (next: string) => {
      setValue(next);
      setDirty(next !== generated);
    },
    [generated]
  );

  return {
    value,
    dirty,
    errors,
    scopeLabel:
      selectedShapes.length > 0 ? `sélection (${selectedShapes.length})` : 'document',
    onChange,
    apply,
    reset,
  };
}
