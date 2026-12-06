/**
 * Vector Studio — SVG serialization & parsing.
 *
 * The dev-mode code panel edits real SVG markup. Serialization keeps the
 * output human-friendly (one element per line, minimal attributes), and the
 * parser accepts any SVG fragment whose elements are rect / ellipse / circle /
 * line / path / text (optionally wrapped in <svg> / <g>).
 */

import { findComponentMaster, resolveInstance } from './components';
import { contentBBox, formatNumber as fmt } from './geometry';
import {
  dashArray,
  linearGradientCoords,
  makeShapeId,
  shapeDefaults,
  type GradientFill,
  type ShadowEffect,
  type StrokeDash,
  type VectorDocument,
  type VectorShape,
} from './types';

// ─── Serialization ─────────────────────────────────────────────────────────────

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rotationAttr(shape: VectorShape, cx: number, cy: number): string {
  if (!shape.rotation) return '';
  return ` transform="rotate(${fmt(shape.rotation)} ${fmt(cx)} ${fmt(cy)})"`;
}

function paintAttrs(shape: VectorShape): string {
  const parts: string[] = [];
  const fill = shape.gradient ? `url(#grad-${shape.id})` : shape.fill;
  parts.push(`fill="${escapeXml(fill)}"`);
  if (shape.stroke && shape.stroke !== 'none') {
    parts.push(`stroke="${escapeXml(shape.stroke)}"`);
    parts.push(`stroke-width="${fmt(shape.strokeWidth)}"`);
    const dasharray = dashArray(shape.dash, shape.strokeWidth);
    if (dasharray) parts.push(`stroke-dasharray="${dasharray}"`);
  }
  if (shape.opacity !== 1) parts.push(`opacity="${fmt(shape.opacity)}"`);
  if (shape.shadow || shape.blur) parts.push(`filter="url(#fx-${shape.id})"`);
  return parts.join(' ');
}

/** filter="" attribute for effect-bearing containers (line/group/frame). */
function filterAttr(shape: VectorShape): string {
  return shape.shadow || shape.blur ? ` filter="url(#fx-${shape.id})"` : '';
}

// ─── Defs (gradients, effect filters) ───────────────────────────────────────────

function gradientDefSvg(id: string, gradient: GradientFill): string {
  const stops = gradient.stops
    .map((s) => `<stop offset="${fmt(s.offset)}" stop-color="${escapeXml(s.color)}" />`)
    .join('');
  if (gradient.type === 'radial') {
    return `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5">${stops}</radialGradient>`;
  }
  const c = linearGradientCoords(gradient.angle);
  return `<linearGradient id="${id}" data-angle="${fmt(gradient.angle)}" x1="${fmt(c.x1)}" y1="${fmt(c.y1)}" x2="${fmt(c.x2)}" y2="${fmt(c.y2)}">${stops}</linearGradient>`;
}

function filterDefSvg(id: string, shadow: ShadowEffect | undefined, blur: number | undefined): string {
  const parts: string[] = [];
  if (blur) parts.push(`<feGaussianBlur stdDeviation="${fmt(blur)}" />`);
  if (shadow) {
    parts.push(
      `<feDropShadow dx="${fmt(shadow.x)}" dy="${fmt(shadow.y)}" stdDeviation="${fmt(shadow.blur / 2)}" flood-color="${escapeXml(shadow.color)}" />`
    );
  }
  return `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%">${parts.join('')}</filter>`;
}

/**
 * Collect the <defs> entries a shape tree needs (deduped by id — instances can
 * repeat their master's defs). Instances resolve against `allShapes`.
 */
