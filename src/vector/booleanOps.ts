/**
 * Vector Studio — boolean operations (union, subtract, intersect, exclude).
 *
 * Shapes are flattened to polygons (curves sampled into short line segments,
 * via a real DOM path's getPointAtLength) and combined with polybooljs. This
 * loses true curve data in the result — the output is a straight-edge
 * polygon approximation, editable as pen anchors only when it collapses to a
 * single closed region. Good enough for combining shapes; not a substitute
 * for a full curve-aware clipping engine.
 */

import PolyBool, { type Poly } from 'polybooljs';
import { formatNumber as fmt } from './geometry';
import { makeShapeId, shapeDefaults, type EllipseShape, type PathShape, type RectShape, type VectorShape } from './types';

export type BooleanOp = 'union' | 'subtract' | 'intersect' | 'exclude';

/** Shape types that can participate in a boolean operation. */
export function isBooleanEligible(shape: VectorShape): shape is RectShape | EllipseShape | PathShape {
  return shape.type === 'rect' || shape.type === 'ellipse' || shape.type === 'path';
}

function rectToPathD(shape: RectShape): string {
  const { x, y, width: w, height: h, rx } = shape;
  if (!rx) return `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`;
  const r = Math.min(rx, w / 2, h / 2);
  return (
    `M${x + r} ${y} L${x + w - r} ${y} A${r} ${r} 0 0 1 ${x + w} ${y + r} ` +
    `L${x + w} ${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} ` +
    `L${x + r} ${y + h} A${r} ${r} 0 0 1 ${x} ${y + h - r} ` +
    `L${x} ${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`
  );
}

function ellipseToPathD(shape: EllipseShape): string {
  const cx = shape.x + shape.width / 2;
  const cy = shape.y + shape.height / 2;
  const rx = shape.width / 2;
  const ry = shape.height / 2;
  return `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
}

/** The single-subpath `d` string a boolean-eligible shape resolves to. */
function shapePathD(shape: RectShape | EllipseShape | PathShape): string {
  if (shape.type === 'rect') return rectToPathD(shape);
  if (shape.type === 'ellipse') return ellipseToPathD(shape);
  return shape.d;
}

let samplingSvg: SVGSVGElement | null = null;
function getSamplingSvg(): SVGSVGElement {
  if (samplingSvg?.isConnected) return samplingSvg;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.style.position = 'absolute';
  svg.style.left = '-99999px';
  document.body.appendChild(svg);
  samplingSvg = svg;
  return svg;
}

/** Flatten a shape's outline to a polygon (one region; only the first subpath is used). */
function flattenToPolygon(shape: RectShape | EllipseShape | PathShape, samples = 96): number[][] {
  const svg = getSamplingSvg();
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', shapePathD(shape));
  svg.appendChild(path);
  try {
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length === 0) return [];
    const points: number[][] = [];
    for (let i = 0; i < samples; i += 1) {
      const p = path.getPointAtLength((length * i) / samples);
      points.push([p.x, p.y]);
    }
    return points;
  } finally {
    svg.removeChild(path);
  }
}

function toPoly(shape: RectShape | EllipseShape | PathShape): Poly {
  return { regions: [flattenToPolygon(shape)], inverted: false };
}

const OP_FN: Record<BooleanOp, (a: Poly, b: Poly) => Poly> = {
  union: (a, b) => PolyBool.union(a, b),
  subtract: (a, b) => PolyBool.difference(a, b),
  intersect: (a, b) => PolyBool.intersect(a, b),
  exclude: (a, b) => PolyBool.xor(a, b),
};

const OP_NAMES: Record<BooleanOp, string> = {
  union: 'Union',
  subtract: 'Soustraction',
  intersect: 'Intersection',
  exclude: 'Exclusion',
};

function regionsToPathData(regions: number[][][]): string {
  return regions
    .filter((region) => region.length >= 3)
    .map((region) => `M${region.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(' L')} Z`)
    .join(' ');
}

/**
 * Combine `shapes` (bottom → top, ≥2, all boolean-eligible) with `op`.
 * Styling is taken from the bottommost shape, matching Figma's convention.
 */
export function applyBooleanOp(shapes: VectorShape[], op: BooleanOp): PathShape | null {
  const eligible = shapes.filter(isBooleanEligible);
  if (eligible.length < 2) return null;
  const fn = OP_FN[op];
  let acc = toPoly(eligible[0]);
  for (let i = 1; i < eligible.length; i += 1) {
    acc = fn(acc, toPoly(eligible[i]));
  }
  const closedRegions = acc.regions.filter((r) => r.length >= 3);
  const d = regionsToPathData(closedRegions);
  if (!d) return null;
  const base = eligible[0];
  const singleRegion = closedRegions.length === 1;
  return {
    ...shapeDefaults(),
    fill: base.fill,
    stroke: base.stroke,
    strokeWidth: base.strokeWidth,
    opacity: base.opacity,
    id: makeShapeId(),
    type: 'path',
    name: `${OP_NAMES[op]} ${shapes.length}`,
    d,
    // A single closed region can still be edited as pen anchors (corner points, no curves).
    nodes: singleRegion ? closedRegions[0].map(([x, y]) => ({ x, y })) : undefined,
    closed: singleRegion ? true : undefined,
  };
}
