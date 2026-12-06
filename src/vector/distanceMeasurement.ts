/**
 * Vector Studio — Distance Measurement (Figma & OpenPencil style).
 *
 * When Alt/Option is pressed, measures exact pixel distances between
 * the active selection bounding box and a hovered target shape (or artboard).
 * Supports disjoint shapes, adjacent shapes, and nested shapes inside frames.
 */

import type { BBox } from './types';

export interface DistanceSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distance: number;
  labelPosition: { x: number; y: number };
  axis: 'horizontal' | 'vertical';
}

export interface DistanceMeasurement {
  targetBox: BBox;
  segments: DistanceSegment[];
}

/**
 * Computes measurement segments between a selected box and a hovered target box.
 */
export function computeDistanceMeasurement(
  source: BBox,
  target: BBox
): DistanceMeasurement {
  const segments: DistanceSegment[] = [];

  const srcRight = source.x + source.width;
  const srcBottom = source.y + source.height;
  const tgtRight = target.x + target.width;
  const tgtBottom = target.y + target.height;

  // Case 1: Source is completely nested inside Target (e.g. child inside frame)
  const isNested =
    source.x >= target.x &&
    source.y >= target.y &&
    srcRight <= tgtRight &&
    srcBottom <= tgtBottom;

  if (isNested) {
    const midX = source.x + source.width / 2;
    const midY = source.y + source.height / 2;

    // Top padding
    const topDist = Math.round(source.y - target.y);
    if (topDist > 0) {
      segments.push({
        id: 'pad-top',
        x1: midX,
        y1: target.y,
        x2: midX,
        y2: source.y,
        distance: topDist,
        labelPosition: { x: midX, y: target.y + topDist / 2 },
        axis: 'vertical',
      });
    }

    // Bottom padding
    const btmDist = Math.round(tgtBottom - srcBottom);
    if (btmDist > 0) {
      segments.push({
        id: 'pad-bottom',
        x1: midX,
        y1: srcBottom,
        x2: midX,
        y2: tgtBottom,
        distance: btmDist,
        labelPosition: { x: midX, y: srcBottom + btmDist / 2 },
        axis: 'vertical',
      });
    }

    // Left padding
    const leftDist = Math.round(source.x - target.x);
    if (leftDist > 0) {
      segments.push({
        id: 'pad-left',
        x1: target.x,
        y1: midY,
        x2: source.x,
        y2: midY,
        distance: leftDist,
        labelPosition: { x: target.x + leftDist / 2, y: midY },
        axis: 'horizontal',
      });
    }

    // Right padding
    const rightDist = Math.round(tgtRight - srcRight);
    if (rightDist > 0) {
      segments.push({
        id: 'pad-right',
        x1: srcRight,
        y1: midY,
        x2: tgtRight,
        y2: midY,
        distance: rightDist,
        labelPosition: { x: srcRight + rightDist / 2, y: midY },
        axis: 'horizontal',
      });
    }

    return { targetBox: target, segments };
  }

  // Case 2: Disjoint or External Shapes
  // Check horizontal distance
  const hOverlap = Math.max(0, Math.min(srcBottom, tgtBottom) - Math.max(source.y, target.y));
  const vOverlap = Math.max(0, Math.min(srcRight, tgtRight) - Math.max(source.x, target.x));

  const midY =
    hOverlap > 0
      ? (Math.max(source.y, target.y) + Math.min(srcBottom, tgtBottom)) / 2
      : source.y + source.height / 2;

  const midX =
    vOverlap > 0
      ? (Math.max(source.x, target.x) + Math.min(srcRight, tgtRight)) / 2
      : source.x + source.width / 2;

  // Source is to the left of Target
  if (srcRight < target.x) {
    const dist = Math.round(target.x - srcRight);
    segments.push({
      id: 'dist-right',
      x1: srcRight,
      y1: midY,
      x2: target.x,
      y2: midY,
      distance: dist,
      labelPosition: { x: srcRight + dist / 2, y: midY },
      axis: 'horizontal',
    });
  }
  // Source is to the right of Target
  else if (tgtRight < source.x) {
    const dist = Math.round(source.x - tgtRight);
    segments.push({
      id: 'dist-left',
      x1: tgtRight,
      y1: midY,
      x2: source.x,
      y2: midY,
      distance: dist,
      labelPosition: { x: tgtRight + dist / 2, y: midY },
      axis: 'horizontal',
    });
  }

  // Source is above Target
  if (srcBottom < target.y) {
    const dist = Math.round(target.y - srcBottom);
    segments.push({
      id: 'dist-bottom',
      x1: midX,
      y1: srcBottom,
      x2: midX,
      y2: target.y,
      distance: dist,
      labelPosition: { x: midX, y: srcBottom + dist / 2 },
      axis: 'vertical',
    });
  }
  // Source is below Target
  else if (tgtBottom < source.y) {
    const dist = Math.round(source.y - tgtBottom);
    segments.push({
      id: 'dist-top',
      x1: midX,
      y1: tgtBottom,
      x2: midX,
      y2: source.y,
      distance: dist,
      labelPosition: { x: midX, y: tgtBottom + dist / 2 },
      axis: 'vertical',
    });
  }

  return { targetBox: target, segments };
}