function collectDefs(shape: VectorShape, allShapes: VectorShape[], defs: Map<string, string>) {
  let target: VectorShape = shape;
  if (shape.type === 'instance') {
    const master = findComponentMaster(allShapes, shape.componentId);
    if (!master) return;
    target = resolveInstance(shape, master);
  }
  if (target.gradient) {
    const id = `grad-${target.id}`;
    if (!defs.has(id)) defs.set(id, gradientDefSvg(id, target.gradient));
  }
  if (target.shadow || target.blur) {
    const id = `fx-${target.id}`;
    if (!defs.has(id)) defs.set(id, filterDefSvg(id, target.shadow, target.blur));
  }
  if (target.type === 'group' || target.type === 'frame') {
    for (const child of target.children) collectDefs(child, allShapes, defs);
  }
}

/** `<defs>` block for a list of shapes, or '' when nothing needs one. */
export function defsBlock(shapes: VectorShape[], allShapes: VectorShape[]): string {
  const defs = new Map<string, string>();
  for (const shape of shapes) collectDefs(shape, allShapes, defs);
  if (defs.size === 0) return '';
  return `<defs>${[...defs.values()].join('')}</defs>`;
}

export function shapeToSvg(shape: VectorShape, withIds = false, allShapes: VectorShape[] = []): string {
  const name = `${withIds ? ` id="${escapeXml(shape.id)}"` : ''} data-name="${escapeXml(shape.name)}"`;
  switch (shape.type) {
    case 'rect': {
      const rx = shape.rx ? ` rx="${fmt(shape.rx)}"` : '';
      const rot = rotationAttr(shape, shape.x + shape.width / 2, shape.y + shape.height / 2);
      return `<rect${name} x="${fmt(shape.x)}" y="${fmt(shape.y)}" width="${fmt(shape.width)}" height="${fmt(shape.height)}"${rx} ${paintAttrs(shape)}${rot} />`;
    }
    case 'ellipse': {
      const cx = shape.x + shape.width / 2;
      const cy = shape.y + shape.height / 2;
      const rot = rotationAttr(shape, cx, cy);
      return `<ellipse${name} cx="${fmt(cx)}" cy="${fmt(cy)}" rx="${fmt(shape.width / 2)}" ry="${fmt(shape.height / 2)}" ${paintAttrs(shape)}${rot} />`;
    }
    case 'line': {
      const stroke = shape.stroke === 'none' ? shape.fill : shape.stroke;
      const rot = rotationAttr(
        shape,
        (shape.x1 + shape.x2) / 2,
        (shape.y1 + shape.y2) / 2
      );
      const opacity = shape.opacity !== 1 ? ` opacity="${fmt(shape.opacity)}"` : '';
      const arrow = shape.arrow ? ' data-arrow="1"' : '';
      const dasharray = dashArray(shape.dash, shape.strokeWidth);
      const dashAttr = dasharray ? ` stroke-dasharray="${dasharray}"` : '';
      const line = `<line${name}${arrow} x1="${fmt(shape.x1)}" y1="${fmt(shape.y1)}" x2="${fmt(shape.x2)}" y2="${fmt(shape.y2)}" stroke="${escapeXml(stroke)}" stroke-width="${fmt(shape.strokeWidth)}"${dashAttr}${opacity}${filterAttr(shape)}${rot} />`;
      if (!shape.arrow) return line;
      // Standalone arrowhead so exports look right outside Grove; the parser
      // skips it (data-grove="arrowhead") since data-arrow already encodes it.
      const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
      const size = Math.max(8, shape.strokeWidth * 3.5);
      const wing = (offset: number) =>
        `${fmt(shape.x2 - size * Math.cos(angle + offset))} ${fmt(shape.y2 - size * Math.sin(angle + offset))}`;
      const head = `<path data-grove="arrowhead" d="M${wing(Math.PI / 7)} L${fmt(shape.x2)} ${fmt(shape.y2)} L${wing(-Math.PI / 7)}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${fmt(shape.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"${opacity} />`;
      return `${line}\n${head}`;
    }
    case 'path':
      return `<path${name} d="${escapeXml(shape.d)}" ${paintAttrs(shape)}${shape.rotation ? rotationAttrForPath(shape) : ''} />`;
    case 'text': {
      const rot = rotationAttr(shape, shape.x, shape.y);
      const anchor =
        shape.textAlign === 'center'
          ? ' text-anchor="middle"'
          : shape.textAlign === 'right'
            ? ' text-anchor="end"'
            : '';
      const spacing = shape.letterSpacing ? ` letter-spacing="${fmt(shape.letterSpacing)}"` : '';
      const lineHeightAttr = shape.lineHeight ? ` data-line-height="${fmt(shape.lineHeight)}"` : '';
      const lines = shape.text.split('\n');
      const content =
        lines.length === 1
          ? escapeXml(shape.text)
          : lines
              .map(
                (line, i) =>
                  `<tspan x="${fmt(shape.x)}" dy="${i === 0 ? 0 : fmt((shape.lineHeight ?? 1.2) * shape.fontSize)}">${escapeXml(line || ' ')}</tspan>`
              )
              .join('');
      return `<text${name} x="${fmt(shape.x)}" y="${fmt(shape.y)}" font-size="${fmt(shape.fontSize)}" font-family="${escapeXml(shape.fontFamily)}" font-weight="${shape.fontWeight}"${anchor}${spacing}${lineHeightAttr} ${paintAttrs(shape)}${rot}>${content}</text>`;
    }
    case 'group': {
      // Note: the dev-mode parser flattens <g>, so a code round-trip dissolves groups.
      const opacity = shape.opacity !== 1 ? ` opacity="${fmt(shape.opacity)}"` : '';
      const children = shape.children.map((c) => `  ${shapeToSvg(c, withIds, allShapes)}`).join('\n');
      return `<g${name}${opacity}${filterAttr(shape)}>\n${children}\n</g>`;
    }
    case 'frame': {
      const opacity = shape.opacity !== 1 ? ` opacity="${fmt(shape.opacity)}"` : '';
      const rx = shape.rx ? ` rx="${fmt(shape.rx)}"` : '';
      // The frame's filter lives on the outer <g> (matches canvas rendering);
      // strip it from the bg rect so it is not applied twice.
      const bg = `<rect x="${fmt(shape.x)}" y="${fmt(shape.y)}" width="${fmt(shape.width)}" height="${fmt(shape.height)}"${rx} ${paintAttrs({ ...shape, shadow: undefined, blur: undefined })} />`;
      const children = shape.children.map((c) => `  ${shapeToSvg(c, withIds, allShapes)}`).join('\n');
      return `<g${name}${opacity}${filterAttr(shape)}>\n  ${bg}\n${children}\n</g>`;
    }
    case 'instance': {
      // Exported/dev-mode markup flattens the instance to its resolved content
      // (Figma does the same on export) — the parser reads it back as a group.
      const master = findComponentMaster(allShapes, shape.componentId);
      if (!master) return `<g${name} />`;
      return shapeToSvg(resolveInstance(shape, master), withIds, allShapes);
    }
  }
}

