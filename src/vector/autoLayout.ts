/**
 * Vector Studio — auto layout (Figma-style) for frames.
 *
 * Frames with `autoLayout` stack their children along a main axis with a gap
 * and padding, align them on the cross axis, and hug their content. The pass
 * is idempotent: applying it twice yields the same result, so the editor can
 * run it as an effect after every document change.
 */

import { shapeBBox, translateShape, unionBBox } from './geometry';
import { shapeChildren, type FrameShape, type VectorShape } from './types';

const EPSILON = 0.01;

function layoutFrame(frame: FrameShape): FrameShape {
  const layout = frame.autoLayout;
  if (!layout || frame.children.length === 0) return frame;

  const row = layout.direction === 'row';
  const boxes = frame.children.map(shapeBBox);

  // Hug sizing: the frame wraps its laid-out content.
  const mainTotal =
    boxes.reduce((sum, b) => sum + (row ? b.width : b.height), 0) +
    layout.gap * (boxes.length - 1);
  const crossMax = Math.max(...boxes.map((b) => (row ? b.height : b.width)));
  const width = layout.padding * 2 + (row ? mainTotal : crossMax);
  const height = layout.padding * 2 + (row ? crossMax : mainTotal);

  let cursor = layout.padding + (row ? frame.x : frame.y);
  const children = frame.children.map((child, i) => {
    const box = boxes[i];
    const crossSize = row ? box.height : box.width;
    const crossSpan = row ? height : width;
    const crossOffset =
      layout.align === 'start'
        ? layout.padding
        : layout.align === 'end'
          ? crossSpan - layout.padding - crossSize
          : (crossSpan - crossSize) / 2;
    const targetX = row ? cursor : frame.x + crossOffset;
    const targetY = row ? frame.y + crossOffset : cursor;
    cursor += (row ? box.width : box.height) + layout.gap;
    const dx = targetX - box.x;
    const dy = targetY - box.y;
    return Math.abs(dx) < EPSILON && Math.abs(dy) < EPSILON ? child : translateShape(child, dx, dy);
  });

  if (
    children.every((c, i) => c === frame.children[i]) &&
    Math.abs(width - frame.width) < EPSILON &&
    Math.abs(height - frame.height) < EPSILON
  ) {
    return frame;
  }
  return { ...frame, width, height, children };
}

/** Run auto layout bottom-up over the whole tree. Returns the input arrays
 *  unchanged (referentially) when nothing moved, so callers can cheaply detect
 *  convergence. */
export function applyAutoLayoutDeep(shapes: VectorShape[]): VectorShape[] {
  let changed = false;
  const next = shapes.map((shape) => {
    let current = shape;
    const children = shapeChildren(current);
    if (children) {
      const laidOut = applyAutoLayoutDeep(children);
      if (laidOut !== children) {
        current = { ...current, children: laidOut } as VectorShape;
      }
    }
    if (current.type === 'frame') {
      const after = layoutFrame(current);
      if (after !== current) current = after;
    }
    if (current !== shape) changed = true;
    return current;
  });
  return changed ? next : shapes;
}

/** Default settings used by ⇧A and the inspector toggle. */
export function defaultAutoLayout(direction: 'row' | 'column' = 'column') {
  return { direction, gap: 12, padding: 16, align: 'center' as const };
}

/** Selection bbox heuristic: side-by-side shapes → row, stacked → column. */
export function guessDirection(shapes: VectorShape[]): 'row' | 'column' {
  if (shapes.length < 2) return 'column';
  const box = unionBBox(shapes.map(shapeBBox));
  return box.width > box.height ? 'row' : 'column';
}
