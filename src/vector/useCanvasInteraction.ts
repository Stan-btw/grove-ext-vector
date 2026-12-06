/**
 * Vector Studio — pointer interactions on the canvas: selecting, moving,
 * drawing, marquee selection, resize handles and line endpoints.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bboxesIntersect,
  findDropFrame,
  fitShapeToBBox,
  parentIdOf,
  penNodesToPathData,
  pointInBBox,
  pointsToPathData,
  polygonPathData,
  shapeBBox,
  starPathData,
  translateShape,
  unionBBox,
} from './geometry';
import { resizeBBox, snapToAxis, type DragState, type HandleId, type Point } from './interactions';
import { computeSnap } from './snapping';
import { computeDistanceMeasurement, type DistanceMeasurement } from './distanceMeasurement';
import {
  cloneShape,
  collectShapesDeep,
  makeShapeId,
  removeShapesDeep,
  shapeDefaults,
  updateShapesDeep,
  type BBox,
  type FrameShape,
  type PathShape,
  type PenNode,
  type VectorDocument,
  type VectorShape,
  type VectorTool,
} from './types';

export interface CanvasInteractionContext {
  stageRef: React.RefObject<HTMLDivElement>;
  docRef: React.MutableRefObject<VectorDocument>;
  viewRef: React.MutableRefObject<{ zoom: number; pan: Point }>;
  selectedRef: React.MutableRefObject<string[]>;
  tool: VectorTool;
  spaceDown: boolean;
  setDoc: React.Dispatch<React.SetStateAction<VectorDocument>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  setTool: (tool: VectorTool) => void;
  toCanvas: (clientX: number, clientY: number) => Point;
  pushHistory: (before: VectorDocument) => void;
  /** Called after a text shape is placed, so the app can open inline editing. */
  onTextCreated?: (id: string) => void;
}

export interface PenState {
  nodes: PenNode[];
  /** Hover position for the rubber-band segment preview. */
  cursor: Point | null;
}

export interface CanvasInteraction {
  marquee: BBox | null;
  /** Smart-guide lines active during a drag (canvas coords). */
  guides: { vLines: number[]; hLines: number[] } | null;
  /** In-progress pen path, when the pen tool is active. */
  pen: PenState | null;
  /** Frame the selection would drop into when released (drag-to-reparent). */
  dropTargetId: string | null;
  /** Active distance measurement lines and badges (Alt-hover). */
  measurement: DistanceMeasurement | null;
  finishPen: (close?: boolean) => void;
  cancelPen: () => void;
  handlePointerDown: (e: React.PointerEvent) => void;
  handlePointerMove: (e: React.PointerEvent) => void;
  handlePointerUp: () => void;
  startResize: (handle: HandleId, e: React.PointerEvent) => void;
  startLineEndpoint: (which: 1 | 2, id: string, e: React.PointerEvent) => void;
  startPathAnchor: (pathId: string, index: number, e: React.PointerEvent) => void;
  startPathHandle: (pathId: string, index: number, e: React.PointerEvent) => void;
  hitTest: (point: Point) => VectorShape | null;
}

export const POLYGON_SIDES = 6;
export const STAR_BRANCHES = 5;
export const STAR_INNER_RATIO = 0.45;

/** Index at which to insert a dropped shape in an auto-layout frame, by the
 *  drop position along the layout's main axis. */
function layoutInsertIndex(frame: FrameShape, point: Point): number {
  const row = frame.autoLayout?.direction === 'row';
  let index = 0;
  for (const child of frame.children) {
    const box = shapeBBox(child);
    const center = row ? box.x + box.width / 2 : box.y + box.height / 2;
    if ((row ? point.x : point.y) > center) index += 1;
  }
  return index;
}