function rotationAttrForPath(shape: VectorShape & { type: 'path' }): string {
  // Rotation center for paths is recomputed at render time; serialize around 0,0
  // only when explicitly rotated (rare — keeps markup clean otherwise).
  return ` transform="rotate(${fmt(shape.rotation)})"`;
}

export function documentToSvg(doc: VectorDocument, shapes?: VectorShape[], withIds = false): string {
  const list = shapes ?? doc.shapes;
  const body = list
    .filter((s) => s.visible)
    .map((s) => `  ${shapeToSvg(s, withIds, doc.shapes)}`)
    .join('\n');
  // The canvas is infinite, so the export crops to the content bounding box
  // (with a small margin) rather than a fixed artboard.
  const box = contentBBox(list) ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const margin = 8;
  const x = fmt(box.x - margin);
  const y = fmt(box.y - margin);
  const w = fmt(box.width + margin * 2);
  const h = fmt(box.height + margin * 2);
  const hasBg = doc.background && doc.background !== 'transparent' && doc.background !== 'none';
  const bg = hasBg
    ? `\n  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${escapeXml(doc.background)}" data-grove="background" />`
    : '';
  const defs = defsBlock(list.filter((s) => s.visible), doc.shapes);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${defs ? `\n  ${defs}` : ''}${bg}`,
    body,
    `</svg>`,
  ].join('\n');
}

/** Markup for the code panel: a fragment when editing a selection. */
export function shapesToFragment(shapes: VectorShape[], withIds = false, allShapes?: VectorShape[]): string {
  const defs = defsBlock(shapes, allShapes ?? shapes);
  const body = shapes.map((s) => shapeToSvg(s, withIds, allShapes ?? shapes)).join('\n');
  return defs ? `${defs}\n${body}` : body;
}

// ─── Parsing ───────────────────────────────────────────────────────────────────

export interface ParseResult {
  shapes: VectorShape[];
  /** Present when the code included an <svg> root with dimensions. */
  width?: number;
  height?: number;
  background?: string;
  errors: string[];
}

function num(el: Element, attr: string, fallback = 0): number {
  const raw = el.getAttribute(attr);
  if (raw === null) return fallback;
  const value = parseFloat(raw);
  return Number.isFinite(value) ? value : fallback;
}

function parseRotation(el: Element): number {
  const transform = el.getAttribute('transform');
  if (!transform) return 0;
  const match = /rotate\(\s*(-?\d*\.?\d+)/.exec(transform);
  return match ? parseFloat(match[1]) : 0;
}

/** Gradients and effect filters found in the parsed markup, keyed by id. */
interface ParsedDefs {
  gradients: Map<string, GradientFill>;
  filters: Map<string, { shadow?: ShadowEffect; blur?: number }>;
}

function parseDefs(root: Element): ParsedDefs {
  const gradients = new Map<string, GradientFill>();
  const filters = new Map<string, { shadow?: ShadowEffect; blur?: number }>();
  for (const el of Array.from(root.querySelectorAll('linearGradient, radialGradient'))) {
    const id = el.getAttribute('id');
    if (!id) continue;
    const stops = Array.from(el.querySelectorAll('stop')).map((stop) => {
      const rawOffset = stop.getAttribute('offset') ?? '0';
      const offset = rawOffset.endsWith('%') ? parseFloat(rawOffset) / 100 : parseFloat(rawOffset);
      return {
        offset: Number.isFinite(offset) ? Math.min(1, Math.max(0, offset)) : 0,
        color: stop.getAttribute('stop-color') ?? '#888888',
      };
    });
    if (stops.length < 2) continue;
    if (el.tagName.toLowerCase() === 'radialgradient') {
      gradients.set(id, { type: 'radial', angle: 0, stops });
    } else {
      const dataAngle = parseFloat(el.getAttribute('data-angle') ?? '');
      const angle = Number.isFinite(dataAngle)
        ? dataAngle
        : (Math.atan2(num(el, 'y2', 0) - num(el, 'y1', 0), num(el, 'x2', 1) - num(el, 'x1', 0)) * 180) / Math.PI;
      gradients.set(id, { type: 'linear', angle: Math.round(angle * 100) / 100, stops });
    }
  }
  for (const el of Array.from(root.querySelectorAll('filter'))) {
    const id = el.getAttribute('id');
    if (!id) continue;
    const entry: { shadow?: ShadowEffect; blur?: number } = {};
    const blurEl = el.querySelector('feGaussianBlur');
    if (blurEl) {
      const blur = parseFloat(blurEl.getAttribute('stdDeviation') ?? '');
      if (Number.isFinite(blur) && blur > 0) entry.blur = blur;
    }
    const shadowEl = el.querySelector('feDropShadow');
    if (shadowEl) {
      entry.shadow = {
        x: num(shadowEl, 'dx', 0),
        y: num(shadowEl, 'dy', 4),
        blur: num(shadowEl, 'stdDeviation', 4) * 2,
        color: shadowEl.getAttribute('flood-color') ?? 'rgba(0,0,0,0.5)',
      };
    }
    if (entry.shadow || entry.blur) filters.set(id, entry);
  }
  return { gradients, filters };
}

const URL_REF_RE = /^url\(#([^)]+)\)$/;

function basePropsFrom(el: Element, index: number, fallbackName: string, defs: ParsedDefs) {
  const defaults = shapeDefaults();
  const stroke = el.getAttribute('stroke') ?? defaults.stroke;
  const rawFill = el.getAttribute('fill') ?? defaults.fill;
  const gradientRef = URL_REF_RE.exec(rawFill);
  const gradient = gradientRef ? defs.gradients.get(gradientRef[1]) : undefined;
  const filterRef = URL_REF_RE.exec(el.getAttribute('filter') ?? '');
  const effects = filterRef ? defs.filters.get(filterRef[1]) : undefined;
  const strokeWidth = num(el, 'stroke-width', stroke === 'none' ? defaults.strokeWidth : 1);
  const dasharrayAttr = el.getAttribute('stroke-dasharray');
  const firstDash = dasharrayAttr ? parseFloat(dasharrayAttr) : NaN;
  return {
    // Keep the id when present so callers can match elements back to existing
    // shapes (agent edit-by-id); parseSvgCode dedupes collisions afterwards.
    id: el.getAttribute('id') || makeShapeId(),
    name: el.getAttribute('data-name') || el.getAttribute('id') || `${fallbackName} ${index + 1}`,
    visible: el.getAttribute('display') !== 'none',
    locked: false,
    // A gradient fill keeps the first stop as the solid fallback color.
    fill: gradient ? gradient.stops[0].color : rawFill,
    gradient: gradient ? { ...gradient, stops: gradient.stops.map((s) => ({ ...s })) } : undefined,
    stroke,
    strokeWidth,
    dash: Number.isFinite(firstDash)
      ? ((firstDash < Math.max(1, strokeWidth) ? 'dotted' : 'dashed') as StrokeDash)
      : undefined,
    opacity: num(el, 'opacity', 1),
    rotation: parseRotation(el),
    shadow: effects?.shadow,
    blur: effects?.blur,
  };
}

function parseElement(el: Element, index: number, defs: ParsedDefs): VectorShape | null {
  switch (el.tagName.toLowerCase()) {
    case 'rect': {
      if (el.getAttribute('data-grove') === 'background') return null;
      return {
        ...basePropsFrom(el, index, 'Rectangle', defs),
        type: 'rect',
        x: num(el, 'x'),
        y: num(el, 'y'),
        width: num(el, 'width'),
        height: num(el, 'height'),
        rx: num(el, 'rx'),
      };
    }
    case 'ellipse': {
      const rx = num(el, 'rx');
      const ry = num(el, 'ry');
      return {
        ...basePropsFrom(el, index, 'Ellipse', defs),
        type: 'ellipse',
        x: num(el, 'cx') - rx,
        y: num(el, 'cy') - ry,
        width: rx * 2,
        height: ry * 2,
      };
    }
    case 'circle': {
      const r = num(el, 'r');
      return {
        ...basePropsFrom(el, index, 'Cercle', defs),
        type: 'ellipse',
        x: num(el, 'cx') - r,
        y: num(el, 'cy') - r,
        width: r * 2,
        height: r * 2,
      };
    }
    case 'line': {
      const base = basePropsFrom(el, index, 'Ligne', defs);
      return {
        ...base,
        stroke: el.getAttribute('stroke') ?? '#94a3b8',
        strokeWidth: num(el, 'stroke-width', 2),
        fill: 'none',
        type: 'line',
        arrow: el.getAttribute('data-arrow') === '1' || undefined,
        x1: num(el, 'x1'),
        y1: num(el, 'y1'),
        x2: num(el, 'x2'),
        y2: num(el, 'y2'),
      };
    }
    case 'path': {
      // Arrowheads are derived from their line's data-arrow flag.
      if (el.getAttribute('data-grove') === 'arrowhead') return null;
      const d = el.getAttribute('d');
      if (!d) return null;
      return { ...basePropsFrom(el, index, 'Tracé', defs), type: 'path', d };
    }
    case 'text': {
      // Multi-line text round-trips as one tspan per line.
      const tspans = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'tspan');
      const text =
        tspans.length > 0
          ? tspans.map((t) => (t.textContent === ' ' ? '' : (t.textContent ?? ''))).join('\n')
          : (el.textContent ?? '');
      const anchor = el.getAttribute('text-anchor');
      const lineHeight = parseFloat(el.getAttribute('data-line-height') ?? '');
      const letterSpacing = parseFloat(el.getAttribute('letter-spacing') ?? '');
      return {
        ...basePropsFrom(el, index, 'Texte', defs),
        type: 'text',
        x: num(el, 'x'),
        y: num(el, 'y'),
        text,
        fontSize: num(el, 'font-size', 24),
        fontFamily: el.getAttribute('font-family') ?? 'Geist, sans-serif',
        fontWeight: num(el, 'font-weight', 400),
        textAlign: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : undefined,
        lineHeight: Number.isFinite(lineHeight) ? lineHeight : undefined,
        letterSpacing: Number.isFinite(letterSpacing) ? letterSpacing : undefined,
      };
    }
    default:
      return null;
  }
}

const SUPPORTED_TAGS = new Set(['rect', 'ellipse', 'circle', 'line', 'path', 'text']);

function collectShapeElements(root: Element, out: Element[]) {
  for (const child of Array.from(root.children)) {
    const tag = child.tagName.toLowerCase();
    if (tag === 'g' || tag === 'svg') {
      collectShapeElements(child, out);
    } else if (SUPPORTED_TAGS.has(tag)) {
      out.push(child);
    } else if (tag !== 'defs' && tag !== 'style' && tag !== 'title' && tag !== 'desc') {
      out.push(child); // unsupported — reported as an error by the caller
    }
  }
}

export function parseSvgCode(code: string): ParseResult {
  const errors: string[] = [];
  const trimmed = code.trim();
  if (!trimmed) return { shapes: [], errors: [] };

  const wrapped = trimmed.startsWith('<svg')
    ? trimmed
    : `<svg xmlns="http://www.w3.org/2000/svg">${trimmed}</svg>`;

  const parsed = new DOMParser().parseFromString(wrapped, 'image/svg+xml');
  const parseError = parsed.querySelector('parsererror');
  if (parseError) {
    const detail = parseError.textContent?.split('\n')[0]?.trim() ?? 'XML invalide';
    return { shapes: [], errors: [`Erreur de syntaxe SVG : ${detail}`] };
  }

  const root = parsed.documentElement;
  const defs = parseDefs(root);
  const elements: Element[] = [];
  collectShapeElements(root, elements);

  const shapes: VectorShape[] = [];
  const seenIds = new Set<string>();
  elements.forEach((el, index) => {
    const tag = el.tagName.toLowerCase();
    if (!SUPPORTED_TAGS.has(tag)) {
      errors.push(`Élément <${tag}> non supporté (rect, ellipse, circle, line, path, text).`);
      return;
    }
    const shape = parseElement(el, index, defs);
    if (shape) {
      shapes.push(seenIds.has(shape.id) ? { ...shape, id: makeShapeId() } : shape);
      seenIds.add(shape.id);
    }
  });

  const result: ParseResult = { shapes, errors };
  if (trimmed.startsWith('<svg')) {
    const width = parseFloat(root.getAttribute('width') ?? '');
    const height = parseFloat(root.getAttribute('height') ?? '');
    if (Number.isFinite(width)) result.width = width;
    if (Number.isFinite(height)) result.height = height;
    const bg = root.querySelector('rect[data-grove="background"]');
    if (bg) result.background = bg.getAttribute('fill') ?? undefined;
  }
  return result;
}
