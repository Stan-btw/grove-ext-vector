/**
 * Vector Studio — Scene Graph Core.
 * Inspired by OpenPencil (@open-pencil/scene-graph).
 *
 * Provides pure, framework-agnostic tree operations, query selectors,
 * traversal, hierarchy mutations, and node manipulation.
 */

import {
  type VectorShape,
  type FrameShape,
  type GroupShape,
  type ShapeType,
  shapeChildren,
  makeShapeId,
} from './types';
import { shapeBBox, unionBBox } from './geometry';

export interface SceneNodeQuery {
  id?: string;
  type?: ShapeType;
  name?: string | RegExp;
  locked?: boolean;
  visible?: boolean;
  hasAutoLayout?: boolean;
}

/**
 * Traverse all nodes depth-first in the scene graph.
 */
export function walkSceneGraph(
  shapes: VectorShape[],
  callback: (node: VectorShape, parent: VectorShape | null, depth: number) => boolean | void,
  parent: VectorShape | null = null,
  depth = 0
): void {
  for (const shape of shapes) {
    const shouldStop = callback(shape, parent, depth) === false;
    if (shouldStop) return;
    const children = shapeChildren(shape);
    if (children && children.length > 0) {
      walkSceneGraph(children, callback, shape, depth + 1);
    }
  }
}

/**
 * Find a node by ID anywhere in the scene graph hierarchy.
 */
export function findNodeById(shapes: VectorShape[], id: string): VectorShape | null {
  for (const shape of shapes) {
    if (shape.id === id) return shape;
    const children = shapeChildren(shape);
    if (children) {
      const found = findNodeById(children, id);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Find the parent container (frame or group) of a given node ID.
 */
export function findParentNode(
  shapes: VectorShape[],
  id: string,
  parent: (FrameShape | GroupShape) | null = null
): (FrameShape | GroupShape) | null {
  for (const shape of shapes) {
    if (shape.id === id) return parent;
    if (shape.type === 'frame' || shape.type === 'group') {
      const found = findParentNode(shape.children, id, shape);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Find all ancestor nodes of a node from leaf to root.
 */
export function findAncestors(
  shapes: VectorShape[],
  id: string,
  ancestors: (FrameShape | GroupShape)[] = []
): (FrameShape | GroupShape)[] | null {
  for (const shape of shapes) {
    if (shape.id === id) return ancestors;
    if (shape.type === 'frame' || shape.type === 'group') {
      const found = findAncestors(shape.children, id, [shape, ...ancestors]);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Query nodes using structured criteria or selector-like filters.
 */
export function queryNodes(shapes: VectorShape[], query: SceneNodeQuery): VectorShape[] {
  const matches: VectorShape[] = [];

  walkSceneGraph(shapes, (node) => {
    if (query.id && node.id !== query.id) return;
    if (query.type && node.type !== query.type) return;
    if (query.locked !== undefined && node.locked !== query.locked) return;
    if (query.visible !== undefined && node.visible !== query.visible) return;
    if (query.hasAutoLayout !== undefined) {
      const hasAL = node.type === 'frame' && !!(node as FrameShape).autoLayout;
      if (hasAL !== query.hasAutoLayout) return;
    }
    if (query.name !== undefined) {
      if (typeof query.name === 'string') {
        if (!node.name.toLowerCase().includes(query.name.toLowerCase())) return;
      } else if (!query.name.test(node.name)) {
        return;
      }
    }
    matches.push(node);
  });

  return matches;
}

/**
 * Insert a node at the root or into a target container (frame/group).
 */
export function insertNode(
  shapes: VectorShape[],
  newNode: VectorShape,
  targetContainerId?: string,
  index?: number
): VectorShape[] {
  if (!targetContainerId) {
    const list = [...shapes];
    if (index !== undefined && index >= 0 && index <= list.length) {
      list.splice(index, 0, newNode);
    } else {
      list.push(newNode);
    }
    return list;
  }

  return shapes.map((s) => {
    if (s.id === targetContainerId && (s.type === 'frame' || s.type === 'group')) {
      const children = [...s.children];
      if (index !== undefined && index >= 0 && index <= children.length) {
        children.splice(index, 0, newNode);
      } else {
        children.push(newNode);
      }
      return { ...s, children } as VectorShape;
    }
    const children = shapeChildren(s);
    if (children) {
      return {
        ...s,
        children: insertNode(children, newNode, targetContainerId, index),
      } as VectorShape;
    }
    return s;
  });
}

/**
 * Reparent a node: remove it from its current position and insert into new container.
 */
export function reparentNode(
  shapes: VectorShape[],
  nodeId: string,
  newParentId?: string,
  index?: number
): VectorShape[] {
  const node = findNodeById(shapes, nodeId);
  if (!node) return shapes;
  // Remove from tree
  const withoutNode = removeNodeDeep(shapes, nodeId);
  // Insert into new parent or root
  return insertNode(withoutNode, node, newParentId, index);
}

/**
 * Remove a single node deep from the hierarchy.
 */
export function removeNodeDeep(shapes: VectorShape[], id: string): VectorShape[] {
  return shapes
    .filter((s) => s.id !== id)
    .map((s) => {
      const children = shapeChildren(s);
      return children ? ({ ...s, children: removeNodeDeep(children, id) } as VectorShape) : s;
    });
}

/**
 * Group selected shapes into a new GroupShape.
 */
export function groupNodes(shapes: VectorShape[], selectedIds: string[]): {
  shapes: VectorShape[];
  group: GroupShape | null;
} {
  const selectedSet = new Set(selectedIds);
  const selected = shapes.filter((s) => selectedSet.has(s.id));
  if (selected.length < 2) return { shapes, group: null };

  const firstIndex = shapes.findIndex((s) => selectedSet.has(s.id));
  const newGroup: GroupShape = {
    id: makeShapeId(),
    type: 'group',
    name: 'Groupe',
    visible: true,
    locked: false,
    fill: 'none',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    children: selected,
  };

  const remaining = shapes.filter((s) => !selectedSet.has(s.id));
  remaining.splice(firstIndex, 0, newGroup);

  return { shapes: remaining, group: newGroup };
}

/**
 * Ungroup a GroupShape and place its children back into the parent list.
 */
export function ungroupNode(shapes: VectorShape[], groupId: string): VectorShape[] {
  const result: VectorShape[] = [];
  for (const s of shapes) {
    if (s.id === groupId && s.type === 'group') {
      result.push(...s.children);
    } else {
      const children = shapeChildren(s);
      if (children) {
        result.push({ ...s, children: ungroupNode(children, groupId) } as VectorShape);
      } else {
        result.push(s);
      }
    }
  }
  return result;
}

/**
 * Calculate the overall bounding box of all shapes or a subset.
 */
export function getSceneGraphBBox(shapes: VectorShape[]): ReturnType<typeof unionBBox> | null {
  if (shapes.length === 0) return null;
  return unionBBox(shapes.map(shapeBBox));
}
