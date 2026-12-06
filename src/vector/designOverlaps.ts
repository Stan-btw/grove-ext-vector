/**
 * Vector Studio — overlap analysis.
 * A focused port of OpenPencil's `analyze_overlaps`: sibling overlaps and
 * parent overflow, with severity, area/ratio and a layer summary for agents.
 */

import { shapeBBox, bboxesIntersect } from './geometry';
import { shapeChildren, type BBox, type VectorDocument, type VectorShape } from './types';

export type OverlapSeverity = 'critical' | 'major' | 'minor' | 'info';
export type OverlapCategory = 'sibling-overlap' | 'parent-overflow' | 'overlay';

export interface OverlapNodeSummary {
  id: string;
  name: string;
  type: string;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  visible: boolean;
  locked: boolean;
}

export interface OverlapIntersection {
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

export interface OverlapItem {
  category: OverlapCategory;
  severity: OverlapSeverity;
  message: string;
  suggestion: string;
  area: number;
  ratio: number;
  nodeA: OverlapNodeSummary;
  nodeB: OverlapNodeSummary;
  intersection: OverlapIntersection;
}

export interface AnalyzeOverlapsResult {
  overlaps: OverlapItem[];
  summary: {
    totalNodes: number;
    analyzedNodes: number;
    overlapCount: number;
    byCategory: Record<OverlapCategory, number>;
    bySeverity: Record<OverlapSeverity, number>;
  };
}

export interface OverlapOptions {
  minArea?: number;
  minRatio?: number;
  limit?: number;
  includeHidden?: boolean;
  includeLocked?: boolean;
  includeParentOverflow?: boolean;
}

function areaOf(box: BBox): number {
  return Math.max(0, box.width) * Math.max(0, box.height);
}

function intersection(a: BBox, b: BBox): OverlapIntersection {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x);
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y);
  return { x, y, width, height, area: width * height };
}

function summary(shape: VectorShape, parentId: string | null): OverlapNodeSummary {
  const box = shapeBBox(shape);
  return {
    id: shape.id,
    name: shape.name,
    type: shape.type,
    parentId,
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.round(box.width),
    height: Math.round(box.height),
    rotation: Math.round(shape.rotation),
    opacity: shape.opacity,
    visible: shape.visible,
    locked: shape.locked,
  };
}

function siblingSeverity(ratio: number): OverlapSeverity {
  if (ratio > 0.5) return 'major';
  if (ratio > 0.08) return 'minor';
  return 'info';
}

function overflowSeverity(ratio: number): OverlapSeverity {
  if (ratio > 0.25) return 'critical';
  if (ratio > 0.05) return 'major';
  return 'minor';
}

/** Sibling overlaps and parent overflow, discarding hidden/locked layers by default. */
export function analyzeOverlaps(
  doc: VectorDocument,
  options: OverlapOptions = {}
): AnalyzeOverlapsResult {
  const minArea = options.minArea ?? 1;
  const minRatio = options.minRatio ?? 0.01;
  const limit = options.limit ?? 100;
  const includeHidden = options.includeHidden ?? false;
  const includeLocked = options.includeLocked ?? false;
  const includeParentOverflow = options.includeParentOverflow ?? true;

  const byCategory: Record<OverlapCategory, number> = {
    'sibling-overlap': 0,
    'parent-overflow': 0,
    overlay: 0,
  };
  const bySeverity: Record<OverlapSeverity, number> = { critical: 0, major: 0, minor: 0, info: 0 };
  const overlaps: OverlapItem[] = [];
  let totalNodes = 0;
  let analyzedNodes = 0;

  const visible = (shape: VectorShape) => includeHidden || shape.visible;
  const unlocked = (shape: VectorShape) => includeLocked || !shape.locked;

  const walk = (shapes: VectorShape[], parent: VectorShape | null) => {
    const candidates = shapes.filter((shape) => visible(shape) && unlocked(shape));
    totalNodes += shapes.length;
    analyzedNodes += candidates.length;

    for (let i = 0; i < candidates.length; i += 1) {
      const a = candidates[i];
      const boxA = shapeBBox(a);
      const areaA = areaOf(boxA);
      if (areaA <= 0) continue;

      if (includeParentOverflow && parent) {
        const parentBox = shapeBBox(parent);
        const inside = intersection(boxA, parentBox);
        const outsideArea = Math.max(0, areaA - inside.area);
        const ratio = areaA > 0 ? outsideArea / areaA : 0;
        if (outsideArea >= minArea && ratio >= 0.05) {
          const overlap: OverlapItem = {
            category: 'parent-overflow',
            severity: overflowSeverity(ratio),
            message: `"${a.name}" overflows its parent "${parent.name}"`,
            suggestion: 'Resize the parent, move the child inside, or enable clipping',
            area: outsideArea,
            ratio,
            nodeA: summary(a, parent.id),
            nodeB: summary(parent, null),
            intersection: inside,
          };
          overlaps.push(overlap);
          byCategory[overlap.category] += 1;
          bySeverity[overlap.severity] += 1;
        }
      }

      for (let j = i + 1; j < candidates.length; j += 1) {
        const b = candidates[j];
        const boxB = shapeBBox(b);
        if (!bboxesIntersect(boxA, boxB)) continue;
        const hit = intersection(boxA, boxB);
        if (hit.area < minArea) continue;
        const smaller = Math.min(areaA, areaOf(boxB));
        const ratio = smaller > 0 ? hit.area / smaller : 0;
        if (ratio < minRatio) continue;
        const overlap: OverlapItem = {
          category: 'sibling-overlap',
          severity: siblingSeverity(ratio),
          message: `"${a.name}" overlaps "${b.name}"`,
          suggestion: 'Check whether the overlap is intentional; otherwise separate the layers',
          area: hit.area,
          ratio,
          nodeA: summary(a, parent?.id ?? null),
          nodeB: summary(b, parent?.id ?? null),
          intersection: hit,
        };
        overlaps.push(overlap);
        byCategory[overlap.category] += 1;
        bySeverity[overlap.severity] += 1;
      }
    }

    for (const shape of candidates) {
      const children = shapeChildren(shape);
      if (children) walk(children, shape);
    }
  };

  walk(doc.shapes, null);

  overlaps.sort((a, b) => b.area - a.area);
  return {
    overlaps: overlaps.slice(0, limit),
    summary: {
      totalNodes,
      analyzedNodes,
      overlapCount: overlaps.length,
      byCategory,
      bySeverity,
    },
  };
}
