import { describe, expect, it } from 'vitest';
import {
  extractLayout,
  extractBox,
  extractFill,
  extractStroke,
  extractText,
  extractFrame,
  extractColors,
} from '../../src/renderer/src/views/vector/devExtractors';
import { shapeToCss, shapesToCss } from '../../src/renderer/src/views/vector/css';
import type { RectShape, FrameShape, TextShape, VectorShape } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio Dev Mode extractors & css generator', () => {
  const mockRect: RectShape = {
    id: 'shape-1',
    type: 'rect',
    name: 'Mon Super Bouton',
    visible: true,
    locked: false,
    fill: '#6366f1',
    stroke: 'none',
    strokeWidth: 2,
    opacity: 0.8,
    rotation: 45,
    x: 40,
    y: 50,
    width: 200,
    height: 48,
    rx: 12,
  };

  const mockFrame: FrameShape = {
    id: 'shape-2',
    type: 'frame',
    name: 'Conteneur Flex',
    visible: true,
    locked: false,
    fill: 'none',
    stroke: '#ff0000',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 10,
    y: 20,
    width: 300,
    height: 150,
    rx: 0,
    clip: true,
    children: [],
    autoLayout: {
      direction: 'row',
      gap: 12,
      padding: 16,
      align: 'center',
    },
  };

  const mockText: TextShape = {
    id: 'shape-3',
    type: 'text',
    name: 'Mon Texte',
    visible: true,
    locked: false,
    fill: '#e2e8f0',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 100,
    y: 120,
    text: 'Hello World',
    fontSize: 16,
    fontFamily: 'Geist, sans-serif',
    fontWeight: 500,
    lineHeight: 1.5,
    letterSpacing: 2,
  };

  it('extracts layout correctly including rotation', () => {
    const layout = extractLayout(mockRect);
    expect(layout).not.toBeNull();
    expect(layout!.rows).toContainEqual({ name: 'left', value: '40px' });
    expect(layout!.rows).toContainEqual({ name: 'top', value: '50px' });
    expect(layout!.rows).toContainEqual({ name: 'width', value: '200px' });
    expect(layout!.rows).toContainEqual({ name: 'height', value: '48px' });
    expect(layout!.rows).toContainEqual({ name: 'transform', value: 'rotate(45deg)', isDefault: false });
  });

  it('extracts border radius correctly', () => {
    const box = extractBox(mockRect);
    expect(box).not.toBeNull();
    expect(box!.rows).toContainEqual({ name: 'border-radius', value: '12px', isDefault: false });
  });

  it('extracts fills correctly', () => {
    const fill = extractFill(mockRect);
    expect(fill).not.toBeNull();
    expect(fill!.rows).toContainEqual({ name: 'background', value: '#6366f1', isDefault: true });

    // Text fills should not go to extractFill, color goes to extractText
    const textFill = extractFill(mockText);
    expect(textFill).toBeNull();
  });

  it('extracts stroke correctly', () => {
    const stroke = extractStroke(mockFrame);
    expect(stroke).not.toBeNull();
    expect(stroke!.rows).toContainEqual({ name: 'border', value: '1px solid #ff0000', isDefault: false });
  });

  it('extracts typography correctly', () => {
    const text = extractText(mockText);
    expect(text).not.toBeNull();
    expect(text!.rows).toContainEqual({ name: 'font-family', value: 'Geist, sans-serif' });
    expect(text!.rows).toContainEqual({ name: 'font-size', value: '16px' });
    expect(text!.rows).toContainEqual({ name: 'font-weight', value: '500' });
    expect(text!.rows).toContainEqual({ name: 'line-height', value: '1.5', isDefault: false });
    expect(text!.rows).toContainEqual({ name: 'letter-spacing', value: '2px', isDefault: false });
    expect(text!.rows).toContainEqual({ name: 'color', value: '#e2e8f0', isDefault: true });
  });

  it('extracts auto layout attributes correctly', () => {
    const frame = extractFrame(mockFrame);
    expect(frame).not.toBeNull();
    expect(frame!.rows).toContainEqual({ name: 'display', value: 'flex', isDefault: false });
    expect(frame!.rows).toContainEqual({ name: 'flex-direction', value: 'row', isDefault: false });
    expect(frame!.rows).toContainEqual({ name: 'gap', value: '12px', isDefault: false });
    expect(frame!.rows).toContainEqual({ name: 'padding', value: '16px', isDefault: false });
    expect(frame!.rows).toContainEqual({ name: 'align-items', value: 'center', isDefault: false });
  });

  it('extracts colors recursively and uniquely', () => {
    const frameWithChild = {
      ...mockFrame,
      children: [mockRect, mockText],
    };
    const colors = extractColors([frameWithChild]);
    expect(colors.title).toBe('Couleurs');
    // #6366f1 is from mockRect fill
    // #ff0000 is from mockFrame stroke
    // #e2e8f0 is from mockText fill
    const colorValues = colors.rows.map(r => r.name);
    expect(colorValues).toContain('#6366f1');
    expect(colorValues).toContain('#ff0000');
    expect(colorValues).toContain('#e2e8f0');
  });

  it('generates flat CSS for a single shape', () => {
    const css = shapeToCss(mockRect);
    expect(css).toContain('/* Mon Super Bouton */');
    expect(css).toContain('position: absolute;');
    expect(css).toContain('left: 40px;');
    expect(css).toContain('background: #6366f1;');
    expect(css).not.toContain('}');
  });

  it('generates rules with selectors for multiple shapes and slugifies names', () => {
    const css = shapesToCss([mockRect, mockFrame]);
    expect(css).toContain('.mon-super-bouton {');
    expect(css).toContain('.conteneur-flex {');
    expect(css).toContain('  position: absolute;');
    expect(css).toContain('  border: 1px solid #ff0000;');
    expect(css).toContain('}');
  });
});
