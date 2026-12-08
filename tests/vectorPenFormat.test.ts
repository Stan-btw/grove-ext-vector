import { describe, expect, it } from 'vitest';
import {
  exportDocToPen,
  exportFileToPen,
  parsePenFile,
  shapeToPenNode,
  penNodeToShape,
} from '../../src/renderer/src/views/vector/penFormat';
import { createFile } from '../../src/renderer/src/views/vector/persistence';
import type { FrameShape, RectShape, TextShape, VectorDocument } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio .pen Format (OpenPencil inspired)', () => {
  const mockDoc: VectorDocument = {
    width: 1440,
    height: 900,
    background: '#121214',
    shapes: [
      {
        id: 'frame-hero',
        type: 'frame',
        name: 'Hero Section',
        visible: true,
        locked: false,
        fill: '#18181b',
        stroke: '#27272a',
        strokeWidth: 1,
        opacity: 1,
        rotation: 0,
        x: 0,
        y: 0,
        width: 1440,
        height: 600,
        rx: 0,
        clip: true,
        autoLayout: {
          direction: 'column',
          gap: 24,
          padding: 48,
          align: 'center',
        },
        children: [
          {
            id: 'title-node',
            type: 'text',
            name: 'Hero Title',
            visible: true,
            locked: false,
            fill: '#ffffff',
            stroke: 'none',
            strokeWidth: 0,
            opacity: 1,
            rotation: 0,
            x: 0,
            y: 0,
            text: 'AI-Native Vector Design',
            fontSize: 48,
            fontFamily: 'Inter',
            fontWeight: 700,
          } as TextShape,
          {
            id: 'btn-node',
            type: 'rect',
            name: 'Primary Button',
            visible: true,
            locked: false,
            fill: '#6366f1',
            stroke: 'none',
            strokeWidth: 0,
            opacity: 1,
            rotation: 0,
            x: 0,
            y: 0,
            width: 160,
            height: 44,
            rx: 8,
          } as RectShape,
        ],
      } as FrameShape,
    ],
  };

  it('serializes VectorDocument to valid OpenPencil .pen JSON', () => {
    const jsonStr = exportDocToPen(mockDoc, 'Mon Hero Design');
    expect(jsonStr).toContain('"version": "2.0"');
    expect(jsonStr).toContain('"format": "pen"');
    expect(jsonStr).toContain('"Hero Section"');
    expect(jsonStr).toContain('"AI-Native Vector Design"');

    const parsed = JSON.parse(jsonStr);
    expect(parsed.tokens).toBeDefined();
    expect(parsed.tokens.colors.length).toBeGreaterThan(5);
    expect(parsed.pages).toHaveLength(1);
    expect(parsed.pages[0].children).toHaveLength(1);
    expect(parsed.pages[0].children[0].autoLayout.direction).toBe('column');
  });

  it('serializes and deserializes a VectorFile round-trip without loss', () => {
    const file = createFile('Test Project', mockDoc);
    const penStr = exportFileToPen(file);
    const { file: restored, error } = parsePenFile(penStr);

    expect(error).toBeUndefined();
    expect(restored).not.toBeNull();
    expect(restored?.name).toBe('Test Project');
    expect(restored?.pages).toHaveLength(1);

    const restoredShapes = restored!.pages[0].doc.shapes;
    expect(restoredShapes).toHaveLength(1);
    const restoredFrame = restoredShapes[0] as FrameShape;
    expect(restoredFrame.type).toBe('frame');
    expect(restoredFrame.autoLayout?.direction).toBe('column');
    expect(restoredFrame.children).toHaveLength(2);
    expect((restoredFrame.children[0] as TextShape).text).toBe('AI-Native Vector Design');
    expect((restoredFrame.children[1] as RectShape).rx).toBe(8);
  });

  it('handles invalid JSON gracefully', () => {
    const { file, error } = parsePenFile('invalid json string {]');
    expect(file).toBeNull();
    expect(error).toBeDefined();
  });
});
