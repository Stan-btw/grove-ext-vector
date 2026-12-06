/**
 * Vector Studio — .pen File Format (OpenPencil Specification).
 * Inspired by OpenPencil (@open-pencil/pen) and pen.dev standards.
 *
 * Provides human-readable, Git-versionable, diffable JSON serialization
 * and deserialization for vector documents and files.
 */

import {
  type VectorDocument,
  type VectorShape,
  type FrameShape,
  type GroupShape,
  type RectShape,
  type EllipseShape,
  type TextShape,
  type LineShape,
  type PathShape,
  type InstanceShape,
  type AutoLayout,
  type GradientFill,
  type ShadowEffect,
  makeShapeId,
} from './types';
import { type VectorFile, type VectorPage, createPage } from './persistence';
import { type DesignTokens, DEFAULT_DESIGN_TOKENS } from './designTokens';

export const PEN_SCHEMA_VERSION = '2.0';

/**
 * Standard .pen Node interface following OpenPencil's JSON scene graph representation.
 */
export interface PenNode {
  id: string;
  type: string;
  name: string;
  visible?: boolean;
  locked?: boolean;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  rx?: number;
  // Fills & Strokes
  fill?: string;
  gradient?: GradientFill;
  stroke?: string;
  strokeWidth?: number;
  dash?: 'dashed' | 'dotted';
  shadow?: ShadowEffect;
  blur?: number;
  // Specific node types
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  letterSpacing?: number;
  // Geometry
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  arrow?: boolean;
  d?: string;
  // Containers
  children?: PenNode[];
  clip?: boolean;
  autoLayout?: AutoLayout;
  isComponent?: boolean;
  // Component Instances
  componentId?: string;
  overrides?: Record<string, any>;
}

export interface PenPage {
  id: string;
  name: string;
  width?: number;
  height?: number;
  background?: string;
  children: PenNode[];
}

export interface PenDocument {
  version: string;
  format: 'open-pencil' | 'pen';
  generator: string;
  name: string;
  createdAt?: number;
  updatedAt?: number;
  tokens?: DesignTokens;
  pages: PenPage[];
}

/**
 * Convert an internal VectorShape to a clean PenNode.
 */
export function shapeToPenNode(shape: VectorShape): PenNode {
  const base: PenNode = {
    id: shape.id,
    type: shape.type,
    name: shape.name,
    visible: shape.visible !== false ? undefined : false,
    locked: shape.locked ? true : undefined,
    opacity: shape.opacity !== 1 ? shape.opacity : undefined,
    rotation: shape.rotation !== 0 ? shape.rotation : undefined,
    fill: shape.fill !== 'none' ? shape.fill : undefined,
    gradient: shape.gradient,
    stroke: shape.stroke !== 'none' ? shape.stroke : undefined,
    strokeWidth: shape.strokeWidth !== 2 ? shape.strokeWidth : undefined,
    dash: shape.dash,
    shadow: shape.shadow,
    blur: shape.blur,
  };

  switch (shape.type) {
    case 'rect': {
      const r = shape as RectShape;
      return {
        ...base,
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        rx: r.rx || undefined,
      };
    }
    case 'ellipse': {
      const e = shape as EllipseShape;
      return {
        ...base,
        x: e.x,
        y: e.y,
        width: e.width,
        height: e.height,
      };
    }
    case 'line': {
      const l = shape as LineShape;
      return {
        ...base,
        x1: l.x1,
        y1: l.y1,
        x2: l.x2,
        y2: l.y2,
        arrow: l.arrow || undefined,
      };
    }
    case 'path': {
      const p = shape as PathShape;
      return {
        ...base,
        d: p.d,
      };
    }
    case 'text': {
      const t = shape as TextShape;
      return {
        ...base,
        x: t.x,
        y: t.y,
        text: t.text,
        fontSize: t.fontSize,
        fontFamily: t.fontFamily,
        fontWeight: t.fontWeight,
        textAlign: t.textAlign,
        lineHeight: t.lineHeight,
        letterSpacing: t.letterSpacing,
      };
    }
    case 'frame': {
      const f = shape as FrameShape;
      return {
        ...base,
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        rx: f.rx || undefined,
        clip: f.clip,
        autoLayout: f.autoLayout,
        isComponent: f.isComponent || undefined,
        children: f.children.map(shapeToPenNode),
      };
    }
    case 'group': {
      const g = shape as GroupShape;
      return {
        ...base,
        isComponent: g.isComponent || undefined,
        children: g.children.map(shapeToPenNode),
      };
    }
    case 'instance': {
      const i = shape as InstanceShape;
      return {
        ...base,
        x: i.x,
        y: i.y,
        width: i.width,
        height: i.height,
        componentId: i.componentId,
        overrides: Object.keys(i.overrides || {}).length > 0 ? i.overrides : undefined,
      };
    }
    default:
      return base;
  }
}

