/**
 * Vector Studio — geometry helpers (bounding boxes, hit-testing, resize math).
 */

import { shapeChildren, type BBox, type FrameShape, type PenNode, type VectorShape } from './types';

// ─── Measurement of paths & text via a hidden SVG ─────────────────────────────

let measureSvg: SVGSVGElement | null = null;
const pathBBoxCache = new Map<string, BBox>();
const textBBoxCache = new Map<string, BBox>();

function getMeasureSvg(): SVGSVGElement {
  if (measureSvg && measureSvg.isConnected) return measureSvg;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  svg.style.left = '-9999px';
  svg.style.top = '-9999px';
  svg.style.overflow = 'hidden';
  document.body.appendChild(svg);
  measureSvg = svg;
  return svg;
}

export function measurePathBBox(d: string): BBox {
  const cached = pathBBoxCache.get(d);
  if (cached) return cached;
  try {
    const svg = getMeasureSvg();
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    const box = path.getBBox();
    svg.removeChild(path);
    const result = { x: box.x, y: box.y, width: box.width, height: box.height };
    pathBBoxCache.set(d, result);
    return result;
  } catch {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
}

export interface TextMeasureOptions {
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
}

const TEXT_ANCHOR_ATTR = { left: 'start', center: 'middle', right: 'end' } as const;

export function measureTextBBox(
  text: string,
  fontSize: number,
  fontFamily: string,
  fontWeight: number,
  opts: TextMeasureOptions = {}
): BBox {
  const { textAlign = 'left', lineHeight = 1.2, letterSpacing = 0 } = opts;
  const key = `${fontSize}|${fontWeight}|${fontFamily}|${textAlign}|${lineHeight}|${letterSpacing}|${text}`;
  const cached = textBBoxCache.get(key);
  if (cached) return cached;
  try {
    const svg = getMeasureSvg();
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    node.setAttribute('font-size', String(fontSize));
    node.setAttribute('font-family', fontFamily);
    node.setAttribute('font-weight', String(fontWeight));
    node.setAttribute('text-anchor', TEXT_ANCHOR_ATTR[textAlign]);
    if (letterSpacing) node.setAttribute('letter-spacing', String(letterSpacing));
    const lines = text.split('\n');
    if (lines.length === 1) {
      node.textContent = text;
    } else {
      // Mirrors renderTextContent: one tspan per line anchored at x=0.
      lines.forEach((line, i) => {
        const tspan = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
        tspan.setAttribute('x', '0');
        if (i > 0) tspan.setAttribute('dy', String(lineHeight * fontSize));
        tspan.textContent = line || ' ';
        node.appendChild(tspan);
      });
    }
    svg.appendChild(node);
    const box = node.getBBox();
    svg.removeChild(node);
    const result = { x: box.x, y: box.y, width: box.width, height: box.height };
    textBBoxCache.set(key, result);
    return result;
  } catch {
    return { x: 0, y: -fontSize, width: text.length * fontSize * 0.6, height: fontSize * 1.2 };
  }
}

// ─── Bounding boxes ────────────────────────────────────────────────────────────

import { getShapeDef } from './registry/shapeRegistry';

export function shapeBBox(shape: VectorShape): BBox {
  const def = getShapeDef(shape.type);
  if (def) {
    return def.getBBox(shape, {
      measurePathBBox,
      measureTextBBox,
      unionBBox,
    });
  }
  return { x: 0, y: 0, width: 0, height: 0 };
}

export function unionBBox(boxes: BBox[]): BBox {
  if (boxes.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/** Bounding box of every visible shape (the "page" content). Null when empty. */
export function contentBBox(shapes: VectorShape[]): BBox | null {
  const visible = shapes.filter((s) => s.visible);
  if (visible.length === 0) return null;
  return unionBBox(visible.map(shapeBBox));
}

export function bboxesIntersect(a: BBox, b: BBox): boolean {
  return (
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  );
}

export function pointInBBox(px: number, py: number, box: BBox, slack = 0): boolean {
  return (
    px >= box.x - slack &&
    px <= box.x + box.width + slack &&
    py >= box.y - slack &&
    py <= box.y + box.height + slack
  );
}

// ─── Tree navigation (drill-in selection, drag-to-reparent) ────────────────────

/**
 * Chain of shapes containing `point`, outermost → innermost. At each level the
 * topmost (highest z) visible, unlocked shape under the point is taken, then we
 * descend into its children. Used by drill-in selection.
 */
export function hitPath(shapes: VectorShape[], px: number, py: number, slack = 0): VectorShape[] {
  for (let i = shapes.length - 1; i >= 0; i -= 1) {
    const shape = shapes[i];
    if (!shape.visible || shape.locked) continue;
    const reach = Math.max(slack, shape.type === 'line' || shape.type === 'path' ? shape.strokeWidth / 2 : 0);
    if (!pointInBBox(px, py, shapeBBox(shape), reach)) continue;
    const children = shapeChildren(shape);
    if (children) {
      const deeper = hitPath(children, px, py, slack);
      return [shape, ...deeper];
    }
    return [shape];
  }
  return [];
}

/**
 * Deepest frame containing `point`, skipping the `exclude` ids and their
 * subtrees (so a dragged shape never lands inside itself). The drop target.
 */
export function findDropFrame(
  shapes: VectorShape[],
  px: number,
  py: number,
  exclude: ReadonlySet<string>
): FrameShape | null {
  let found: FrameShape | null = null;
  const walk = (list: VectorShape[]) => {
    for (const shape of list) {
      if (exclude.has(shape.id) || !shape.visible) continue;
      if (shape.type === 'frame' && pointInBBox(px, py, shapeBBox(shape))) {
        found = shape;
      }
      const children = shapeChildren(shape);
      if (children) walk(children);
    }
  };
  walk(shapes);
  return found;
}

/** Parent id of `id`: a container id, `null` if top-level, `undefined` if absent. */
export function parentIdOf(
  shapes: VectorShape[],
  id: string,
  parent: string | null = null
): string | null | undefined {
  for (const shape of shapes) {
    if (shape.id === id) return parent;
    const children = shapeChildren(shape);
    if (children) {
      const result = parentIdOf(children, id, shape.id);
      if (result !== undefined) return result;
    }
  }
  return undefined;
}

// ─── Shape transforms ──────────────────────────────────────────────────────────

export function translateShape<T extends VectorShape>(shape: T, dx: number, dy: number): T {
  switch (shape.type) {
    case 'rect':
    case 'ellipse':
    case 'text':
    case 'instance':
      return { ...shape, x: shape.x + dx, y: shape.y + dy };
    case 'line':
      return {
        ...shape,
        x1: shape.x1 + dx,
        y1: shape.y1 + dy,
        x2: shape.x2 + dx,
        y2: shape.y2 + dy,
      };
    case 'path': {
      // Paths are translated by rewriting absolute coordinates in the data.
      return { ...shape, d: translatePathData(shape.d, dx, dy) };
    }
    case 'group':
      return { ...shape, children: shape.children.map((c) => translateShape(c, dx, dy)) };
    case 'frame':
      return {
        ...shape,
        x: shape.x + dx,
        y: shape.y + dy,
        children: shape.children.map((c) => translateShape(c, dx, dy)),
      };
  }
}

/**
 * Scale + reposition a shape so its bbox maps from `from` to `to`.
 * Used by the resize handles (works for multi-selection too).
 */
export function fitShapeToBBox<T extends VectorShape>(shape: T, from: BBox, to: BBox): T {
  const sx = from.width === 0 ? 1 : to.width / from.width;
  const sy = from.height === 0 ? 1 : to.height / from.height;
  const mapX = (x: number) => to.x + (x - from.x) * sx;
  const mapY = (y: number) => to.y + (y - from.y) * sy;
  switch (shape.type) {
    case 'rect':
      return {
        ...shape,
        x: mapX(shape.x),
        y: mapY(shape.y),
        width: shape.width * sx,
        height: shape.height * sy,
      };
    case 'ellipse':
    case 'instance':
      return {
        ...shape,
        x: mapX(shape.x),
        y: mapY(shape.y),
        width: shape.width * sx,
        height: shape.height * sy,
      };
    case 'line':
      return {
        ...shape,
        x1: mapX(shape.x1),
        y1: mapY(shape.y1),
        x2: mapX(shape.x2),
        y2: mapY(shape.y2),
      };
    case 'text': {
      const box = shapeBBox(shape);
      return {
        ...shape,
        x: mapX(shape.x),
        y: mapY(shape.y),
        fontSize: Math.max(1, shape.fontSize * (box.height === 0 ? 1 : sy)),
      };
    }
    case 'path':
      return { ...shape, d: scalePathData(shape.d, from, sx, sy, to) };
    case 'group':
      return { ...shape, children: shape.children.map((c) => fitShapeToBBox(c, from, to)) };
    case 'frame':
      return {
        ...shape,
        x: mapX(shape.x),
        y: mapY(shape.y),
        width: shape.width * sx,
        height: shape.height * sy,
        children: shape.children.map((c) => fitShapeToBBox(c, from, to)),
      };
  }
}

// ─── Shape generators (polygon, star, freehand) ───────────────────────────────

/** Path data for a regular polygon inscribed in `box`. */
export function polygonPathData(box: BBox, sides: number): string {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rx = box.width / 2;
  const ry = box.height / 2;
  const points: string[] = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
    points.push(`${formatNumber(cx + rx * Math.cos(angle))} ${formatNumber(cy + ry * Math.sin(angle))}`);
  }
  return `M${points.join(' L')}Z`;
}

/** Path data for a star inscribed in `box` (alternating outer/inner radius). */
export function starPathData(box: BBox, branches: number, innerRatio: number): string {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const rx = box.width / 2;
  const ry = box.height / 2;
  const points: string[] = [];
  for (let i = 0; i < branches * 2; i += 1) {
    const ratio = i % 2 === 0 ? 1 : innerRatio;
    const angle = -Math.PI / 2 + (i * Math.PI) / branches;
    points.push(
      `${formatNumber(cx + rx * ratio * Math.cos(angle))} ${formatNumber(cy + ry * ratio * Math.sin(angle))}`
    );
  }
  return `M${points.join(' L')}Z`;
}

/** Cubic path data through pen anchors; mirrored handles give smooth curves. */
export function penNodesToPathData(nodes: PenNode[], close: boolean): string {
  if (nodes.length === 0) return '';
  const fmt = formatNumber;
  let d = `M${fmt(nodes[0].x)} ${fmt(nodes[0].y)}`;
  const segment = (a: PenNode, b: PenNode) => {
    const aOut = a.hx !== undefined && a.hy !== undefined ? { x: a.hx, y: a.hy } : null;
    // The incoming handle mirrors b's outgoing handle around b.
    const bIn =
      b.hx !== undefined && b.hy !== undefined ? { x: 2 * b.x - b.hx, y: 2 * b.y - b.hy } : null;
    if (!aOut && !bIn) return ` L${fmt(b.x)} ${fmt(b.y)}`;
    const c1 = aOut ?? { x: a.x, y: a.y };
    const c2 = bIn ?? { x: b.x, y: b.y };
    return ` C${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(b.x)} ${fmt(b.y)}`;
  };
  for (let i = 1; i < nodes.length; i += 1) d += segment(nodes[i - 1], nodes[i]);
  if (close && nodes.length > 2) d += `${segment(nodes[nodes.length - 1], nodes[0])}Z`;
  return d;
}

/** Polyline path data through freehand points. */
export function pointsToPathData(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  const [first, ...rest] = points;
  let d = `M${formatNumber(first.x)} ${formatNumber(first.y)}`;
  for (const p of rest) d += ` L${formatNumber(p.x)} ${formatNumber(p.y)}`;
  return d;
}

/** Mirror a shape across the center of `around` (h = horizontal flip, v = vertical). */
export function flipShape<T extends VectorShape>(shape: T, axis: 'h' | 'v', around: BBox): T {
  const cx = around.x + around.width / 2;
  const cy = around.y + around.height / 2;
  const mx = (x: number) => 2 * cx - x;
  const my = (y: number) => 2 * cy - y;
  switch (shape.type) {
    case 'rect':
    case 'ellipse':
    case 'instance':
      return axis === 'h' ? { ...shape, x: mx(shape.x + shape.width) } : { ...shape, y: my(shape.y + shape.height) };
    case 'line':
      return axis === 'h'
        ? { ...shape, x1: mx(shape.x1), x2: mx(shape.x2) }
        : { ...shape, y1: my(shape.y1), y2: my(shape.y2) };
    case 'text': {
      // Mirror the bounding box position; the glyphs themselves stay readable.
      const box = shapeBBox(shape);
      return axis === 'h'
        ? { ...shape, x: shape.x + (mx(box.x + box.width) - box.x) }
        : { ...shape, y: shape.y + (my(box.y + box.height) - box.y) };
    }
    case 'path':
      return {
        ...shape,
        d: rewritePath(
          shape.d,
          axis === 'h' ? (x, rel) => (rel ? -x : mx(x)) : (x) => x,
          axis === 'v' ? (y, rel) => (rel ? -y : my(y)) : (y) => y
        ),
      };
    case 'group':
      return { ...shape, children: shape.children.map((c) => flipShape(c, axis, around)) };
    case 'frame':
      return {
        ...shape,
        ...(axis === 'h' ? { x: mx(shape.x + shape.width) } : { y: my(shape.y + shape.height) }),
        children: shape.children.map((c) => flipShape(c, axis, around)),
      };
  }
}

// ─── Path data rewriting (absolute commands only for scaling) ─────────────────

const PATH_TOKEN_RE = /([a-zA-Z])|(-?\d*\.?\d+(?:e[-+]?\d+)?)/g;

interface PathToken {
  cmd?: string;
  num?: number;
}

function tokenizePath(d: string): PathToken[] {
  const tokens: PathToken[] = [];
  let match: RegExpExecArray | null;
  PATH_TOKEN_RE.lastIndex = 0;
  while ((match = PATH_TOKEN_RE.exec(d)) !== null) {
    if (match[1]) tokens.push({ cmd: match[1] });
    else tokens.push({ num: parseFloat(match[2]) });
  }
  return tokens;
}

/** How each command's numeric arguments map to axes. x = x-coord, y = y-coord, n = scalar. */
const CMD_AXES: Record<string, string> = {
  M: 'xy',
  L: 'xy',
  H: 'x',
  V: 'y',
  C: 'xyxyxy',
  S: 'xyxy',
  Q: 'xyxy',
  T: 'xy',
  A: 'nnnnnxy',
  Z: '',
};

function rewritePath(
  d: string,
  fx: (x: number, relative: boolean) => number,
  fy: (y: number, relative: boolean) => number
): string {
  const tokens = tokenizePath(d);
  const out: string[] = [];
  let cmd = '';
  let axes = '';
  let argIndex = 0;
  for (const token of tokens) {
    if (token.cmd) {
      cmd = token.cmd;
      axes = CMD_AXES[cmd.toUpperCase()] ?? '';
      argIndex = 0;
      out.push(cmd);
      continue;
    }
    const relative = cmd === cmd.toLowerCase() && cmd !== '';
    const axis = axes.length === 0 ? 'n' : axes[argIndex % axes.length];
    const value = token.num as number;
    let mapped = value;
    if (axis === 'x') mapped = fx(value, relative);
    else if (axis === 'y') mapped = fy(value, relative);
    out.push(formatNumber(mapped));
    argIndex += 1;
  }
  return out.join(' ').replace(/([a-zA-Z]) /g, '$1');
}

export function translatePathData(d: string, dx: number, dy: number): string {
  return rewritePath(
    d,
    (x, rel) => (rel ? x : x + dx),
    (y, rel) => (rel ? y : y + dy)
  );
}

function scalePathData(d: string, from: BBox, sx: number, sy: number, to: BBox): string {
  return rewritePath(
    d,
    (x, rel) => (rel ? x * sx : to.x + (x - from.x) * sx),
    (y, rel) => (rel ? y * sy : to.y + (y - from.y) * sy)
  );
}

export function formatNumber(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}
