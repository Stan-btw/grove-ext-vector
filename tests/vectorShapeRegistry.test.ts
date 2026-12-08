import { describe, expect, it } from 'vitest';
import {
  getShapeDef,
  getAllShapeDefs,
  registerShape,
} from '../../src/renderer/src/views/vector/registry/shapeRegistry';
import { shapeBBox } from '../../src/renderer/src/views/vector/geometry';
import type { ShapeType, RectShape, VectorShape } from '../../src/renderer/src/views/vector/types';

describe('VectorShapeRegistry', () => {
  it('registers all standard vector shape types', () => {
    const types: ShapeType[] = ['rect', 'ellipse', 'line', 'path', 'text', 'group', 'frame', 'instance'];
    for (const type of types) {
      const def = getShapeDef(type);
      expect(def).toBeDefined();
      expect(def?.type).toBe(type);
    }
  });

  it('correctly calculates bounding boxes through the registry', () => {
    const rect: RectShape = {
      id: 'rect-1',
      type: 'rect',
      name: 'Rectangle',
      visible: true,
      locked: false,
      fill: '#ffffff',
      stroke: 'none',
      strokeWidth: 1,
      opacity: 1,
      rotation: 0,
      x: 10,
      y: 20,
      width: 100,
      height: 50,
      rx: 0,
    };

    const bbox = shapeBBox(rect);
    expect(bbox).toEqual({ x: 10, y: 20, width: 100, height: 50 });
  });

  it('allows custom shape registration for vector extensions', () => {
    const customType = 'custom_star' as ShapeType;
    registerShape({
      type: customType,
      getBBox: (s: any) => ({ x: s.x, y: s.y, width: 42, height: 42 }),
    });

    const def = getShapeDef(customType);
    expect(def).toBeDefined();

    const customShape = { type: customType, x: 5, y: 15 } as VectorShape;
    const bbox = shapeBBox(customShape);
    expect(bbox).toEqual({ x: 5, y: 15, width: 42, height: 42 });
  });
});
