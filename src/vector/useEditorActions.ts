import React, { useCallback } from 'react';
import type { EditorStateReturned } from './useEditorState';
import type { EditorPersistenceReturned } from './useEditorPersistence';
import {
  translateShape,
  fitShapeToBBox,
  flipShape,
  hitPath,
  penNodesToPathData,
  shapeBBox,
  unionBBox,
} from './geometry';
import {
  cloneShape,
  collectShapesDeep,
  removeShapesDeep,
  updateShapesDeep,
  shapeDefaults,
  makeShapeId,
  type VectorShape,
  type BBox,
  type Point,
  type FrameShape,
  type AutoLayout,
  type InstanceShape,
  type ShapeOverride,
  type TextShape,
  type PathShape,
  type VectorDocument,
} from './types';
import { defaultAutoLayout, guessDirection } from './autoLayout';
import { applyBooleanOp, isBooleanEligible, type BooleanOp } from './booleanOps';
import { findComponentMaster, detachInstance, type ComponentMaster } from './components';
import { documentToSvg, shapesToFragment } from './svg';
import { MAX_ZOOM, MIN_ZOOM } from './interactions';
import { exportDocToPen, exportFileToPen, parsePenFile } from './penFormat';
import {
  executeCreateShape,
  executeUpdateShape,
  executeDeleteShapes,
  executeApplyLayout,
  executeGenerateComponent,
  type CreateShapeParams,
  type UpdateShapeParams,
  type ApplyLayoutParams,
  type ComponentTemplateParams,
  type AiToolResult,
} from './aiTools';
import {
  analyzeClusters,
  analyzeColors,
  analyzeSpacing,
  analyzeTypography,
} from './designAnalysis';
import { analyzeOverlaps } from './designOverlaps';
import {
  analyzeDocumentToMarkdown,
  extractDesignTokens,
  extractedToDesignTokens,
  tokensToCss,
  tokensToJson,
  tokensToTailwind,
} from './designTokenExport';
import {
  applyLintFixes,
  auditDocument,
  auditToMarkdown,
  lintDocument,
  safeFixes,
  suggestionFixes,
  type LintFixRequest,
} from './designLint';
import {
  toolArrangeNodes,
  toolBooleanOperation,
  toolCloneNodes,
  toolConvertToComponents,
  toolCreateInstance,
  toolDeleteNodes,
  toolDetachInstance,
  toolExportSvg,
  toolFindNodes,
  toolGetBounds,
  toolGetNode,
  toolGetPageTree,
  toolGetSelection,
  toolGroupNodes,
  toolListComponents,
  toolQueryNodes,
  toolReparentNode,
  toolSetEffects,
  toolSetFill,
  toolSetLayout,
  toolSetRadius,
  toolSetStroke,
  toolSetText,
  toolSetTextProperties,
  toolToJsx,
  toolUngroupNodes,
  toolUpdateNode,
} from './aiToolKit';

interface UseEditorActionsProps {
  state: EditorStateReturned;
  persistence: EditorPersistenceReturned;
  onBack: () => void;
}

