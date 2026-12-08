import { describe, expect, it } from 'vitest';
import {
  applyAutoLayoutDeep,
  defaultAutoLayout,
  guessDirection,
} from '../../src/renderer/src/views/vector/autoLayout';
import type { FrameShape, RectShape } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio Auto Layout (Figma-style)', () => {
  const child1: RectShape = {
    id: 'child-1',
    type: 'rect',
    name: 'Child 1',
    visible: true,
    locked: false,
    fill: '#ff0000',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 0,
    y: 0,
    width: 50,
    height: 30,
    rx: 0,
  };

  const child2: RectShape = {
    id: 'child-2',
    type: 'rect',
    name: 'Child 2',
    visible: true,
    locked: false,
    fill: '#0000ff',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 0,
    y: 0,
    width: 60,
    height: 40,
    rx: 0,
  };

  it('correctly guesses direction based on shape positions', () => {
    // Left-to-right layout should guess row
    const sideBySide = [
      { ...child1, x: 0, y: 0 },
      { ...child2, x: 100, y: 0 },
    ];
    expect(guessDirection(sideBySide)).toBe('row');

    // Stacked layout should guess column
    const stacked = [
      { ...child1, x: 0, y: 0 },
      { ...child2, x: 0, y: 100 },
    ];
    expect(guessDirection(stacked)).toBe('column');
  });

  it('returns default auto layout configurations', () => {
    const config = defaultAutoLayout('row');
    expect(config.direction).toBe('row');
    expect(config.gap).toBe(12);
    expect(config.padding).toBe(16);
  });

  it('computes container size and positions children in ROW direction', () => {
    const frame: FrameShape = {
      id: 'frame-1',
      type: 'frame',
      name: 'Flex Container',
      visible: true,
      locked: false,
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
      rotation: 0,
      x: 100,
      y: 100,
      width: 10, // will be hug-resized
      height: 10,
      rx: 0,
      clip: true,
      children: [child1, child2],
      autoLayout: {
        direction: 'row',
        gap: 10,
        padding: 15,
        align: 'center',
      },
    };

    const laidOut = applyAutoLayoutDeep([frame]);
    expect(laidOut).toHaveLength(1);
    const resultFrame = laidOut[0] as FrameShape;

    // Expected Row Width: padding*2 + child1.width + gap + child2.width
    // Width = 15*2 + 50 + 10 + 60 = 150
    // Expected Row Height: padding*2 + max(child1.height, child2.height)
    // Height = 15*2 + 40 = 70
    expect(resultFrame.width).toBe(150);
    expect(resultFrame.height).toBe(70);

    const c1 = resultFrame.children[0] as RectShape;
    const c2 = resultFrame.children[1] as RectShape;

    // Child 1 starts at padding = 15
    expect(c1.x).toBe(100 + 15);
    // Child 2 starts after child 1 + gap = 15 + 50 + 10 = 75
    expect(c2.x).toBe(100 + 75);

    // Alignment is center.
    // Child 1 (height 30) should center inside height 70 (padding 15).
    // yOffset = (70 - 30) / 2 = 20
    expect(c1.y).toBe(100 + 20);
    // Child 2 (height 40) should center inside height 70.
    // yOffset = (70 - 40) / 2 = 15
    expect(c2.y).toBe(100 + 15);
  });

  it('is idempotent (running it twice produces same referential result)', () => {
    const frame: FrameShape = {
      id: 'frame-1',
      type: 'frame',
      name: 'Flex Container',
      visible: true,
      locked: false,
      fill: 'none',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
      rotation: 0,
      x: 100,
      y: 100,
      width: 10,
      height: 10,
      rx: 0,
      clip: true,
      children: [child1, child2],
      autoLayout: {
        direction: 'column',
        gap: 10,
        padding: 15,
        align: 'start',
      },
    };

    const firstRun = applyAutoLayoutDeep([frame]);
    const secondRun = applyAutoLayoutDeep(firstRun);

    // It should converge referentially
    expect(firstRun).toBe(secondRun);
  });
});
