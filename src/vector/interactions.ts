/**
 * Vector Studio — interaction primitives shared by the canvas hooks:
 * drag-state types, resize handle math, axis snapping, zoom bounds.
 */

import type { BBox, Point, VectorDocument, VectorShape, VectorTool } from './types';

export type { Point } from './types';

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const HANDLE_CURSORS: Record<HandleId, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

export type DragState =
  | { mode: 'pan'; startClient: Point; startPan: Point }
  | {
      mode: 'move';
      start: Point;
      snapshot: VectorShape[];
      /** Union bbox of the snapshot at drag start (for smart-guide snapping). */
      startBBox: BBox;
      before: VectorDocument;
      moved: boolean;
    }
  | {
      mode: 'draw';
      start: Point;
      id: string;
      before: VectorDocument;
      tool: VectorTool;
      /** Freehand (pencil) points accumulated during the drag. */
      points?: Point[];
    }
  | { mode: 'marquee'; start: Point; additive: boolean }
  | {
      mode: 'resize';
      handle: HandleId;
      startBBox: BBox;
      snapshot: VectorShape[];
      before: VectorDocument;
    }
  | { mode: 'line-endpoint'; which: 1 | 2; id: string; before: VectorDocument }
  /** Dragging right after placing a pen anchor: shapes its bezier handle. */
  | { mode: 'pen-handle'; index: number }
  /** Editing an existing path: dragging an anchor (moves it and its handle). */
  | { mode: 'path-anchor'; pathId: string; index: number; before: VectorDocument }
  /** Editing an existing path: dragging a handle (reshapes the curve only). */
  | { mode: 'path-handle'; pathId: string; index: number; before: VectorDocument };

/** Snap `point` to the nearest 45° axis around `anchor` (shift-drawing lines). */
export function snapToAxis(anchor: Point, point: Point): Point {
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 4;
  const snapped = Math.round(angle / step) * step;
  const length = Math.hypot(dx, dy);
  return { x: anchor.x + Math.cos(snapped) * length, y: anchor.y + Math.sin(snapped) * length };
}

/** New bounding box from dragging `handle` to `point` (shift locks aspect on corners). */
export function resizeBBox(start: BBox, handle: HandleId, point: Point, lockAspect: boolean): BBox {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;

  if (handle.includes('w')) left = point.x;
  if (handle.includes('e')) right = point.x;
  if (handle.includes('n')) top = point.y;
  if (handle.includes('s')) bottom = point.y;

  if (lockAspect && handle.length === 2 && start.width > 0 && start.height > 0) {
    const ratio = start.width / start.height;
    const width = right - left;
    const height = bottom - top;
    if (Math.abs(width) / ratio > Math.abs(height)) {
      const newHeight = (Math.abs(width) / ratio) * Math.sign(height || 1);
      if (handle.includes('n')) top = bottom - newHeight;
      else bottom = top + newHeight;
    } else {
      const newWidth = Math.abs(height) * ratio * Math.sign(width || 1);
      if (handle.includes('w')) left = right - newWidth;
      else right = left + newWidth;
    }
  }

  const x = Math.min(left, right);
  const y = Math.min(top, bottom);
  return {
    x,
    y,
    width: Math.max(1, Math.abs(right - left)),
    height: Math.max(1, Math.abs(bottom - top)),
  };
}