export function useEditorActions({ state, persistence, onBack }: UseEditorActionsProps) {
  const {
    doc,
    setDoc,
    selectedIds,
    setSelectedIds,
    tool,
    setTool,
    setZoom,
    setPan,
    setDevMode,
    setAuditOpen,
    setSpaceDown,
    setCopied,
    setMenu,
    clipboardRef,
    stageRef,
    docRef,
    viewRef,
    selectedRef,
    selectedShapes,
    selectionBBox,
    history,
    activePageId,
    setEditingTextId,
    editingTextIdRef,
    editingPathId,
    setEditingPathId,
    selectedNodeIndex,
    setSelectedNodeIndex,
    setChatOpen,
  } = state;

  const { flushDoc } = persistence;

  // Nearest frame ancestor helper
  const findParentFrame = useCallback((shapes: VectorShape[], id: string): FrameShape | null => {
    for (const shape of shapes) {
      if (shape.type === 'group' || shape.type === 'frame') {
        const children = shape.children;
        if (children.some((c) => c.id === id) && shape.type === 'frame') return shape;
        const nested = findParentFrame(children, id);
        if (nested) return nested;
      }
    }
    return null;
  }, []);

  const commitShapes = useCallback(
    (updater: (shape: VectorShape) => VectorShape, burstKey?: string) => {
      const ids = new Set(selectedRef.current);
      if (burstKey) history.pushBurst(docRef.current, burstKey);
      else history.push(docRef.current);
      setDoc((d) => ({
        ...d,
        shapes: updateShapesDeep(d.shapes, ids, updater),
      }));
    },
    [history, docRef, setDoc, selectedRef]
  );

  const commitDoc = useCallback(
    (patch: Partial<VectorDocument>) => {
      history.push(docRef.current);
      setDoc((d) => ({ ...d, ...patch }));
    },
    [history, docRef, setDoc]
  );

  const updateShapeById = useCallback(
    (id: string, updater: (shape: VectorShape) => VectorShape) => {
      history.push(docRef.current);
      setDoc((d) => ({ ...d, shapes: updateShapesDeep(d.shapes, new Set([id]), updater) }));
    },
    [history, docRef, setDoc]
  );

  const toCanvas = useCallback(
    (clientX: number, clientY: number): Point => {
      const stage = stageRef.current;
      const { zoom: z, pan: p } = viewRef.current;
      if (!stage) return { x: 0, y: 0 };
      const rect = stage.getBoundingClientRect();
      return { x: (clientX - rect.left - p.x) / z, y: (clientY - rect.top - p.y) / z };
    },
    [stageRef, viewRef]
  );

  const fitBBox = useCallback(
    (box: BBox) => {
      const stage = stageRef.current;
      if (!stage || box.width <= 0 || box.height <= 0) return;
      const rect = stage.getBoundingClientRect();
      const margin = 56;
      const z = Math.min(
        MAX_ZOOM,
        Math.max(
          MIN_ZOOM,
          Math.min((rect.width - margin * 2) / box.width, (rect.height - margin * 2) / box.height)
        )
      );
      setZoom(z);
      setPan({
        x: (rect.width - box.width * z) / 2 - box.x * z,
        y: (rect.height - box.height * z) / 2 - box.y * z,
      });
    },
    [stageRef, setZoom, setPan]
  );

  const fitView = useCallback(() => {
    const stage = stageRef.current;
    const box = docRef.current.shapes.length ? unionBBox(docRef.current.shapes.map(shapeBBox)) : null;
    if (box) {
      fitBBox({ x: box.x - 24, y: box.y - 24, width: box.width + 48, height: box.height + 48 });
    } else if (stage) {
      const rect = stage.getBoundingClientRect();
      setZoom(1);
      setPan({ x: rect.width / 2 - 120, y: rect.height / 2 - 120 });
    }
  }, [fitBBox, stageRef, docRef, setZoom, setPan]);

  const zoomToSelection = useCallback(() => {
    const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
    if (shapes.length === 0) fitView();
    else fitBBox(unionBBox(shapes.map(shapeBBox)));
  }, [fitBBox, fitView, docRef, selectedRef]);

  const zoomBy = useCallback(
    (factor: number, center?: Point) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const focus = center ?? { x: rect.width / 2, y: rect.height / 2 };
      const { zoom: z, pan: p } = viewRef.current;
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * factor));
      const scale = next / z;
      setZoom(next);
      setPan({ x: focus.x - (focus.x - p.x) * scale, y: focus.y - (focus.y - p.y) * scale });
    },
    [stageRef, viewRef, setZoom, setPan]
  );

  const zoomTo100 = useCallback(() => {
    zoomBy(1 / viewRef.current.zoom);
  }, [zoomBy, viewRef]);

  const selectOne = useCallback(
    (id: string, additive: boolean) => {
      setSelectedIds((ids) => {
        if (!additive) return [id];
        return ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
      });
    },
    [setSelectedIds]
  );

  const deleteSelection = useCallback(() => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    history.push(docRef.current);
    setDoc((d) => ({
      ...d,
      shapes: removeShapesDeep(d.shapes, new Set(ids)),
    }));
    setSelectedIds([]);
  }, [history, docRef, setDoc, setSelectedIds, selectedRef]);

  const duplicateSelection = useCallback(() => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    history.push(docRef.current);
    const clones = collectShapesDeep(docRef.current.shapes, new Set(ids)).map((s) => ({
      ...cloneShape(translateShape(s, 16, 16)),
      name: `${s.name} copie`,
    }));
    setDoc((d) => ({ ...d, shapes: [...d.shapes, ...clones] }));
    setSelectedIds(clones.map((s) => s.id));
  }, [history, docRef, setDoc, setSelectedIds, selectedRef]);

  const nudgeSelection = useCallback(
    (dx: number, dy: number) => {
      if (selectedRef.current.length === 0) return;
      commitShapes((s) => translateShape(s, dx, dy), 'nudge');
    },
    [commitShapes, selectedRef]
  );

  const reorderSelection = useCallback(
    (direction: 1 | -1, extreme = false) => {
      const ids = new Set(selectedRef.current);
      if (ids.size === 0) return;
      const shapes = [...docRef.current.shapes];
      if (extreme) {
        const selected = shapes.filter((s) => ids.has(s.id));
        const rest = shapes.filter((s) => !ids.has(s.id));
        shapes.length = 0;
        shapes.push(...(direction === 1 ? [...rest, ...selected] : [...selected, ...rest]));
      } else if (direction === 1) {
        for (let i = shapes.length - 2; i >= 0; i -= 1) {
          if (ids.has(shapes[i].id) && !ids.has(shapes[i + 1].id)) {
            [shapes[i], shapes[i + 1]] = [shapes[i + 1], shapes[i]];
          }
        }
      } else {
        for (let i = 1; i < shapes.length; i += 1) {
          if (ids.has(shapes[i].id) && !ids.has(shapes[i - 1].id)) {
            [shapes[i], shapes[i - 1]] = [shapes[i - 1], shapes[i]];
          }
        }
      }
      history.push(docRef.current);
      setDoc((d) => ({ ...d, shapes }));
    },
    [history, docRef, setDoc, selectedRef]
  );

  const copySelection = useCallback(() => {
    const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
    if (shapes.length === 0) return;
    clipboardRef.current = shapes.map((s) => ({ ...s }));
    const markup = shapesToFragment(shapes, false, docRef.current.shapes);
    const write = window.grove?.writeClipboard
      ? window.grove.writeClipboard(markup)
      : navigator.clipboard.writeText(markup);
    Promise.resolve(write).catch(() => {});
  }, [docRef, clipboardRef, selectedRef]);

  const cutSelection = useCallback(() => {
    copySelection();
    deleteSelection();
  }, [copySelection, deleteSelection]);

  const pasteClipboard = useCallback(
    (at?: Point) => {
      const source = clipboardRef.current;
      if (source.length === 0) return;
      history.push(docRef.current);
      let dx = 16;
      let dy = 16;
      if (at) {
        const box = unionBBox(source.map(shapeBBox));
        dx = at.x - (box.x + box.width / 2);
        dy = at.y - (box.y + box.height / 2);
      }
      const clones = source.map((s) => cloneShape(translateShape(s, dx, dy)));
      setDoc((d) => ({ ...d, shapes: [...d.shapes, ...clones] }));
      setSelectedIds(clones.map((s) => s.id));
    },
    [history, docRef, clipboardRef, setDoc, setSelectedIds]
  );

  const alignSelection = useCallback(
    (mode: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom') => {
      const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
      if (shapes.length === 0) return;
      let target: BBox;
      if (shapes.length > 1) {
        target = unionBBox(shapes.map(shapeBBox));
      } else {
        const frame = findParentFrame(docRef.current.shapes, shapes[0].id);
        if (!frame) return;
        target = shapeBBox(frame);
      }
      commitShapes((s) => {
        const box = shapeBBox(s);
        let dx = 0;
        let dy = 0;
        if (mode === 'left') dx = target.x - box.x;
        else if (mode === 'center') dx = target.x + (target.width - box.width) / 2 - box.x;
        else if (mode === 'right') dx = target.x + target.width - (box.x + box.width);
        else if (mode === 'top') dy = target.y - box.y;
        else if (mode === 'middle') dy = target.y + (target.height - box.height) / 2 - box.y;
        else dy = target.y + target.height - (box.y + box.height);
        return translateShape(s, dx, dy);
      });
    },
    [commitShapes, findParentFrame, docRef, selectedRef]
  );

  const distributeSelection = useCallback(
    (axis: 'h' | 'v') => {
      const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
      if (shapes.length < 3) return;
      const entries = shapes
        .map((s) => {
          const box = shapeBBox(s);
          return { id: s.id, center: axis === 'h' ? box.x + box.width / 2 : box.y + box.height / 2 };
        })
        .sort((a, b) => a.center - b.center);
      const first = entries[0].center;
      const step = (entries[entries.length - 1].center - first) / (entries.length - 1);
      const offsets = new Map(entries.map((entry, i) => [entry.id, first + step * i - entry.center]));
      commitShapes((s) => {
        const off = offsets.get(s.id) ?? 0;
        return axis === 'h' ? translateShape(s, off, 0) : translateShape(s, 0, off);
      });
    },
    [commitShapes, selectedRef]
  );

  const flipSelection = useCallback(
    (axis: 'h' | 'v') => {
      const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
      if (shapes.length === 0) return;
      const around = unionBBox(shapes.map(shapeBBox));
      commitShapes((s) => flipShape(s, axis, around));
    },
    [commitShapes, selectedRef]
  );

  const addAutoLayout = useCallback(() => {
    const ids = selectedRef.current;
    if (ids.length === 0) return;
    const shapes = docRef.current.shapes;
    const single = ids.length === 1 ? shapes.find((s) => s.id === ids[0]) : undefined;
    if (single?.type === 'frame') {
      history.push(docRef.current);
      const layout: AutoLayout | undefined = single.autoLayout
        ? undefined
        : defaultAutoLayout(guessDirection(single.children));
      setDoc((d) => ({
        ...d,
        shapes: updateShapesDeep(d.shapes, new Set([single.id]), (s) =>
          s.type === 'frame' ? { ...s, autoLayout: layout } : s
        ),
      }));
      return;
    }
    const children = shapes.filter((s) => ids.includes(s.id));
    if (children.length === 0) return;
    history.push(docRef.current);
    const direction = guessDirection(children);
    const sorted = [...children].sort((a, b) => {
      const ba = shapeBBox(a);
      const bb = shapeBBox(b);
      return direction === 'row' ? ba.x - bb.x : ba.y - bb.y;
    });
    const box = unionBBox(children.map(shapeBBox));
    const frame: FrameShape = {
      ...shapeDefaults(),
      id: makeShapeId(),
      type: 'frame',
      name: `Frame ${shapes.filter((s) => s.type === 'frame').length + 1}`,
      fill: 'none',
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rx: 0,
      clip: false,
      children: sorted,
      autoLayout: defaultAutoLayout(direction),
    };
    const topIndex = Math.max(...children.map((c) => shapes.indexOf(c)));
    const insertAt = shapes.slice(0, topIndex + 1).filter((s) => !ids.includes(s.id)).length;
    const rest = shapes.filter((s) => !ids.includes(s.id));
    setDoc((d) => ({
      ...d,
      shapes: [...rest.slice(0, insertAt), frame, ...rest.slice(insertAt)],
    }));
    setSelectedIds([frame.id]);
  }, [history, docRef, setDoc, setSelectedIds, selectedRef]);

  const insertFramePreset = useCallback(
    (label: string, width: number, height: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const center = toCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2);
      history.push(docRef.current);
      const frame: FrameShape = {
        ...shapeDefaults(),
        id: makeShapeId(),
        type: 'frame',
        name: label,
        fill: '#ffffff',
        stroke: 'none',
        x: Math.round(center.x - width / 2),
        y: Math.round(center.y - height / 2),
        width,
        height,
        rx: 0,
        clip: true,
        children: [],
      };
      setDoc((d) => ({ ...d, shapes: [...d.shapes, frame] }));
      setSelectedIds([frame.id]);
      setTool('select');
    },
    [history, toCanvas, stageRef, setDoc, setSelectedIds, setTool]
  );

  const groupSelection = useCallback(() => {
    const ids = selectedRef.current;
    if (ids.length < 2) return;
    const shapes = docRef.current.shapes;
    const children = shapes.filter((s) => ids.includes(s.id));
    if (children.length < 2) return;
    history.push(docRef.current);
    const group: VectorShape = {
      ...shapeDefaults(),
      id: makeShapeId(),
      type: 'group',
      name: `Groupe ${shapes.filter((s) => s.type === 'group').length + 1}`,
      children,
    };
    const topIndex = Math.max(...children.map((c) => shapes.indexOf(c)));
    const insertAt = shapes.slice(0, topIndex + 1).filter((s) => !ids.includes(s.id)).length;
    const rest = shapes.filter((s) => !ids.includes(s.id));
    setDoc((d) => ({
      ...d,
      shapes: [...rest.slice(0, insertAt), group, ...rest.slice(insertAt)],
    }));
    setSelectedIds([group.id]);
  }, [history, docRef, setDoc, setSelectedIds, selectedRef]);

  const ungroupSelection = useCallback(() => {
    const ids = selectedRef.current;
    if (!docRef.current.shapes.some((s) => ids.includes(s.id) && s.type === 'group')) return;
    history.push(docRef.current);
    const next: VectorShape[] = [];
    const selection: string[] = [];
    for (const s of docRef.current.shapes) {
      if (ids.includes(s.id) && s.type === 'group') {
        next.push(...s.children);
        selection.push(...s.children.map((c) => c.id));
      } else {
        next.push(s);
        if (ids.includes(s.id)) selection.push(s.id);
      }
    }
    setDoc((d) => ({ ...d, shapes: next }));
    setSelectedIds(selection);
  }, [history, docRef, setDoc, setSelectedIds, selectedRef]);

  const applyBoolean = useCallback(
    (op: BooleanOp) => {
      const ids = selectedRef.current;
      const shapes = docRef.current.shapes;
      const targets = collectShapesDeep(shapes, new Set(ids));
      const result = applyBooleanOp(targets, op);
      if (!result) return;
      history.push(docRef.current);
      const topIndex = Math.max(...targets.map((s) => shapes.indexOf(s)));
      const rest = shapes.filter((s) => !ids.includes(s.id));
      const insertAt = shapes.slice(0, topIndex + 1).filter((s) => !ids.includes(s.id)).length;
      setDoc((d) => ({ ...d, shapes: [...rest.slice(0, insertAt), result, ...rest.slice(insertAt)] }));
      setSelectedIds([result.id]);
    },
    [history, docRef, setDoc, setSelectedIds, selectedRef]
  );

  const createComponent = useCallback(() => {
    const ids = selectedRef.current;
    if (ids.length !== 1) return;
    const shape = collectShapesDeep(docRef.current.shapes, new Set(ids))[0];
    if (!shape || (shape.type !== 'frame' && shape.type !== 'group') || shape.isComponent) return;
    updateShapeById(shape.id, (s) => ({ ...s, isComponent: true }));
  }, [updateShapeById, docRef, selectedRef]);

  const insertComponentInstance = useCallback(
    (master: ComponentMaster, point?: Point) => {
      const box = shapeBBox(master);
      const stage = stageRef.current;
      const center =
        point ??
        (stage
          ? toCanvas(
              stage.getBoundingClientRect().left + stage.getBoundingClientRect().width / 2,
              stage.getBoundingClientRect().top + stage.getBoundingClientRect().height / 2
            )
          : { x: 0, y: 0 });
      history.push(docRef.current);
      const instance: InstanceShape = {
        ...shapeDefaults(),
        id: makeShapeId(),
        type: 'instance',
        name: master.name,
        componentId: master.id,
        x: Math.round(center.x - box.width / 2),
        y: Math.round(center.y - box.height / 2),
        width: box.width,
        height: box.height,
        overrides: {},
      };
      setDoc((d) => ({ ...d, shapes: [...d.shapes, instance] }));
      setSelectedIds([instance.id]);
      setTool('select');
    },
    [history, toCanvas, stageRef, setDoc, setSelectedIds, setTool]
  );

  const detachInstanceAction = useCallback(() => {
    const ids = new Set(selectedRef.current);
    const hasInstance = collectShapesDeep(docRef.current.shapes, ids).some((s) => s.type === 'instance');
    if (!hasInstance) return;
    history.push(docRef.current);
    setDoc((d) => ({
      ...d,
      shapes: updateShapesDeep(d.shapes, ids, (s) => {
        if (s.type !== 'instance') return s;
        const master = findComponentMaster(d.shapes, s.componentId);
        return master ? detachInstance(s, master) : s;
      }),
    }));
  }, [history, docRef, setDoc, selectedRef]);

  const updateInstanceOverride = useCallback(
    (instanceId: string, path: string, patch: ShapeOverride) => {
      history.pushBurst(docRef.current, `override-${instanceId}-${path}`);
      setDoc((d) => ({
        ...d,
        shapes: updateShapesDeep(d.shapes, new Set([instanceId]), (s) =>
          s.type === 'instance'
            ? { ...s, overrides: { ...s.overrides, [path]: { ...s.overrides[path], ...patch } } }
            : s
        ),
      }));
    },
    [history, docRef, setDoc]
  );

  const lockSelection = useCallback(() => {
    commitShapes((s) => ({ ...s, locked: true }));
    setSelectedIds([]);
  }, [commitShapes, setSelectedIds]);

  const hideSelection = useCallback(() => {
    commitShapes((s) => ({ ...s, visible: false }));
    setSelectedIds([]);
  }, [commitShapes, setSelectedIds]);

  const selectAll = useCallback(() => {
    setSelectedIds(docRef.current.shapes.filter((s) => !s.locked).map((s) => s.id));
  }, [docRef, setSelectedIds]);

  const deselect = useCallback(() => setSelectedIds([]), [setSelectedIds]);

  const exitPathEdit = useCallback(() => {
    setEditingPathId(null);
    setSelectedNodeIndex(null);
  }, [setEditingPathId, setSelectedNodeIndex]);

  const deletePathNode = useCallback(() => {
    if (!editingPathId || selectedNodeIndex === null) return;
    history.push(docRef.current);
    setDoc((d) => ({
      ...d,
      shapes: updateShapesDeep(d.shapes, new Set([editingPathId]), (s) => {
        if (s.type !== 'path' || !s.nodes || s.nodes.length <= 2) return s;
        const nodes = s.nodes.filter((_, i) => i !== selectedNodeIndex);
        return { ...s, nodes, d: penNodesToPathData(nodes, s.closed ?? false) };
      }),
    }));
    setSelectedNodeIndex(null);
  }, [editingPathId, selectedNodeIndex, history, docRef, setDoc, setSelectedNodeIndex]);

  const handleTextEdit = useCallback(
    (text: string) => {
      const id = editingTextIdRef.current;
      if (!id) return;
      history.pushBurst(docRef.current, 'text-edit');
      setDoc((d) => ({
        ...d,
        shapes: updateShapesDeep(d.shapes, new Set([id]), (s) =>
          s.type === 'text' ? { ...s, text } : s
        ),
      }));
    },
    [history, docRef, setDoc, editingTextIdRef]
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const point = toCanvas(e.clientX, e.clientY);
      const path = hitPath(docRef.current.shapes, point.x, point.y, 2);
      if (path.length === 0) return;
      const sel = new Set(selectedRef.current);
      let depth = -1;
      path.forEach((p, i) => {
        if (sel.has(p.id)) depth = i;
      });
      const targetIndex = depth >= 0 ? Math.min(depth + 1, path.length - 1) : Math.min(1, path.length - 1);
      const target = path[targetIndex];
      setSelectedIds([target.id]);
      if (target.type === 'text') setEditingTextId(target.id);
      else if (target.type === 'path' && target.nodes) setEditingPathId(target.id);
    },
    [toCanvas, docRef, selectedRef, setSelectedIds, setEditingTextId, setEditingPathId]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      const point = toCanvas(e.clientX, e.clientY);
      const path = hitPath(docRef.current.shapes, point.x, point.y, 0);
      const topHit = path[path.length - 1] ?? null;
      if (topHit && !selectedRef.current.includes(topHit.id)) setSelectedIds([topHit.id]);
      setMenu({ x: e.clientX, y: e.clientY, point, hasTarget: !!topHit });
    },
    [toCanvas, docRef, selectedRef, setSelectedIds, setMenu]
  );

  const exportSvg = useCallback(() => {
    const svg = documentToSvg(docRef.current);
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'grove-vector.svg';
    anchor.click();
    URL.revokeObjectURL(url);
  }, [docRef]);

  const exportPng = useCallback(
    (scale = 2) => {
      const svg = documentToSvg(docRef.current);
      const width = parseFloat(/width="([-\d.]+)"/.exec(svg)?.[1] ?? '0');
      const height = parseFloat(/height="([-\d.]+)"/.exec(svg)?.[1] ?? '0');
      if (!width || !height) return;
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((png) => {
          if (!png) return;
          const pngUrl = URL.createObjectURL(png);
          const anchor = document.createElement('a');
          anchor.href = pngUrl;
          anchor.download = scale === 1 ? 'grove-vector.png' : `grove-vector@${scale}x.png`;
          anchor.click();
          URL.revokeObjectURL(pngUrl);
        }, 'image/png');
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    },
    [docRef]
  );

  const copySvg = useCallback(() => {
    const ids = selectedRef.current;
    const markup =
      ids.length > 0
        ? shapesToFragment(
            docRef.current.shapes.filter((s) => ids.includes(s.id)),
            false,
            docRef.current.shapes
          )
        : documentToSvg(docRef.current);
    const write = window.grove?.writeClipboard
      ? window.grove.writeClipboard(markup)
      : navigator.clipboard.writeText(markup);
    write.then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  }, [docRef, selectedRef, setCopied]);

  const moveSelectionTo = useCallback(
    (x: number, y: number) => {
      if (!selectionBBox) return;
      const dx = x - selectionBBox.x;
      const dy = y - selectionBBox.y;
      commitShapes((s) => translateShape(s, dx, dy));
    },
    [selectionBBox, commitShapes]
  );

  const resizeSelectionTo = useCallback(
    (width: number, height: number) => {
      if (!selectionBBox) return;
      const target = { ...selectionBBox, width: Math.max(1, width), height: Math.max(1, height) };
      commitShapes((s) => fitShapeToBBox(s, selectionBBox, target));
    },
    [selectionBBox, commitShapes]
  );

  const toggleDevMode = useCallback(() => {
    setDevMode((v) => !v);
    setAuditOpen(false);
  }, [setDevMode, setAuditOpen]);

  const toggleAudit = useCallback(() => {
    setAuditOpen((v) => !v);
    setDevMode(false);
  }, [setAuditOpen, setDevMode]);

  const toggleChat = useCallback(() => {
    setChatOpen((v) => !v);
  }, [setChatOpen]);

  // OpenPencil .pen format export
  const exportPen = useCallback(() => {
    const penStr = exportDocToPen(docRef.current, state.file.name);
    const blob = new Blob([penStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${state.file.name.toLowerCase().replace(/\s+/g, '-') || 'design'}.pen`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [docRef, state.file.name]);

  // Copy .pen format to clipboard
  const copyPen = useCallback(() => {
    const penStr = exportDocToPen(docRef.current, state.file.name);
    const write = window.grove?.writeClipboard
      ? window.grove.writeClipboard(penStr)
      : navigator.clipboard.writeText(penStr);
    write.then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  }, [docRef, state.file.name, setCopied]);

  // Import .pen into current page
  const importPen = useCallback(
    (jsonString: string): boolean => {
      const { file: parsed, error } = parsePenFile(jsonString);
      if (!parsed || error || parsed.pages.length === 0) return false;
      const targetDoc = parsed.pages[0].doc;
      history.push(docRef.current);
      setDoc(targetDoc);
      setSelectedIds([]);
      return true;
    },
    [docRef, history, setDoc, setSelectedIds]
  );

  // Structured AI Tool execution
  const executeAiTool = useCallback(
    (toolName: string, params: any): AiToolResult => {
      let result: AiToolResult;
      switch (toolName) {
        case 'create_shape':
          result = executeCreateShape(docRef.current, params as CreateShapeParams);
          break;
        case 'update_shape':
          result = executeUpdateShape(docRef.current, params as UpdateShapeParams);
          break;
        case 'delete_shapes':
          result = executeDeleteShapes(docRef.current, params.ids || []);
          break;
        case 'apply_layout':
          result = executeApplyLayout(docRef.current, params as ApplyLayoutParams);
          break;
        case 'generate_component':
          result = executeGenerateComponent(docRef.current, params as ComponentTemplateParams);
          break;
        // ── Read tools (OpenPencil parity) ──────────────────────────────────
        case 'get_selection':
          result = toolGetSelection(docRef.current, selectedRef.current);
          break;
        case 'get_node':
          result = toolGetNode(docRef.current, params.id, params.depth);
          break;
        case 'get_page_tree':
          result = toolGetPageTree(docRef.current, params.depth);
          break;
        case 'find_nodes':
          result = toolFindNodes(docRef.current, params);
          break;
        case 'query_nodes':
          result = toolQueryNodes(docRef.current, params);
          break;
        case 'get_bounds':
          result = toolGetBounds(docRef.current, params.ids);
          break;
        case 'list_components':
        case 'get_components':
          result = toolListComponents(docRef.current);
          break;
        case 'get_current_page':
          result = {
            success: true,
            message: JSON.stringify(
              {
                id: state.activePageId,
                name: state.file.pages.find((page) => page.id === state.activePageId)?.name ?? 'Page',
                width: docRef.current.width,
                height: docRef.current.height,
              },
              null,
              2
            ),
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        case 'list_pages':
          result = {
            success: true,
            message: JSON.stringify(
              {
                current: state.activePageId,
                pages: state.file.pages.map((page) => ({ id: page.id, name: page.name })),
              },
              null,
              2
            ),
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        case 'select_nodes':
          setSelectedIds(params.ids ?? []);
          result = {
            success: true,
            message: `${(params.ids ?? []).length} layer(s) selected.`,
            doc: docRef.current,
            affectedIds: params.ids ?? [],
          };
          break;
        // ── Modify tools ─────────────────────────────────────────────────────
        case 'update_node':
          result = toolUpdateNode(docRef.current, params.id, params);
          break;
        case 'set_fill':
          result = toolSetFill(docRef.current, params.id, params.color, params.color_end, params.gradient);
          break;
        case 'set_stroke':
          result = toolSetStroke(docRef.current, params.id, params.color, params.weight);
          break;
        case 'set_text':
          result = toolSetText(docRef.current, params.id, params.text);
          break;
        case 'set_text_properties':
          result = toolSetTextProperties(docRef.current, params.id, params);
          break;
        case 'set_radius':
          result = toolSetRadius(docRef.current, params.id, params.radius);
          break;
        case 'set_layout':
          result = toolSetLayout(docRef.current, params.id, params);
          break;
        case 'set_effects':
          result = toolSetEffects(docRef.current, params.id, params);
          break;
        // ── Structure tools ──────────────────────────────────────────────────
        case 'delete_nodes':
          result = toolDeleteNodes(docRef.current, params.ids ?? []);
          break;
        case 'reparent_node':
          result = toolReparentNode(docRef.current, params.id, params.parent_id);
          break;
        case 'group_nodes':
          result = toolGroupNodes(docRef.current, params.ids ?? []);
          break;
        case 'ungroup_nodes':
          result = toolUngroupNodes(docRef.current, params.ids ?? []);
          break;
        case 'clone_nodes':
          result = toolCloneNodes(docRef.current, params.ids ?? [], params.offset_x, params.offset_y);
          break;
        case 'convert_to_components':
          result = toolConvertToComponents(docRef.current, params.ids ?? []);
          break;
        case 'create_instance':
          result = toolCreateInstance(docRef.current, params.component_id, params.x, params.y);
          break;
        case 'detach_instance':
          result = toolDetachInstance(docRef.current, params.id);
          break;
        case 'arrange_nodes':
          result = toolArrangeNodes(docRef.current, params.ids ?? [], {
            align: params.align,
            distribute: params.distribute,
          });
          break;
        case 'boolean_operation':
          result = toolBooleanOperation(docRef.current, params.ids ?? [], params.operation ?? 'union');
          break;
        case 'export_svg':
          result = toolExportSvg(docRef.current);
          break;
        case 'node_to_jsx':
        case 'get_jsx':
          result = toolToJsx(docRef.current, params.ids, params.component_name);
          break;
        case 'viewport_zoom_to_fit':
          fitView();
          result = {
            success: true,
            message: 'Viewport fitted to content.',
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        case 'audit_design':
        case 'lint_design':
        case 'lint': {
          const report = auditDocument(docRef.current, {
            preset: params?.preset ?? 'recommended',
            rules: params?.rules,
          });
          result = {
            success: true,
            message: auditToMarkdown(report),
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'lint_fix': {
          const report = lintDocument(docRef.current, {
            preset: params?.preset ?? 'recommended',
            rules: params?.rules,
          });
          const requests = [
            ...safeFixes(report.messages),
            ...(params?.suggestions ? suggestionFixes(report.messages) : []),
          ];
          const fixed = applyLintFixes(docRef.current, requests);
          const remaining = lintDocument(fixed.doc, {
            preset: params?.preset ?? 'recommended',
            rules: params?.rules,
          });
          result = {
            success: true,
            message: `${fixed.applied} correction(s) appliquée(s). Restant : ${remaining.errorCount} erreur(s), ${remaining.warningCount} avertissement(s), ${remaining.infoCount} suggestion(s).`,
            doc: fixed.doc,
            affectedIds: [],
          };
          break;
        }
        case 'analyze_design': {
          result = {
            success: true,
            message: analyzeDocumentToMarkdown(docRef.current),
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'analyze_colors': {
          const analysis = analyzeColors(docRef.current, {
            limit: params?.limit,
            showSimilar: params?.show_similar,
            threshold: params?.threshold,
          });
          result = {
            success: true,
            message: `## analyze_colors\n\`\`\`json\n${JSON.stringify(analysis, null, 2)}\n\`\`\``,
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'analyze_typography': {
          const analysis = analyzeTypography(docRef.current, {
            limit: params?.limit,
            groupBy: params?.group_by,
          });
          result = {
            success: true,
            message: `## analyze_typography\n\`\`\`json\n${JSON.stringify(analysis, null, 2)}\n\`\`\``,
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'analyze_spacing': {
          const analysis = analyzeSpacing(docRef.current, params?.grid);
          result = {
            success: true,
            message: `## analyze_spacing\n\`\`\`json\n${JSON.stringify(analysis, null, 2)}\n\`\`\``,
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'analyze_clusters': {
          const analysis = analyzeClusters(docRef.current, {
            minCount: params?.min_count,
            minSize: params?.min_size,
            limit: params?.limit,
          });
          result = {
            success: true,
            message: `## analyze_clusters\n\`\`\`json\n${JSON.stringify(analysis, null, 2)}\n\`\`\``,
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'analyze_overlaps': {
          const analysis = analyzeOverlaps(docRef.current, {
            minArea: params?.min_area,
            minRatio: params?.min_ratio,
            limit: params?.limit,
            includeHidden: params?.include_hidden,
            includeLocked: params?.include_locked,
          });
          result = {
            success: true,
            message: `## analyze_overlaps\n\`\`\`json\n${JSON.stringify(analysis, null, 2)}\n\`\`\``,
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        case 'extract_design_tokens':
        case 'export_design_tokens': {
          const tokens = extractDesignTokens(docRef.current);
          const format = params?.format ?? 'css';
          const output =
            format === 'json'
              ? tokensToJson(tokens)
              : format === 'tailwind'
                ? tokensToTailwind(tokens)
                : tokensToCss(tokens);
          result = {
            success: true,
            message: `## Tokens extraits\n${tokens.colors.length} couleurs, ${tokens.fontSizes.length} tailles, ${tokens.spacing.length} espacements.\n\n\`\`\`${format === 'tailwind' ? 'css' : format}\n${output}\`\`\``,
            doc: docRef.current,
            affectedIds: [],
          };
          break;
        }
        default:
          result = {
            success: false,
            message: `Outil inconnu : ${toolName}`,
            doc: docRef.current,
            affectedIds: [],
          };
      }

      if (result.success) {
        // Audit/analysis tools return the same document reference: never create
        // a no-op undo entry for a read-only tool call.
        if (result.doc !== docRef.current) {
          history.push(docRef.current);
          setDoc(result.doc);
        }
        if (result.affectedIds.length > 0) {
          setSelectedIds(result.affectedIds);
        }
      }
      return result;
    },
    [docRef, history, setDoc, setSelectedIds, selectedRef, state.activePageId, state.file.pages, fitView]
  );

  // Adopt the extracted tokens as the document's token collection.
  const applyDocumentTokens = useCallback((): number => {
    const tokens = extractDesignTokens(docRef.current);
    const designTokens = extractedToDesignTokens(tokens);
    history.push(docRef.current);
    setDoc((current) => ({ ...current, tokens: designTokens }));
    return designTokens.colors.length;
  }, [docRef, history, setDoc]);

  // Apply a specific set of lint fixes, as the Audit panel's row/group buttons do.
  const applyLintFixRequests = useCallback(
    (requests: LintFixRequest[]): number => {
      if (requests.length === 0) return 0;
      const fixed = applyLintFixes(docRef.current, requests);
      if (fixed.applied === 0) return 0;
      history.push(docRef.current);
      setDoc(fixed.doc);
      return fixed.applied;
    },
    [docRef, history, setDoc]
  );

  // Apply lint fixes as one undoable edit.
  const applyAuditFixes = useCallback(
    (mode: 'safe' | 'suggestions' | 'all' = 'safe', preset = 'recommended'): number => {
      const report = auditDocument(docRef.current, { preset });
      const requests =
        mode === 'safe'
          ? safeFixes(report.messages)
          : mode === 'suggestions'
            ? suggestionFixes(report.messages)
            : [...safeFixes(report.messages), ...suggestionFixes(report.messages)];
      return applyLintFixRequests(requests);
    },
    [docRef, applyLintFixRequests]
  );

  return {
    findParentFrame,
    commitShapes,
    commitDoc,
    updateShapeById,
    toCanvas,
    fitBBox,
    fitView,
    zoomToSelection,
    zoomBy,
    zoomTo100,
    selectOne,
    deleteSelection,
    duplicateSelection,
    nudgeSelection,
    reorderSelection,
    copySelection,
    cutSelection,
    pasteClipboard,
    alignSelection,
    distributeSelection,
    flipSelection,
    addAutoLayout,
    insertFramePreset,
    groupSelection,
    ungroupSelection,
    applyBoolean,
    createComponent,
    insertComponentInstance,
    detachInstance: detachInstanceAction,
    updateInstanceOverride,
    lockSelection,
    hideSelection,
    selectAll,
    deselect,
    exitPathEdit,
    deletePathNode,
    handleTextEdit,
    handleDoubleClick,
    handleContextMenu,
    exportSvg,
    exportPng,
    copySvg,
    exportPen,
    copyPen,
    importPen,
    executeAiTool,
    applyAuditFixes,
    applyLintFixRequests,
    applyDocumentTokens,
    moveSelectionTo,
    resizeSelectionTo,
    toggleDevMode,
    toggleAudit,
    toggleChat,
    onBack,
  };
}

export type EditorActionsReturned = ReturnType<typeof useEditorActions>;
