/**
 * Vector Studio — smart-guide snapping. While dragging, the selection's
 * bounding-box edges and center snap to the artboard (edges + center) and to
 * the other shapes' bounding boxes, Figma-style. Returns the correction to
 * apply and the guide lines to render.
 */

import type { BBox } from './types';

export interface SnapResult {
  dx: number;
  dy: number;
  /** Vertical guide lines (x positions, canvas coords). */
  vLines: number[];
  /** Horizontal guide lines (y positions, canvas coords). */
  hLines: number[];
}

function edgeValues(box: BBox, axis: 'x' | 'y'): number[] {
  return axis === 'x'
    ? [box.x, box.x + box.width / 2, box.x + box.width]
    : [box.y, box.y + box.height / 2, box.y + box.height];
}

function bestDelta(moving: number[], targets: number[], threshold: number): number | null {
  let best: number | null = null;
  for (const m of moving) {
    for (const t of targets) {
      const delta = t - m;
      if (Math.abs(delta) <= threshold && (best === null || Math.abs(delta) < Math.abs(best))) {
        best = delta;
      }
    }
  }
  return best;
}

/** Guide positions: every target value some moving edge lands on exactly after correction. */
function matchedLines(moving: number[], targets: number[], delta: number): number[] {
  const lines = new Set<number>();
  for (const m of moving) {
    for (const t of targets) {
      if (Math.abs(m + delta - t) < 0.01) lines.add(t);
    }
  }
  return [...lines];
}

export function computeSnap(box: BBox, targets: BBox[], threshold: number): SnapResult {
  const targetXs: number[] = [];
  const targetYs: number[] = [];
  for (const t of targets) {
    targetXs.push(...edgeValues(t, 'x'));
    targetYs.push(...edgeValues(t, 'y'));
  }

  const movingXs = edgeValues(box, 'x');
  const movingYs = edgeValues(box, 'y');
  const dx = bestDelta(movingXs, targetXs, threshold);
  const dy = bestDelta(movingYs, targetYs, threshold);

  return {
    dx: dx ?? 0,
    dy: dy ?? 0,
    vLines: dx === null ? [] : matchedLines(movingXs, targetXs, dx),
    hLines: dy === null ? [] : matchedLines(movingYs, targetYs, dy),
  };
}
