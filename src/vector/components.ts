/**
 * Vector Studio — component instances: master lookup, path-addressed
 * overrides, and instance content resolution.
 *
 * A master is just a frame/group with `isComponent: true`; an instance is a
 * separate lightweight shape (`InstanceShape`) that stores no children of its
 * own. Instance content is resolved here at render/detach time by fitting a
 * clone of the live master into the instance's box and reapplying overrides
 * by structural path — so editing the master updates every instance for
 * free, with no separate sync step to keep them consistent.
 */

import { fitShapeToBBox, shapeBBox } from './geometry';
import {
  cloneShape,
  shapeChildren,
  type BBox,
  type FrameShape,
  type GroupShape,
  type InstanceShape,
  type ShapeOverride,
  type VectorShape,
} from './types';

export type ComponentMaster = FrameShape | GroupShape;

export function isComponentMaster(shape: VectorShape): shape is ComponentMaster {
  return (shape.type === 'frame' || shape.type === 'group') && shape.isComponent === true;
}

/** Every component master defined anywhere in `shapes`, at any depth. */
export function listComponents(shapes: VectorShape[]): ComponentMaster[] {
  const out: ComponentMaster[] = [];
  const walk = (list: VectorShape[]) => {
    for (const shape of list) {
      if (isComponentMaster(shape)) out.push(shape);
      const children = shapeChildren(shape);
      if (children) walk(children);
    }
  };
  walk(shapes);
  return out;
}

/** The master an instance points to, or null if it was deleted. */
export function findComponentMaster(shapes: VectorShape[], componentId: string): ComponentMaster | null {
  const walk = (list: VectorShape[]): ComponentMaster | null => {
    for (const shape of list) {
      if (shape.id === componentId && isComponentMaster(shape)) return shape;
      const children = shapeChildren(shape);
      if (children) {
        const found = walk(children);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(shapes);
}

/** Apply `overrides` (keyed by structural path, e.g. "0.2") onto a shape tree. */
function applyOverrides(shape: VectorShape, overrides: Record<string, ShapeOverride>, path: string): VectorShape {
  const patch = overrides[path];
  let next = shape;
  if (patch) {
    if (patch.visible !== undefined) next = { ...next, visible: patch.visible };
    if (patch.fill !== undefined) next = { ...next, fill: patch.fill };
    if (patch.text !== undefined && next.type === 'text') next = { ...next, text: patch.text };
  }
  const children = shapeChildren(next);
  if (children) {
    next = {
      ...next,
      children: children.map((c, i) => applyOverrides(c, overrides, `${path}${path ? '.' : ''}${i}`)),
    } as VectorShape;
  }
  return next;
}

/**
 * Resolve an instance to concrete, renderable content: the master fitted to
 * the instance's (x, y, width, height), with the instance's own id/name/
 * visibility/opacity/rotation and overrides applied.
 */
export function resolveInstance(instance: InstanceShape, master: ComponentMaster): VectorShape {
  const targetBBox: BBox = { x: instance.x, y: instance.y, width: instance.width, height: instance.height };
  const fitted = fitShapeToBBox(master, shapeBBox(master), targetBBox);
  const withOverrides = applyOverrides(fitted, instance.overrides, '');
  return {
    ...withOverrides,
    id: instance.id,
    name: instance.name,
    visible: instance.visible,
    locked: instance.locked,
    opacity: instance.opacity,
    rotation: instance.rotation,
    isComponent: undefined,
  } as VectorShape;
}

/** Overridable leaves inside a master (currently text content), for the Inspector. */
export interface OverridableLeaf {
  path: string;
  name: string;
  text: string;
}

export function collectOverridableLeaves(master: ComponentMaster): OverridableLeaf[] {
  const out: OverridableLeaf[] = [];
  const walk = (shape: VectorShape, path: string) => {
    if (shape.type === 'text') out.push({ path, name: shape.name, text: shape.text });
    const children = shapeChildren(shape);
    if (children) children.forEach((c, i) => walk(c, `${path}${path ? '.' : ''}${i}`));
  };
  master.children.forEach((c, i) => walk(c, String(i)));
  return out;
}

/**
 * Baked, independent copy of an instance's resolved content ("Detach
 * instance"). Descendants get fresh ids (they never had persisted ones); the
 * top-level id is kept so the current selection stays valid after detaching.
 */
export function detachInstance(instance: InstanceShape, master: ComponentMaster): VectorShape {
  return { ...cloneShape(resolveInstance(instance, master)), id: instance.id };
}
