import { describe, expect, it } from 'vitest';
import {
  shapeToTailwindClasses,
  shapeToJsx,
  emitReactComponent,
  pxToSpacing,
  colorToTailwind,
  rxToRounded,
} from '../../src/renderer/src/views/vector/codeEmission';
import type { FrameShape, RectShape, TextShape } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio Code Emission (OpenPencil inspired React + Tailwind)', () => {
  it('converts px to tailwind spacing and color to tailwind class', () => {
    expect(pxToSpacing(16, 'gap')).toBe('gap-4');
    expect(pxToSpacing(24, 'p')).toBe('p-6');
    expect(pxToSpacing(15, 'p')).toBe('p-[15px]');

    expect(colorToTailwind('#18181b', 'bg')).toBe('bg-zinc-900');
    expect(colorToTailwind('#ffffff', 'text')).toBe('text-white');
    expect(colorToTailwind('#abcdef', 'bg')).toBe('bg-[#abcdef]');

    expect(rxToRounded(8)).toBe('rounded-lg');
    expect(rxToRounded(12)).toBe('rounded-xl');
  });

  it('generates Tailwind classes for an auto-layout frame', () => {
    const frame: FrameShape = {
      id: 'f1',
      type: 'frame',
      name: 'Card Container',
      visible: true,
      locked: false,
      fill: '#18181b',
      stroke: '#27272a',
      strokeWidth: 1,
      opacity: 1,
      rotation: 0,
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      rx: 12,
      clip: true,
      children: [],
      autoLayout: {
        direction: 'row',
        gap: 16,
        padding: 24,
        align: 'center',
      },
    };

    const classes = shapeToTailwindClasses(frame);
    expect(classes).toContain('bg-zinc-900');
    expect(classes).toContain('border');
    expect(classes).toContain('border-zinc-800');
    expect(classes).toContain('rounded-xl');
    expect(classes).toContain('overflow-hidden');
    expect(classes).toContain('flex');
    expect(classes).toContain('flex-row');
    expect(classes).toContain('gap-4');
    expect(classes).toContain('p-6');
    expect(classes).toContain('items-center');
  });

  it('emits clean JSX for nested components', () => {
    const text: TextShape = {
      id: 't1',
      type: 'text',
      name: 'Title',
      visible: true,
      locked: false,
      fill: '#ffffff',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
      rotation: 0,
      x: 0,
      y: 0,
      text: 'Bienvenue',
      fontSize: 24,
      fontFamily: 'Inter',
      fontWeight: 700,
    };

    const frame: FrameShape = {
      id: 'f1',
      type: 'frame',
      name: 'Hero',
      visible: true,
      locked: false,
      fill: '#18181b',
      stroke: 'none',
      strokeWidth: 0,
      opacity: 1,
      rotation: 0,
      x: 0,
      y: 0,
      width: 400,
      height: 100,
      rx: 8,
      clip: true,
      children: [text],
      autoLayout: {
        direction: 'column',
        gap: 8,
        padding: 16,
        align: 'start',
      },
    };

    const jsx = shapeToJsx(frame);
    expect(jsx).toContain('<div');
    expect(jsx).toContain('<h2');
    expect(jsx).toContain('Bienvenue');
    expect(jsx).toContain('text-white');
  });

  it('emits complete React component code', () => {
    const rect: RectShape = {
      id: 'r1',
      type: 'rect',
      name: 'Box',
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
      height: 100,
      rx: 8,
    };

    const code = emitReactComponent([rect], 'UserBadge');
    expect(code).toContain('export function UserBadge()');
    expect(code).toContain('import React from \'react\';');
    expect(code).toContain('rounded-lg');
  });
});
