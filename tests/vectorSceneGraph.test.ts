import { describe, expect, it } from 'vitest';
import {
  walkSceneGraph,
  findNodeById,
  findParentNode,
  queryNodes,
  insertNode,
  reparentNode,
  removeNodeDeep,
  groupNodes,
  ungroupNode,
  getSceneGraphBBox,
} from '../../src/renderer/src/views/vector/sceneGraph';
import type { FrameShape, GroupShape, RectShape, TextShape, VectorShape } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio Scene Graph (OpenPencil inspired)', () => {
  const childRect: RectShape = {
    id: 'rect-1',
    type: 'rect',
    name: 'Bouton Base',
    visible: true,
    locked: false,
    fill: '#27272a',
    stroke: 'none',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 10,
    y: 10,
    width: 100,
    height: 40,
    rx: 6,
  };

  const childText: TextShape = {
    id: 'text-1',
    type: 'text',
    name: 'Bouton Label',
    visible: true,
    locked: false,
    fill: '#ffffff',
    stroke: 'none',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 20,
    y: 25,
    text: 'Valider',
    fontSize: 14,
    fontFamily: 'Inter',
    fontWeight: 600,
  };

  const frame: FrameShape = {
    id: 'frame-1',
    type: 'frame',
    name: 'Formulaire',
    visible: true,
    locked: false,
    fill: '#18181b',
    stroke: '#27272a',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 50,
    y: 50,
    width: 300,
    height: 200,
    rx: 10,
    clip: true,
    children: [childRect, childText],
    autoLayout: {
      direction: 'column',
      gap: 12,
      padding: 16,
      align: 'start',
    },
  };

  const rootShapes: VectorShape[] = [frame];

  it('finds node by id at any depth in hierarchy', () => {
    const foundFrame = findNodeById(rootShapes, 'frame-1');
    expect(foundFrame).toBeDefined();
    expect(foundFrame?.name).toBe('Formulaire');

    const foundNested = findNodeById(rootShapes, 'text-1');
    expect(foundNested).toBeDefined();
    expect(foundNested?.type).toBe('text');
    expect((foundNested as TextShape).text).toBe('Valider');

    const notFound = findNodeById(rootShapes, 'non-existent');
    expect(notFound).toBeNull();
  });

  it('finds parent container correctly', () => {
    const parentOfNested = findParentNode(rootShapes, 'rect-1');
    expect(parentOfNested).toBeDefined();
    expect(parentOfNested?.id).toBe('frame-1');

    const parentOfRoot = findParentNode(rootShapes, 'frame-1');
    expect(parentOfRoot).toBeNull();
  });

  it('queries nodes by type, name, and auto-layout attributes', () => {
    const textNodes = queryNodes(rootShapes, { type: 'text' });
    expect(textNodes).toHaveLength(1);
    expect(textNodes[0].id).toBe('text-1');

    const alNodes = queryNodes(rootShapes, { hasAutoLayout: true });
    expect(alNodes).toHaveLength(1);
    expect(alNodes[0].id).toBe('frame-1');

    const nameQuery = queryNodes(rootShapes, { name: 'bouton' });
    expect(nameQuery).toHaveLength(2); // rect-1 and text-1
  });

  it('inserts and reparents nodes cleanly', () => {
    const freshRect: RectShape = {
      id: 'rect-fresh',
      type: 'rect',
      name: 'Nouveau',
      visible: true,
      locked: false,
      fill: '#ffffff',
      stroke: 'none',
      strokeWidth: 1,
      opacity: 1,
      rotation: 0,
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      rx: 0,
    };

    // Insert into frame-1
    const withInserted = insertNode(rootShapes, freshRect, 'frame-1');
    const targetFrame = findNodeById(withInserted, 'frame-1') as FrameShape;
    expect(targetFrame.children).toHaveLength(3);
    expect(targetFrame.children[2].id).toBe('rect-fresh');

    // Reparent from frame-1 to root
    const reparented = reparentNode(withInserted, 'rect-fresh', undefined);
    expect(reparented).toHaveLength(2);
    expect(reparented.some((s) => s.id === 'rect-fresh')).toBe(true);
    const frameAfter = findNodeById(reparented, 'frame-1') as FrameShape;
    expect(frameAfter.children).toHaveLength(2);
  });

  it('groups and ungroups nodes', () => {
    const rectA: RectShape = {
      id: 'ra',
      type: 'rect',
      name: 'A',
      visible: true,
      locked: false,
      fill: 'red',
      stroke: 'none',
      strokeWidth: 1,
      opacity: 1,
      rotation: 0,
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      rx: 0,
    };
    const rectB: RectShape = {
      id: 'rb',
      type: 'rect',
      name: 'B',
      visible: true,
      locked: false,
      fill: 'blue',
      stroke: 'none',
      strokeWidth: 1,
      opacity: 1,
      rotation: 0,
      x: 30,
      y: 0,
      width: 20,
      height: 20,
      rx: 0,
    };

    const initial: VectorShape[] = [rectA, rectB];
    const { shapes: grouped, group } = groupNodes(initial, ['ra', 'rb']);
    expect(grouped).toHaveLength(1);
    expect(group).not.toBeNull();
    expect(grouped[0].type).toBe('group');
    expect((grouped[0] as GroupShape).children).toHaveLength(2);

    const ungrouped = ungroupNode(grouped, group!.id);
    expect(ungrouped).toHaveLength(2);
  });

  it('calculates scene graph bounding box', () => {
    const bbox = getSceneGraphBBox(rootShapes);
    expect(bbox).not.toBeNull();
    expect(bbox?.x).toBe(50);
    expect(bbox?.y).toBe(50);
    expect(bbox?.width).toBe(300);
    expect(bbox?.height).toBe(200);
  });
});