export function useCanvasInteraction(ctx: CanvasInteractionContext): CanvasInteraction {
  const {
    stageRef,
    docRef,
    viewRef,
    selectedRef,
    tool,
    spaceDown,
    setDoc,
    setSelectedIds,
    setPan,
    setTool,
    toCanvas,
    pushHistory,
  } = ctx;

  const dragRef = useRef<DragState | null>(null);
  const [marquee, setMarquee] = useState<BBox | null>(null);
  const [guides, setGuides] = useState<{ vLines: number[]; hLines: number[] } | null>(null);
  const [pen, setPen] = useState<PenState | null>(null);
  const penRef = useRef(pen);
  penRef.current = pen;
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [measurement, setMeasurement] = useState<DistanceMeasurement | null>(null);

  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setMeasurement(null);
    };
    const onBlur = () => setMeasurement(null);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
  /** Last pointer position in canvas coords (drop point for reparenting). */
  const lastPointRef = useRef<Point>({ x: 0, y: 0 });

  /**
   * After a move, reparent the selection into the frame under the pointer (or
   * back to the canvas root). Children store absolute coords, so reparenting is
   * a pure array move — the auto-layout pass then restacks layout frames.
   */
  const reparentAfterMove = useCallback(
    (point: Point) => {
      const ids = new Set(selectedRef.current);
      if (ids.size === 0) return;
      const doc = docRef.current;
      const target = findDropFrame(doc.shapes, point.x, point.y, ids);
      const targetId = target?.id ?? null;
      const moved = collectShapesDeep(doc.shapes, ids);
      if (moved.length === 0) return;
      // No-op when every moved shape already lives in the target container.
      if (moved.every((m) => (parentIdOf(doc.shapes, m.id) ?? null) === targetId)) return;

      const remaining = removeShapesDeep(doc.shapes, ids);
      let shapes: VectorShape[];
      if (target) {
        shapes = updateShapesDeep(remaining, new Set([target.id]), (f) => {
          if (f.type !== 'frame') return f;
          const children = [...f.children];
          const at = f.autoLayout ? layoutInsertIndex(f, point) : children.length;
          children.splice(at, 0, ...moved);
          return { ...f, children };
        });
      } else {
        shapes = [...remaining, ...moved];
      }
      setDoc((d) => ({ ...d, shapes }));
    },
    [docRef, selectedRef, setDoc]
  );

  const hitTest = useCallback(
    (point: Point): VectorShape | null => {
      const shapes = docRef.current.shapes;
      const slack = 4 / viewRef.current.zoom;
      for (let i = shapes.length - 1; i >= 0; i -= 1) {
        const shape = shapes[i];
        if (!shape.visible || shape.locked) continue;
        const box = shapeBBox(shape);
        if (pointInBBox(point.x, point.y, box, Math.max(slack, shape.strokeWidth / 2))) {
          return shape;
        }
      }
      return null;
    },
    [docRef, viewRef]
  );

  // Leaving the pen tool abandons the in-progress path.
  useEffect(() => {
    if (tool !== 'pen') setPen(null);
  }, [tool]);

  const finishPen = useCallback(
    (close = false) => {
      const state = penRef.current;
      setPen(null);
      if (!state || state.nodes.length < 2) return;
      const before = docRef.current;
      const id = makeShapeId();
      const shape: VectorShape = {
        ...shapeDefaults(),
        id,
        type: 'path',
        name: `Tracé ${before.shapes.length + 1}`,
        fill: close ? shapeDefaults().fill : 'none',
        stroke: '#94a3b8',
        d: penNodesToPathData(state.nodes, close),
        nodes: state.nodes,
        closed: close,
      };
      setDoc((d) => ({ ...d, shapes: [...d.shapes, shape] }));
      pushHistory(before);
      setSelectedIds([id]);
      setTool('select');
    },
    [docRef, setDoc, pushHistory, setSelectedIds, setTool]
  );

  const cancelPen = useCallback(() => setPen(null), []);

  const startDrawing = useCallback(
    (point: Point) => {
      const before = docRef.current;
      const id = makeShapeId();
      const base = { ...shapeDefaults(), id };
      let shape: VectorShape;
      const count = before.shapes.length + 1;
      if (tool === 'frame') {
        shape = {
          ...base,
          type: 'frame',
          name: `Frame ${count}`,
          fill: '#ffffff',
          x: point.x,
          y: point.y,
          width: 0,
          height: 0,
          rx: 0,
          clip: true,
          children: [],
        };
      } else if (tool === 'rect') {
        shape = {
          ...base,
          type: 'rect',
          name: `Rectangle ${count}`,
          x: point.x,
          y: point.y,
          width: 0,
          height: 0,
          rx: 0,
        };
      } else if (tool === 'ellipse') {
        shape = {
          ...base,
          type: 'ellipse',
          name: `Ellipse ${count}`,
          x: point.x,
          y: point.y,
          width: 0,
          height: 0,
        };
      } else if (tool === 'polygon') {
        shape = {
          ...base,
          type: 'path',
          name: `Polygone ${count}`,
          d: polygonPathData({ x: point.x, y: point.y, width: 0, height: 0 }, POLYGON_SIDES),
        };
      } else if (tool === 'star') {
        shape = {
          ...base,
          type: 'path',
          name: `Étoile ${count}`,
          d: starPathData(
            { x: point.x, y: point.y, width: 0, height: 0 },
            STAR_BRANCHES,
            STAR_INNER_RATIO
          ),
        };
      } else if (tool === 'pencil') {
        shape = {
          ...base,
          type: 'path',
          name: `Tracé ${count}`,
          fill: 'none',
          stroke: '#94a3b8',
          d: pointsToPathData([point]),
        };
      } else if (tool === 'line' || tool === 'arrow') {
        shape = {
          ...base,
          type: 'line',
          name: tool === 'arrow' ? `Flèche ${count}` : `Ligne ${count}`,
          fill: 'none',
          stroke: '#94a3b8',
          arrow: tool === 'arrow' || undefined,
          x1: point.x,
          y1: point.y,
          x2: point.x,
          y2: point.y,
        };
      } else {
        shape = {
          ...base,
          type: 'text',
          name: `Texte ${count}`,
          x: point.x,
          y: point.y,
          text: 'Texte',
          fontSize: 24,
          fontFamily: 'Geist, sans-serif',
          fontWeight: 400,
          fill: '#e2e8f0',
        };
      }
      setDoc((d) => ({ ...d, shapes: [...d.shapes, shape] }));
      dragRef.current = {
        mode: 'draw',
        start: point,
        id,
        before,
        tool,
        points: tool === 'pencil' ? [point] : undefined,
      };
    },
    [tool, docRef, setDoc]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button === 2) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const point = toCanvas(e.clientX, e.clientY);

      if (tool === 'pan' || spaceDown || e.button === 1) {
        dragRef.current = {
          mode: 'pan',
          startClient: { x: e.clientX, y: e.clientY },
          startPan: viewRef.current.pan,
        };
        return;
      }

      if (tool === 'pen') {
        const state = penRef.current;
        // Clicking the first anchor again closes the path.
        if (state && state.nodes.length > 2) {
          const first = state.nodes[0];
          if (Math.hypot(point.x - first.x, point.y - first.y) < 8 / viewRef.current.zoom) {
            finishPen(true);
            return;
          }
        }
        const nodes = [...(state?.nodes ?? []), { x: point.x, y: point.y }];
        setPen({ nodes, cursor: point });
        dragRef.current = { mode: 'pen-handle', index: nodes.length - 1 };
        return;
      }

      if (tool !== 'select') {
        startDrawing(point);
        return;
      }

      // Dragging an already-selected shape (including a drilled-in child) keeps
      // the selection and moves it, instead of re-selecting its container.
      if (!e.shiftKey && !e.metaKey && !e.altKey && selectedRef.current.length > 0) {
        const slack = 4 / viewRef.current.zoom;
        const selected = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
        if (selected.some((s) => pointInBBox(point.x, point.y, shapeBBox(s), slack))) {
          dragRef.current = {
            mode: 'move',
            start: point,
            snapshot: selected,
            startBBox: unionBBox(selected.map(shapeBBox)),
            before: docRef.current,
            moved: false,
          };
          return;
        }
      }

      const hit = hitTest(point);
      if (hit) {
        const additive = (e.shiftKey || e.metaKey) && !e.altKey;
        let ids = selectedRef.current;
        if (!ids.includes(hit.id)) {
          ids = additive ? [...ids, hit.id] : [hit.id];
          setSelectedIds(ids);
        } else if (additive) {
          setSelectedIds(ids.filter((i) => i !== hit.id));
          return;
        }
        // Alt-drag duplicates the selection and drags the copies (Figma).
        if (e.altKey) {
          const before = docRef.current;
          const sources = collectShapesDeep(before.shapes, new Set(ids));
          const clones = sources.map(cloneShape);
          setDoc((d) => ({ ...d, shapes: [...d.shapes, ...clones] }));
          setSelectedIds(clones.map((c) => c.id));
          dragRef.current = {
            mode: 'move',
            start: point,
            snapshot: clones,
            startBBox: unionBBox(sources.map(shapeBBox)),
            before,
            moved: true,
          };
          return;
        }
        const snapshot = collectShapesDeep(docRef.current.shapes, new Set(ids));
        dragRef.current = {
          mode: 'move',
          start: point,
          snapshot,
          startBBox: unionBBox(snapshot.map(shapeBBox)),
          before: docRef.current,
          moved: false,
        };
      } else {
        dragRef.current = { mode: 'marquee', start: point, additive: e.shiftKey || e.metaKey };
        if (!e.shiftKey && !e.metaKey) setSelectedIds([]);
      }
    },
    [
      tool,
      spaceDown,
      toCanvas,
      hitTest,
      startDrawing,
      finishPen,
      viewRef,
      selectedRef,
      docRef,
      setDoc,
      setSelectedIds,
    ]
  );

  const startResize = useCallback(
    (handle: HandleId, e: React.PointerEvent) => {
      e.stopPropagation();
      const stage = stageRef.current;
      if (!stage) return;
      stage.setPointerCapture(e.pointerId);
      const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
      dragRef.current = {
        mode: 'resize',
        handle,
        startBBox: unionBBox(shapes.map(shapeBBox)),
        snapshot: shapes,
        before: docRef.current,
      };
    },
    [stageRef, docRef, selectedRef]
  );

  const startLineEndpoint = useCallback(
    (which: 1 | 2, id: string, e: React.PointerEvent) => {
      e.stopPropagation();
      stageRef.current?.setPointerCapture(e.pointerId);
      dragRef.current = { mode: 'line-endpoint', which, id, before: docRef.current };
    },
    [stageRef, docRef]
  );

  const startPathAnchor = useCallback(
    (pathId: string, index: number, e: React.PointerEvent) => {
      e.stopPropagation();
      stageRef.current?.setPointerCapture(e.pointerId);
      dragRef.current = { mode: 'path-anchor', pathId, index, before: docRef.current };
    },
    [stageRef, docRef]
  );

  const startPathHandle = useCallback(
    (pathId: string, index: number, e: React.PointerEvent) => {
      e.stopPropagation();
      stageRef.current?.setPointerCapture(e.pointerId);
      dragRef.current = { mode: 'path-handle', pathId, index, before: docRef.current };
    },
    [stageRef, docRef]
  );

  /** Regenerate `d` for a path after its `nodes` were edited in place. */
  function withRegeneratedPath(shape: PathShape): PathShape {
    return shape.nodes ? { ...shape, d: penNodesToPathData(shape.nodes, shape.closed ?? false) } : shape;
  }

  const snapEndpoint = useCallback(
    (drag: Extract<DragState, { mode: 'line-endpoint' }>, point: Point) => {
      const line = docRef.current.shapes.find((s) => s.id === drag.id);
      if (!line || line.type !== 'line') return point;
      const anchor = drag.which === 1 ? { x: line.x2, y: line.y2 } : { x: line.x1, y: line.y1 };
      return snapToAxis(anchor, point);
    },
    [docRef]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      const point = toCanvas(e.clientX, e.clientY);
      lastPointRef.current = point;
      if (!drag) {
        // Pen hover: rubber-band preview toward the cursor.
        if (tool === 'pen' && penRef.current) {
          setPen((p) => (p ? { ...p, cursor: point } : p));
        }

        // Alt-hover distance measurement (Figma & OpenPencil style)
        if (e.altKey && selectedRef.current.length > 0) {
          const shapes = collectShapesDeep(docRef.current.shapes, new Set(selectedRef.current));
          const selBBox = unionBBox(shapes.map(shapeBBox));
          if (selBBox) {
            const hit = hitTest(point);
            if (hit && !selectedRef.current.includes(hit.id)) {
              setMeasurement(computeDistanceMeasurement(selBBox, shapeBBox(hit)));
            } else {
              setMeasurement(null);
            }
          }
        } else {
          setMeasurement((prev) => (prev ? null : prev));
        }
        return;
      }

      switch (drag.mode) {
        case 'pan':
          setPan({
            x: drag.startPan.x + e.clientX - drag.startClient.x,
            y: drag.startPan.y + e.clientY - drag.startClient.y,
          });
          break;
        case 'move': {
          let dx = point.x - drag.start.x;
          let dy = point.y - drag.start.y;
          if (!drag.moved && Math.hypot(dx, dy) * viewRef.current.zoom < 2) return;
          drag.moved = true;
          const byId = new Map(drag.snapshot.map((s) => [s.id, s]));
          // Smart guides: snap the moved bbox to other shapes' edges/centers
          // (the canvas is infinite, so there's no artboard to snap to). Alt disables.
          if (e.altKey) {
            setGuides(null);
          } else {
            const movedBox = {
              ...drag.startBBox,
              x: drag.startBBox.x + dx,
              y: drag.startBBox.y + dy,
            };
            const others = docRef.current.shapes
              .filter((s) => s.visible && !byId.has(s.id))
              .map(shapeBBox);
            const snap = computeSnap(movedBox, others, 6 / viewRef.current.zoom);
            dx += snap.dx;
            dy += snap.dy;
            setGuides(snap.vLines.length || snap.hLines.length ? snap : null);
          }
          setDoc((d) => ({
            ...d,
            shapes: updateShapesDeep(d.shapes, new Set(byId.keys()), (s) =>
              translateShape(byId.get(s.id) ?? s, dx, dy)
            ),
          }));
          // Highlight the frame the selection would drop into.
          const frame = findDropFrame(docRef.current.shapes, point.x, point.y, new Set(byId.keys()));
          setDropTargetId((prev) => {
            const next = frame && (parentIdOf(docRef.current.shapes, drag.snapshot[0].id) ?? null) !== frame.id ? frame.id : null;
            return prev === next ? prev : next;
          });
          break;
        }
        case 'draw': {
          const start = drag.start;
          if (drag.tool === 'pencil') {
            const pts = drag.points ?? [];
            const last = pts[pts.length - 1];
            if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 1.5 / viewRef.current.zoom) {
              pts.push(point);
              drag.points = pts;
              const d = pointsToPathData(pts);
              setDoc((doc) => ({
                ...doc,
                shapes: doc.shapes.map((s) => (s.id === drag.id && s.type === 'path' ? { ...s, d } : s)),
              }));
            }
            break;
          }
          // Dragged box for the box-based tools (rect, ellipse, polygon, star).
          let w = point.x - start.x;
          let h = point.y - start.y;
          if (e.shiftKey) {
            const size = Math.max(Math.abs(w), Math.abs(h));
            w = Math.sign(w || 1) * size;
            h = Math.sign(h || 1) * size;
          }
          const box = {
            x: Math.min(start.x, start.x + w),
            y: Math.min(start.y, start.y + h),
            width: Math.abs(w),
            height: Math.abs(h),
          };
          setDoc((d) => ({
            ...d,
            shapes: d.shapes.map((s) => {
              if (s.id !== drag.id) return s;
              if (s.type === 'line') {
                const end = e.shiftKey ? snapToAxis(start, point) : point;
                return { ...s, x2: end.x, y2: end.y };
              }
              if (s.type === 'rect' || s.type === 'ellipse' || s.type === 'frame')
                return { ...s, ...box };
              if (s.type === 'path' && drag.tool === 'polygon') {
                return { ...s, d: polygonPathData(box, POLYGON_SIDES) };
              }
              if (s.type === 'path' && drag.tool === 'star') {
                return { ...s, d: starPathData(box, STAR_BRANCHES, STAR_INNER_RATIO) };
              }
              return s;
            }),
          }));
          break;
        }
        case 'marquee': {
          setMarquee({
            x: Math.min(drag.start.x, point.x),
            y: Math.min(drag.start.y, point.y),
            width: Math.abs(point.x - drag.start.x),
            height: Math.abs(point.y - drag.start.y),
          });
          break;
        }
        case 'resize': {
          const next = resizeBBox(drag.startBBox, drag.handle, point, e.shiftKey);
          const byId = new Map(drag.snapshot.map((s) => [s.id, s]));
          setDoc((d) => ({
            ...d,
            shapes: updateShapesDeep(d.shapes, new Set(byId.keys()), (s) =>
              fitShapeToBBox(byId.get(s.id) ?? s, drag.startBBox, next)
            ),
          }));
          break;
        }
        case 'line-endpoint': {
          const end = e.shiftKey ? snapEndpoint(drag, point) : point;
          setDoc((d) => ({
            ...d,
            shapes: d.shapes.map((s) => {
              if (s.id !== drag.id || s.type !== 'line') return s;
              return drag.which === 1
                ? { ...s, x1: end.x, y1: end.y }
                : { ...s, x2: end.x, y2: end.y };
            }),
          }));
          break;
        }
        case 'pen-handle': {
          setPen((p) => {
            if (!p) return p;
            const nodes = [...p.nodes];
            const node = nodes[drag.index];
            // A real drag shapes a symmetric handle; a plain click stays sharp.
            nodes[drag.index] =
              Math.hypot(point.x - node.x, point.y - node.y) > 2 / viewRef.current.zoom
                ? { ...node, hx: point.x, hy: point.y }
                : { x: node.x, y: node.y };
            return { ...p, nodes };
          });
          break;
        }
        case 'path-anchor': {
          setDoc((d) => ({
            ...d,
            shapes: d.shapes.map((s) => {
              if (s.id !== drag.pathId || s.type !== 'path' || !s.nodes) return s;
              const nodes = [...s.nodes];
              const node = nodes[drag.index];
              const dx = point.x - node.x;
              const dy = point.y - node.y;
              nodes[drag.index] = {
                x: point.x,
                y: point.y,
                hx: node.hx !== undefined ? node.hx + dx : undefined,
                hy: node.hy !== undefined ? node.hy + dy : undefined,
              };
              return withRegeneratedPath({ ...s, nodes });
            }),
          }));
          break;
        }
        case 'path-handle': {
          setDoc((d) => ({
            ...d,
            shapes: d.shapes.map((s) => {
              if (s.id !== drag.pathId || s.type !== 'path' || !s.nodes) return s;
              const nodes = [...s.nodes];
              nodes[drag.index] = { ...nodes[drag.index], hx: point.x, hy: point.y };
              return withRegeneratedPath({ ...s, nodes });
            }),
          }));
          break;
        }
      }
    },
    [tool, toCanvas, setPan, setDoc, viewRef, snapEndpoint]
  );

  const handlePointerUp = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    setGuides(null);
    setDropTargetId(null);
    if (!drag) return;

    switch (drag.mode) {
      case 'move':
        if (drag.moved) {
          // One history entry covers the whole gesture (move + any reparent).
          pushHistory(drag.before);
          reparentAfterMove(lastPointRef.current);
        }
        break;
      case 'resize':
      case 'line-endpoint':
      case 'path-anchor':
      case 'path-handle':
        pushHistory(drag.before);
        break;
      case 'marquee': {
        const box = marquee;
        setMarquee(null);
        if (box && (box.width > 2 || box.height > 2)) {
          const hits = docRef.current.shapes
            .filter((s) => s.visible && !s.locked && bboxesIntersect(box, shapeBBox(s)))
            .map((s) => s.id);
          setSelectedIds((ids) => (drag.additive ? [...new Set([...ids, ...hits])] : hits));
        }
        break;
      }
      case 'draw': {
        const shape = docRef.current.shapes.find((s) => s.id === drag.id);
        if (!shape) break;
        if (shape.type === 'rect' || shape.type === 'ellipse' || shape.type === 'frame') {
          if (shape.width < 2 && shape.height < 2) {
            // Click without drag: drop a default-sized shape centred on the click.
            const size = shape.type === 'frame' ? { w: 320, h: 240 } : { w: 100, h: 100 };
            setDoc((d) => ({
              ...d,
              shapes: d.shapes.map((s) =>
                s.id === drag.id && (s.type === 'rect' || s.type === 'ellipse' || s.type === 'frame')
                  ? { ...s, x: s.x - size.w / 2, y: s.y - size.h / 2, width: size.w, height: size.h }
                  : s
              ),
            }));
          }
        } else if (shape.type === 'line') {
          if (Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) < 2) {
            setDoc((d) => ({ ...d, shapes: d.shapes.filter((s) => s.id !== drag.id) }));
            setTool('select');
            return;
          }
        } else if (shape.type === 'path' && (drag.tool === 'polygon' || drag.tool === 'star')) {
          const box = shapeBBox(shape);
          if (box.width < 2 && box.height < 2) {
            // Click without drag: drop a default-sized shape centred on the click.
            const fallback = { x: drag.start.x - 50, y: drag.start.y - 50, width: 100, height: 100 };
            const d =
              drag.tool === 'polygon'
                ? polygonPathData(fallback, POLYGON_SIDES)
                : starPathData(fallback, STAR_BRANCHES, STAR_INNER_RATIO);
            setDoc((doc) => ({
              ...doc,
              shapes: doc.shapes.map((s) => (s.id === drag.id && s.type === 'path' ? { ...s, d } : s)),
            }));
          }
        } else if (shape.type === 'path' && drag.tool === 'pencil') {
          if ((drag.points?.length ?? 0) < 2) {
            setDoc((d) => ({ ...d, shapes: d.shapes.filter((s) => s.id !== drag.id) }));
            setTool('select');
            return;
          }
          // Keep drawing with the pencil after a stroke; don't fall back to select.
          pushHistory(drag.before);
          setSelectedIds([drag.id]);
          break;
        }
        pushHistory(drag.before);
        setSelectedIds([drag.id]);
        setTool('select');
        if (shape.type === 'text') ctx.onTextCreated?.(drag.id);
        break;
      }
      default:
        break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marquee, pushHistory, docRef, setDoc, setSelectedIds, setTool, ctx.onTextCreated, reparentAfterMove]);

  return {
    marquee,
    guides,
    measurement,
    pen,
    dropTargetId,
    finishPen,
    cancelPen,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    startResize,
    startLineEndpoint,
    startPathAnchor,
    startPathHandle,
    hitTest,
  };
}
