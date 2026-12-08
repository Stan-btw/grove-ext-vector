import { beforeAll, describe, expect, it } from 'vitest';
import { applyBooleanOp } from '../../src/renderer/src/views/vector/booleanOps';
import type { RectShape, EllipseShape } from '../../src/renderer/src/views/vector/types';

// Mock path element that interprets 'd' coordinates to generate mock polygon sample vertices
class MockPathElement {
  d = '';

  setAttribute(name: string, value: string) {
    if (name === 'd') this.d = value;
  }

  getTotalLength() {
    return 100;
  }

  getPointAtLength(offset: number) {
    const matches = this.d.match(/-?\d+(\.\d+)?/g);
    if (!matches || matches.length < 4) {
      return { x: offset, y: offset };
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < matches.length - 1; i += 2) {
      const x = parseFloat(matches[i]);
      const y = parseFloat(matches[i + 1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }

    const t = offset / 100;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = (maxX - minX) / 2;
    const ry = (maxY - minY) / 2;

    // Output circle coords around box center
    const angle = t * 2 * Math.PI;
    return {
      x: cx + rx * Math.cos(angle),
      y: cy + ry * Math.sin(angle),
    };
  }
}

class MockSvgElement {
  appendChild() {}
  removeChild() {}
  get isConnected() {
    return true;
  }
}

describe('Vector Studio Boolean operations', () => {
  beforeAll(() => {
    const path = new MockPathElement();
    const svg = {
      style: { position: '', left: '' },
      appendChild: () => {},
      removeChild: () => {},
      get isConnected() {
        return true;
      },
    };
    global.document = {
      createElementNS: (ns: string, name: string) => {
        if (name === 'svg') return svg;
        return path;
      },
      body: {
        appendChild: () => {},
      },
    } as any;
  });

  const rect1: RectShape = {
    id: 'rect-1',
    type: 'rect',
    name: 'Rect 1',
    visible: true,
    locked: false,
    fill: '#ff0000',
    stroke: 'none',
    strokeWidth: 2,
    opacity: 1,
    rotation: 0,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    rx: 0,
  };

  // Overlapping rect
  const rect2: RectShape = {
    id: 'rect-2',
    type: 'rect',
    name: 'Rect 2',
    visible: true,
    locked: false,
    fill: '#0000ff',
    stroke: 'none',
    strokeWidth: 2,
    opacity: 1,
    rotation: 0,
    x: 50,
    y: 50,
    width: 100,
    height: 100,
    rx: 0,
  };

  it('fails with less than 2 shapes', () => {
    const result = applyBooleanOp([rect1], 'union');
    expect(result).toBeNull();
  });

  it('performs Union on overlapping shapes', () => {
    const result = applyBooleanOp([rect1, rect2], 'union');
    expect(result).not.toBeNull();
    expect(result!.type).toBe('path');
    expect(result!.name).toBe('Union 2');
    expect(result!.fill).toBe('#ff0000'); // Takes bottom styling
    expect(result!.d).toContain('M');
  });

  it('performs Subtraction on overlapping shapes', () => {
    const result = applyBooleanOp([rect1, rect2], 'subtract');
    expect(result).not.toBeNull();
    expect(result!.type).toBe('path');
    expect(result!.name).toBe('Soustraction 2');
    expect(result!.d).toContain('M');
  });

  it('performs Intersection on overlapping shapes', () => {
    const result = applyBooleanOp([rect1, rect2], 'intersect');
    expect(result).not.toBeNull();
    expect(result!.type).toBe('path');
    expect(result!.name).toBe('Intersection 2');
  });

  it('performs Exclusion (XOR) on overlapping shapes', () => {
    const result = applyBooleanOp([rect1, rect2], 'exclude');
    expect(result).not.toBeNull();
    expect(result!.type).toBe('path');
    expect(result!.name).toBe('Exclusion 2');
  });
});
