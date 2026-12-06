/**
 * Vector Shape Registry — Centralized registration for all vector shape types.
 *
 * Implements the Registry Pattern to manage shape bounding box calculation,
 * hit-testing, and SVG rendering.
 */

import React from 'react';
import type {
  ShapeType,
  VectorShape,
  BBox,
  RectShape,
  EllipseShape,
  LineShape,
  PathShape,
  TextShape,
  GroupShape,
  FrameShape,
  InstanceShape,
} from '../types';

export interface ShapeRenderContext {
  editingId?: string;
  rootShapes: VectorShape[];
  renderShape: (shape: VectorShape, editingId?: string, rootShapes?: VectorShape[]) => React.ReactNode;
  common: {
    fill: string;
    stroke?: string;
    strokeWidth?: number;
    strokeDasharray?: string;
    opacity: number;
    transform?: string;
    filter?: string;
  };
  withDefs: (shape: VectorShape, element: React.ReactNode) => React.ReactNode;
}

export interface ShapeDefinition<T extends VectorShape = VectorShape> {
  type: ShapeType;
  getBBox: (shape: T, context: { measurePathBBox: (d: string) => BBox; measureTextBBox: (text: string, fontSize: number, fontFamily?: string, fontWeight?: number | string, opts?: any) => BBox; unionBBox: (boxes: BBox[]) => BBox }) => BBox;
  render?: (shape: T, context: ShapeRenderContext) => React.ReactNode;
}

const REGISTRY = new Map<ShapeType, ShapeDefinition<any>>();

export function registerShape<T extends VectorShape>(def: ShapeDefinition<T>): void {
  REGISTRY.set(def.type, def);
}

export function getShapeDef(type: ShapeType): ShapeDefinition<any> | undefined {
  return REGISTRY.get(type);
}

export function getAllShapeDefs(): ShapeDefinition<any>[] {
  return Array.from(REGISTRY.values());
}

// ── Built-in Shape Definitions ───────────────────────────────────────────────

registerShape<RectShape>({
  type: 'rect',
  getBBox: (shape) => ({ x: shape.x, y: shape.y, width: shape.width, height: shape.height }),
});

registerShape<EllipseShape>({
  type: 'ellipse',
  getBBox: (shape) => ({ x: shape.x, y: shape.y, width: shape.width, height: shape.height }),
});

registerShape<LineShape>({
  type: 'line',
  getBBox: (shape) => ({
    x: Math.min(shape.x1, shape.x2),
    y: Math.min(shape.y1, shape.y2),
    width: Math.abs(shape.x2 - shape.x1),
    height: Math.abs(shape.y2 - shape.y1),
  }),
});

registerShape<PathShape>({
  type: 'path',
  getBBox: (shape, { measurePathBBox }) => measurePathBBox(shape.d),
});

registerShape<TextShape>({
  type: 'text',
  getBBox: (shape, { measureTextBBox }) => {
    const box = measureTextBBox(shape.text, shape.fontSize, shape.fontFamily, shape.fontWeight, {
      textAlign: shape.textAlign,
      lineHeight: shape.lineHeight,
      letterSpacing: shape.letterSpacing,
    });
    return { x: shape.x + box.x, y: shape.y + box.y, width: box.width, height: box.height };
  },
});

registerShape<GroupShape>({
  type: 'group',
  getBBox: (shape, { unionBBox }) => {
    return unionBBox(shape.children.map((c) => {
      const def = getShapeDef(c.type);
      return def ? def.getBBox(c, { measurePathBBox: () => ({ x: 0, y: 0, width: 0, height: 0 }), measureTextBBox: () => ({ x: 0, y: 0, width: 0, height: 0 }), unionBBox }) : { x: 0, y: 0, width: 0, height: 0 };
    }));
  },
});

registerShape<FrameShape>({
  type: 'frame',
  getBBox: (shape) => ({ x: shape.x, y: shape.y, width: shape.width, height: shape.height }),
});

registerShape<InstanceShape>({
  type: 'instance',
  getBBox: (shape) => ({ x: shape.x, y: shape.y, width: shape.width, height: shape.height }),
});