/**
 * Convert a PenNode back into an internal VectorShape.
 */
export function penNodeToShape(node: PenNode): VectorShape | null {
  const baseDefaults = {
    id: node.id || makeShapeId(),
    name: node.name || 'Forme',
    visible: node.visible !== false,
    locked: !!node.locked,
    fill: node.fill || (node.type === 'text' ? '#e2e8f0' : '#6366f1'),
    gradient: node.gradient,
    stroke: node.stroke || 'none',
    strokeWidth: node.strokeWidth ?? 2,
    dash: node.dash,
    opacity: node.opacity ?? 1,
    rotation: node.rotation ?? 0,
    shadow: node.shadow,
    blur: node.blur,
    isComponent: !!node.isComponent,
  };

  switch (node.type) {
    case 'rect':
    case 'rectangle':
      return {
        ...baseDefaults,
        type: 'rect',
        x: node.x ?? 0,
        y: node.y ?? 0,
        width: node.width ?? 100,
        height: node.height ?? 100,
        rx: node.rx ?? 0,
      } as RectShape;

    case 'ellipse':
    case 'circle':
      return {
        ...baseDefaults,
        type: 'ellipse',
        x: node.x ?? 0,
        y: node.y ?? 0,
        width: node.width ?? 100,
        height: node.height ?? 100,
      } as EllipseShape;

    case 'line':
      return {
        ...baseDefaults,
        type: 'line',
        x1: node.x1 ?? node.x ?? 0,
        y1: node.y1 ?? node.y ?? 0,
        x2: node.x2 ?? (node.x ?? 0) + (node.width ?? 100),
        y2: node.y2 ?? (node.y ?? 0) + (node.height ?? 0),
        arrow: !!node.arrow,
      } as LineShape;

    case 'path':
      return {
        ...baseDefaults,
        type: 'path',
        d: node.d || 'M 0 0',
      } as PathShape;

    case 'text':
      return {
        ...baseDefaults,
        type: 'text',
        x: node.x ?? 0,
        y: node.y ?? 0,
        text: node.text ?? '',
        fontSize: node.fontSize ?? 16,
        fontFamily: node.fontFamily ?? 'Inter, sans-serif',
        fontWeight: node.fontWeight ?? 400,
        textAlign: node.textAlign ?? 'left',
        lineHeight: node.lineHeight ?? 1.2,
        letterSpacing: node.letterSpacing ?? 0,
      } as TextShape;

    case 'frame':
      return {
        ...baseDefaults,
        type: 'frame',
        x: node.x ?? 0,
        y: node.y ?? 0,
        width: node.width ?? 300,
        height: node.height ?? 200,
        rx: node.rx ?? 0,
        clip: node.clip ?? true,
        autoLayout: node.autoLayout,
        children: (node.children || [])
          .map(penNodeToShape)
          .filter((s): s is VectorShape => s !== null),
      } as FrameShape;

    case 'group':
      return {
        ...baseDefaults,
        type: 'group',
        children: (node.children || [])
          .map(penNodeToShape)
          .filter((s): s is VectorShape => s !== null),
      } as GroupShape;

    case 'instance':
      return {
        ...baseDefaults,
        type: 'instance',
        x: node.x ?? 0,
        y: node.y ?? 0,
        width: node.width ?? 100,
        height: node.height ?? 100,
        componentId: node.componentId || '',
        overrides: node.overrides || {},
      } as InstanceShape;

    default:
      return null;
  }
}

