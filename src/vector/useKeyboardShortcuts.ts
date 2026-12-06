/** Vector Studio — global keyboard shortcuts (tools, edit ops, view, nudging). */

import { useEffect } from 'react';
import type { VectorTool } from './types';

export interface ShortcutHandlers {
  setTool: (tool: VectorTool) => void;
  setSpaceDown: (down: boolean) => void;
  undo: () => void;
  redo: () => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  selectAll: () => void;
  deselect: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  pasteClipboard: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  createComponent: () => void;
  detachInstance: () => void;
  addAutoLayout: () => void;
  finishPen: () => void;
  flipSelection: (axis: 'h' | 'v') => void;
  lockSelection: () => void;
  hideSelection: () => void;
  nudgeSelection: (dx: number, dy: number) => void;
  reorderSelection: (direction: 1 | -1, extreme?: boolean) => void;
  zoomBy: (factor: number) => void;
  fitView: () => void;
  zoomTo100: () => void;
  zoomToSelection: () => void;
}

const TOOL_KEYS: Record<string, VectorTool> = {
  v: 'select',
  f: 'frame',
  r: 'rect',
  o: 'ellipse',
  g: 'polygon',
  s: 'star',
  l: 'line',
  p: 'pen',
  t: 'text',
  h: 'pan',
};

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isEditableTarget(e.target)) {
        handlers.setSpaceDown(true);
        e.preventDefault();
        return;
      }
      if (isEditableTarget(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;

      if (mod) {
        switch (e.key.toLowerCase()) {
          case 'z':
            e.preventDefault();
            if (e.shiftKey) handlers.redo();
            else handlers.undo();
            return;
          case 'd':
            e.preventDefault();
            handlers.duplicateSelection();
            return;
          case 'a':
            e.preventDefault();
            handlers.selectAll();
            return;
          case 'c':
            e.preventDefault();
            handlers.copySelection();
            return;
          case 'x':
            e.preventDefault();
            handlers.cutSelection();
            return;
          case 'v':
            e.preventDefault();
            handlers.pasteClipboard();
            return;
          case 'g':
            // Figma: ⌘G groupe, ⇧⌘G dégroupe.
            e.preventDefault();
            if (e.shiftKey) handlers.ungroupSelection();
            else handlers.groupSelection();
            return;
          case 'l':
            // Figma: ⇧⌘L verrouille la sélection.
            if (e.shiftKey) {
              e.preventDefault();
              handlers.lockSelection();
            }
            return;
          case 'h':
            // Figma: ⇧⌘H masque la sélection (⌘H reste au système).
            if (e.shiftKey) {
              e.preventDefault();
              handlers.hideSelection();
            }
            return;
          case 'k':
            // Figma: ⌥⌘K crée un composant depuis la sélection.
            if (e.altKey) {
              e.preventDefault();
              handlers.createComponent();
            }
            return;
          case 'b':
            // Figma: ⌥⌘B détache l'instance sélectionnée.
            if (e.altKey) {
              e.preventDefault();
              handlers.detachInstance();
            }
            return;
        }
        switch (e.key) {
          case '=':
          case '+':
            e.preventDefault();
            handlers.zoomBy(1.25);
            return;
          case '-':
            e.preventDefault();
            handlers.zoomBy(0.8);
            return;
          case '0':
            e.preventDefault();
            handlers.fitView();
            return;
          case ']':
          case '[':
            e.preventDefault();
            handlers.reorderSelection(e.key === ']' ? 1 : -1, e.altKey);
            return;
        }
        return;
      }

      // Figma shift shortcuts: flips, tools, auto layout, zoom presets
      // (e.code is layout-proof).
      if (e.shiftKey) {
        switch (e.code) {
          case 'KeyH':
            e.preventDefault();
            handlers.flipSelection('h');
            return;
          case 'KeyV':
            e.preventDefault();
            handlers.flipSelection('v');
            return;
          case 'KeyA':
            e.preventDefault();
            handlers.addAutoLayout();
            return;
          case 'KeyP':
            e.preventDefault();
            handlers.setTool('pencil');
            return;
          case 'KeyL':
            e.preventDefault();
            handlers.setTool('arrow');
            return;
          case 'Digit0':
            e.preventDefault();
            handlers.zoomTo100();
            return;
          case 'Digit1':
            e.preventDefault();
            handlers.fitView();
            return;
          case 'Digit2':
            e.preventDefault();
            handlers.zoomToSelection();
            return;
        }
      }

      // Figma: ] / [ sans modificateur = premier plan / arrière-plan.
      if (e.key === ']' || e.key === '[') {
        e.preventDefault();
        handlers.reorderSelection(e.key === ']' ? 1 : -1, true);
        return;
      }

      const tool = TOOL_KEYS[e.key.toLowerCase()];
      if (tool && e.key.length === 1) {
        handlers.setTool(tool);
        return;
      }

      switch (e.key) {
        case 'Escape':
          handlers.deselect();
          handlers.setTool('select');
          break;
        case 'Enter':
          // Finishes the in-progress pen path (no-op otherwise).
          handlers.finishPen();
          break;
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          handlers.deleteSelection();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          handlers.nudgeSelection(e.shiftKey ? -10 : -1, 0);
          break;
        case 'ArrowRight':
          e.preventDefault();
          handlers.nudgeSelection(e.shiftKey ? 10 : 1, 0);
          break;
        case 'ArrowUp':
          e.preventDefault();
          handlers.nudgeSelection(0, e.shiftKey ? -10 : -1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          handlers.nudgeSelection(0, e.shiftKey ? 10 : 1);
          break;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') handlers.setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    handlers.setTool,
    handlers.setSpaceDown,
    handlers.undo,
    handlers.redo,
    handlers.duplicateSelection,
    handlers.deleteSelection,
    handlers.selectAll,
    handlers.deselect,
    handlers.copySelection,
    handlers.cutSelection,
    handlers.pasteClipboard,
    handlers.groupSelection,
    handlers.ungroupSelection,
    handlers.createComponent,
    handlers.detachInstance,
    handlers.addAutoLayout,
    handlers.finishPen,
    handlers.flipSelection,
    handlers.lockSelection,
    handlers.hideSelection,
    handlers.nudgeSelection,
    handlers.reorderSelection,
    handlers.zoomBy,
    handlers.fitView,
    handlers.zoomTo100,
    handlers.zoomToSelection,
  ]);
}
