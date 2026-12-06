/**
 * Vector Studio — data model.
 *
 * Every shape lives in canvas (artboard) coordinates. The model is kept
 * deliberately close to SVG semantics so the dev-mode code panel can
 * round-trip shapes to/from SVG markup without loss.
 */

import type { DesignTokens } from './designTokens';

export type VectorTool =
  | 'select'
  | 'frame'
  | 'rect'
  | 'ellipse'
  | 'polygon'
  | 'star'
  | 'line'
  | 'arrow'
  | 'pen'
  | 'pencil'
  | 'text'
  | 'pan';

export type ShapeType = 'rect' | 'ellipse' | 'line' | 'path' | 'text' | 'group' | 'frame' | 'instance';

export interface GradientStop {
  /** 0..1 position along the gradient axis. */
  offset: number;
  color: string;
}

/** Gradient fill; when present it takes priority over the solid `fill`. */
export interface GradientFill {
  type: 'linear' | 'radial';
  /** Linear only: direction in degrees (0 = left→right, 90 = top→bottom). */
  angle: number;
  stops: GradientStop[];
}

export interface ShadowEffect {
  x: number;
  y: number;
  blur: number;
  color: string;
}

export type StrokeDash = 'dashed' | 'dotted';

export interface BaseShape {
  id: string;
  type: ShapeType;
  name: string;
  visible: boolean;
  locked: boolean;
  fill: string;
  /** Overrides `fill` when set (the solid fill is kept as fallback). */
  gradient?: GradientFill;
  stroke: string;
  strokeWidth: number;
  /** Dash pattern; undefined = solid stroke. */
  dash?: StrokeDash;
  opacity: number;
  /** Rotation in degrees around the shape's bounding-box center. */
  rotation: number;
  /** Drop shadow (Figma-style effect). */
  shadow?: ShadowEffect;
  /** Layer blur radius in px. */
  blur?: number;
  /** Marks a frame/group as a reusable component master (Figma-style). */
  isComponent?: boolean;
  /** Design-token binding for the solid fill (e.g. `zinc-900`). */
  fillToken?: string;
  /** Design-token binding for the stroke. */
  strokeToken?: string;
  /** Design-token binding for the shadow/blur effect preset. */
  effectToken?: string;
}

export interface RectShape extends BaseShape {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Corner radius. */
  rx: number;
}