/**
 * Serialize a VectorFile to OpenPencil .pen JSON format string.
 */
export function exportFileToPen(file: VectorFile): string {
  const penDoc: PenDocument = {
    version: PEN_SCHEMA_VERSION,
    format: 'pen',
    generator: 'Grove Vector Studio (OpenPencil format)',
    name: file.name,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
    tokens: file.pages[0]?.doc.tokens ?? DEFAULT_DESIGN_TOKENS,
    pages: file.pages.map((p) => ({
      id: p.id,
      name: p.name,
      width: p.doc.width,
      height: p.doc.height,
      background: p.doc.background,
      children: p.doc.shapes.map(shapeToPenNode),
    })),
  };

  return JSON.stringify(penDoc, null, 2);
}

/**
 * Serialize a single VectorDocument to OpenPencil .pen JSON format string.
 */
export function exportDocToPen(doc: VectorDocument, title = 'Design'): string {
  const penDoc: PenDocument = {
    version: PEN_SCHEMA_VERSION,
    format: 'pen',
    generator: 'Grove Vector Studio (OpenPencil format)',
    name: title,
    tokens: doc.tokens ?? DEFAULT_DESIGN_TOKENS,
    pages: [
      {
        id: makeShapeId(),
        name: 'Page 1',
        width: doc.width,
        height: doc.height,
        background: doc.background,
        children: doc.shapes.map(shapeToPenNode),
      },
    ],
  };
  return JSON.stringify(penDoc, null, 2);
}

/**
 * Parse an OpenPencil .pen or JSON string into a VectorFile.
 */
export function parsePenFile(jsonString: string): { file: VectorFile | null; error?: string } {
  try {
    const raw = JSON.parse(jsonString);
    if (!raw || typeof raw !== 'object') {
      return { file: null, error: 'Format JSON invalide' };
    }

    const name = raw.name || 'Import OpenPencil';
    let pages: VectorPage[] = [];

    if (Array.isArray(raw.pages) && raw.pages.length > 0) {
      pages = raw.pages.map((p: any, idx: number) => {
        const shapes = Array.isArray(p.children)
          ? p.children.map(penNodeToShape).filter((s: any): s is VectorShape => s !== null)
          : [];
        const doc: VectorDocument = {
          width: p.width || 1280,
          height: p.height || 800,
          background: p.background || 'transparent',
          shapes,
          tokens: raw.tokens,
        };
        return {
          id: p.id || `page-${idx + 1}`,
          name: p.name || `Page ${idx + 1}`,
          doc,
        };
      });
    } else if (Array.isArray(raw.children)) {
      // Single page document root format
      const shapes = raw.children
        .map(penNodeToShape)
        .filter((s: any): s is VectorShape => s !== null);
      const doc: VectorDocument = {
        width: raw.width || 1280,
        height: raw.height || 800,
        background: raw.background || 'transparent',
        shapes,
      };
      pages = [createPage('Page 1', doc)];
    } else if (Array.isArray(raw.shapes)) {
      // Grove v1 document direct format
      pages = [createPage('Page 1', raw as VectorDocument)];
    } else {
      return { file: null, error: 'Structure .pen non reconnue (aucun noeud ou page)' };
    }

    const file: VectorFile = {
      id: `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      createdAt: raw.createdAt || Date.now(),
      updatedAt: Date.now(),
      pages,
      activePageId: pages[0].id,
    };

    return { file };
  } catch (err: any) {
    return { file: null, error: err?.message || 'Erreur lors de la lecture du fichier .pen' };
  }
}
