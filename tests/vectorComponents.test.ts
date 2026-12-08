import { describe, expect, it } from 'vitest';
import {
  isComponentMaster,
  listComponents,
  findComponentMaster,
  resolveInstance,
  collectOverridableLeaves,
  detachInstance,
} from '../../src/renderer/src/views/vector/components';
import type {
  FrameShape,
  InstanceShape,
  TextShape,
  VectorShape,
} from '../../src/renderer/src/views/vector/types';

describe('Vector Studio Component Master & Instance resolution', () => {
  const mockTextChild: TextShape = {
    id: 'text-1',
    type: 'text',
    name: 'Button Label',
    visible: true,
    locked: false,
    fill: '#ffffff',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 10,
    y: 10,
    text: 'Click Me',
    fontSize: 14,
    fontFamily: 'sans-serif',
    fontWeight: 400,
  };

  const masterFrame: FrameShape = {
    id: 'master-1',
    type: 'frame',
    name: 'My Custom Button Master',
    visible: true,
    locked: false,
    fill: '#6366f1',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 0,
    y: 0,
    width: 100,
    height: 40,
    rx: 4,
    clip: true,
    children: [mockTextChild],
    isComponent: true,
  };

  const instance: InstanceShape = {
    id: 'instance-1',
    type: 'instance',
    name: 'Button Instance',
    visible: true,
    locked: false,
    fill: '#000000',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 0.9,
    rotation: 90,
    x: 200,
    y: 300,
    width: 150,
    height: 60,
    componentId: 'master-1',
    overrides: {
      '0': {
        // Path "0" is mockTextChild (first child of master)
        text: 'Submit Form',
        fill: '#ff00ff',
      },
    },
  };

  const shapesList: VectorShape[] = [masterFrame, instance];

  it('correctly identifies component masters', () => {
    expect(isComponentMaster(masterFrame)).toBe(true);
    const nonMaster = { ...masterFrame, isComponent: false };
    expect(isComponentMaster(nonMaster)).toBe(false);
  });

  it('lists all component masters in document tree', () => {
    const list = listComponents(shapesList);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('master-1');
  });

  it('finds component master by id', () => {
    const found = findComponentMaster(shapesList, 'master-1');
    expect(found).not.toBeNull();
    expect(found!.name).toBe('My Custom Button Master');
  });

  it('resolves instance with fitted dimensions and overrides applied', () => {
    const resolved = resolveInstance(instance, masterFrame);
    expect(resolved).toBeDefined();
    expect(resolved.id).toBe('instance-1');
    expect(resolved.name).toBe('Button Instance');
    expect(resolved.rotation).toBe(90);
    expect(resolved.type).toBe('frame'); // resolved content takes master type

    // Verify children fitted to the new box (scale x: 1.5, y: 1.5)
    const resolvedFrame = resolved as FrameShape;
    expect(resolvedFrame.children).toHaveLength(1);

    const resolvedText = resolvedFrame.children[0] as TextShape;
    expect(resolvedText.text).toBe('Submit Form'); // Override applied
    expect(resolvedText.fill).toBe('#ff00ff'); // Override applied
    expect(resolvedText.x).toBe(200 + 10 * 1.5); // fitted position cx + x * ratio
  });

  it('collects overridable leaves from component masters', () => {
    const leaves = collectOverridableLeaves(masterFrame);
    expect(leaves).toHaveLength(1);
    expect(leaves[0].path).toBe('0');
    expect(leaves[0].text).toBe('Click Me');
  });

  it('detaches component instances into standard shape clones', () => {
    const detached = detachInstance(instance, masterFrame);
    expect(detached.id).toBe('instance-1'); // preserves instance id
    expect(detached.type).toBe('frame');
  });
});