export interface EllipseShape extends BaseShape {
  type: 'ellipse';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LineShape extends BaseShape {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Draw an arrowhead at the (x2, y2) end. */
  arrow?: boolean;
}

/** A pen-tool anchor: a point plus an optional symmetric bezier handle. */
export interface PenNode {
  x: number;
  y: number;
  /** Outgoing handle (toward the next segment), absolute coords. */
  hx?: number;
  hy?: number;
}

export interface PathShape extends BaseShape {
  type: 'path';
  d: string;
  /**
   * Editable anchor/handle structure, present only for paths drawn with the
   * pen tool — `d` is regenerated from this on every node/handle edit.
   * Freehand (pencil), polygon/star, and agent- or code-authored paths have
   * no `nodes` and stay `d`-only (view/export only, no node editing).
   */
  nodes?: PenNode[];
  closed?: boolean;
}

export type TextAlign = 'left' | 'center' | 'right';

export interface TextShape extends BaseShape {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  /** Multi-line alignment around the (x, y) anchor. Default 'left'. */
  textAlign?: TextAlign;
  /** Line height as a multiplier of fontSize. Default 1.2. */
  lineHeight?: number;
  /** Letter spacing in px. Default 0. */
  letterSpacing?: number;
  /** Design-token binding for the text style (e.g. `text-14`). */
  textStyleToken?: string;
}

export interface GroupShape extends BaseShape {
  type: 'group';
  children: VectorShape[];
}

export interface AutoLayout {
  direction: 'row' | 'column';
  gap: number;
  padding: number;
  /** Cross-axis alignment of children. */
  align: 'start' | 'center' | 'end';
}

/** Figma-style frame: a container with its own background that clips children. */
export interface FrameShape extends BaseShape {
  type: 'frame';
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  clip: boolean;
  children: VectorShape[];
  autoLayout?: AutoLayout;
}

/** A per-instance override of one property on a specific master descendant. */
export interface ShapeOverride {
  text?: string;
  fill?: string;
  visible?: boolean;
}

/**
 * Figma-style component instance: a live reference to a master frame/group
 * (a shape elsewhere in the same page with `isComponent: true`). Instances
 * carry no children of their own — their content is resolved at render time
 * from the master, scaled to (width, height), with `overrides` reapplied by
 * structural path (e.g. "0.2" = master.children[0].children[2]). See
 * `components.ts`. This makes master edits propagate for free: there is no
 * separate copy to keep in sync.
 */
export interface InstanceShape extends BaseShape {
  type: 'instance';
  x: number;
  y: number;
  width: number;
  height: number;
  componentId: string;
  overrides: Record<string, ShapeOverride>;
}

export type VectorShape =
  | RectShape
  | EllipseShape
  | LineShape
  | PathShape
  | TextShape
  | GroupShape
  | FrameShape
  | InstanceShape;

/** Containers whose children live in the same canvas coordinate space. */
export function shapeChildren(shape: VectorShape): VectorShape[] | null {
  return shape.type === 'group' || shape.type === 'frame' ? shape.children : null;
}

/** Deep copy with fresh ids (containers clone their children recursively). */
export function cloneShape<T extends VectorShape>(shape: T): T {
  if (shape.type === 'group' || shape.type === 'frame') {
    return { ...shape, id: makeShapeId(), children: shape.children.map(cloneShape) };
  }
  return { ...shape, id: makeShapeId() };
}

// ─── Deep-tree helpers (selection can reference nested shapes) ────────────────

/** Apply `fn` to every shape whose id is in `ids`, at any depth. */
export function updateShapesDeep(
  shapes: VectorShape[],
  ids: ReadonlySet<string>,
  fn: (shape: VectorShape) => VectorShape
): VectorShape[] {
  return shapes.map((s) => {
    if (ids.has(s.id)) return fn(s);
    const children = shapeChildren(s);
    if (children) return { ...s, children: updateShapesDeep(children, ids, fn) } as VectorShape;
    return s;
  });
}

/** Remove every shape whose id is in `ids`, at any depth. */
export function removeShapesDeep(shapes: VectorShape[], ids: ReadonlySet<string>): VectorShape[] {
  return shapes
    .filter((s) => !ids.has(s.id))
    .map((s) => {
      const children = shapeChildren(s);
      return children ? ({ ...s, children: removeShapesDeep(children, ids) } as VectorShape) : s;
    });
}

/** Flat list of the shapes whose ids are in `ids`, in tree order, at any depth. */
export function collectShapesDeep(shapes: VectorShape[], ids: ReadonlySet<string>): VectorShape[] {
  const out: VectorShape[] = [];
  const walk = (list: VectorShape[]) => {
    for (const s of list) {
      if (ids.has(s.id)) out.push(s);
      const children = shapeChildren(s);
      if (children) walk(children);
    }
  };
  walk(shapes);
  return out;
}

export interface VectorDocument {
  width: number;
  height: number;
  background: string;
  shapes: VectorShape[];
  /** Optional document token overrides; falls back to the Graphite & Zinc defaults. */
  tokens?: DesignTokens;
}

export interface Point {
  x: number;
  y: number;
}

export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

let idCounter = 0;
export function makeShapeId(): string {
  idCounter += 1;
  return `shape-${Date.now().toString(36)}-${idCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

export const DEFAULT_FILL = '#6366f1';
export const DEFAULT_STROKE = 'none';
export const DEFAULT_TEXT_FILL = '#e2e8f0';

/** Starter gradient built from the shape's current solid fill. */
export function defaultGradient(type: GradientFill['type'], fromColor: string): GradientFill {
  const base = /^#[0-9a-fA-F]{6}$/.test(fromColor) ? fromColor : DEFAULT_FILL;
  return {
    type,
    angle: 90,
    stops: [
      { offset: 0, color: base },
      { offset: 1, color: '#0ea5e9' },
    ],
  };
}

export function defaultShadow(): ShadowEffect {
  return { x: 0, y: 4, blur: 12, color: 'rgba(0,0,0,0.5)' };
}

/**
 * objectBoundingBox endpoints for a linear gradient at `angle` degrees
 * (0 = left→right, 90 = top→bottom), crossing the box center.
 */
export function linearGradientCoords(angle: number): { x1: number; y1: number; x2: number; y2: number } {
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) / 2;
  const dy = Math.sin(rad) / 2;
  return { x1: 0.5 - dx, y1: 0.5 - dy, x2: 0.5 + dx, y2: 0.5 + dy };
}

/** stroke-dasharray for a dash style at a given stroke width (undefined = solid). */
export function dashArray(dash: StrokeDash | undefined, strokeWidth: number): string | undefined {
  if (!dash) return undefined;
  const w = Math.max(1, strokeWidth);
  return dash === 'dashed' ? `${w * 3} ${w * 2}` : `0.1 ${w * 2}`;
}

export function shapeDefaults(): Omit<BaseShape, 'id' | 'type' | 'name'> {
  return {
    visible: true,
    locked: false,
    fill: DEFAULT_FILL,
    stroke: DEFAULT_STROKE,
    strokeWidth: 2,
    opacity: 1,
    rotation: 0,
  };
}

export function createDocument(): VectorDocument {
  // The canvas is infinite and transparent; width/height are only a fallback
  // export size used when the page is empty.
  return { width: 1280, height: 800, background: 'transparent', shapes: [] };
}
