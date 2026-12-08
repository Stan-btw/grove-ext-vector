import { beforeAll, describe, expect, it } from 'vitest';
import { parseSvgCode, documentToSvg } from '../../src/renderer/src/views/vector/svg';
import type { VectorDocument, RectShape, EllipseShape, TextShape } from '../../src/renderer/src/views/vector/types';

// Mock XML element tree for the Node test environment
class MockElement {
  tagName: string;
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  textContent = '';

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] !== undefined ? this.attributes[name] : null;
  }

  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }

  querySelector(selector: string): MockElement | null {
    if (selector === 'parsererror') return null; // No syntax error simulation
    const isAttrSelector = selector.includes('[');
    let tagSearch = selector.toLowerCase();
    let attrName = '';
    let attrValue = '';

    if (isAttrSelector) {
      const match = /([^[]+)\[([^=]+)="([^"]+)"\]/.exec(selector);
      if (match) {
        tagSearch = match[1].trim().toLowerCase();
        attrName = match[2].trim();
        attrValue = match[3].trim();
      }
    }

    const walk = (el: MockElement): MockElement | null => {
      const tagMatch = el.tagName.toLowerCase() === tagSearch;
      const attrMatch = !isAttrSelector || el.getAttribute(attrName) === attrValue;
      if (tagMatch && attrMatch) return el;
      for (const child of el.children) {
        const found = walk(child);
        if (found) return found;
      }
      return null;
    };
    return walk(this);
  }

  querySelectorAll(selector: string): MockElement[] {
    const selectors = selector.split(',').map((s) => s.trim().toLowerCase());
    const results: MockElement[] = [];
    const walk = (el: MockElement) => {
      if (selectors.includes(el.tagName.toLowerCase())) {
        results.push(el);
      }
      for (const child of el.children) {
        walk(child);
      }
    };
    for (const child of this.children) {
      walk(child);
    }
    return results;
  }
}

function parseXml(xml: string): MockElement {
  const root = new MockElement('svg');
  const stack: MockElement[] = [root];
  const tagReg = /<(\/?[a-zA-Z0-9:-]+)([^>]*?)>|([^<]+)/g;
  let match;
  while ((match = tagReg.exec(xml)) !== null) {
    const [_, tagName, attrsStr, text] = match;
    if (tagName) {
      if (tagName.startsWith('/')) {
        if (stack.length > 1) stack.pop();
      } else {
        const isSelfClosing = attrsStr.endsWith('/');
        const cleanTagName = tagName.replace('/', '');
        const el = new MockElement(cleanTagName);

        const attrReg = /([a-zA-Z0-9:-]+)=["']([^"']*)["']/g;
        let attrMatch;
        const attrsClean = attrsStr.replace(/\/$/, '');
        while ((attrMatch = attrReg.exec(attrsClean)) !== null) {
          el.setAttribute(attrMatch[1], attrMatch[2]);
        }

        const parent = stack[stack.length - 1];
        parent.children.push(el);

        if (!isSelfClosing) {
          stack.push(el);
        }
      }
    } else if (text) {
      const parent = stack[stack.length - 1];
      parent.textContent = (parent.textContent || '') + text.trim();
    }
  }
  return root.children[0] || root;
}

class MockDOMParser {
  parseFromString(xml: string) {
    const docElement = parseXml(xml);
    return {
      documentElement: docElement,
      querySelector: (sel: string) => docElement.querySelector(sel),
    };
  }
}

describe('Vector Studio SVG parsing & serialization', () => {
  beforeAll(() => {
    global.DOMParser = MockDOMParser as any;
  });

  it('parses valid simple SVG rect and ellipse', () => {
    const code = `
      <svg width="800" height="600">
        <rect x="50" y="50" width="100" height="100" fill="#ff0000" rx="10" />
        <ellipse cx="200" cy="200" rx="50" ry="30" fill="#00ff00" />
      </svg>
    `;
    const result = parseSvgCode(code);
    expect(result.errors).toHaveLength(0);
    expect(result.width).toBe(800);
    expect(result.height).toBe(600);
    expect(result.shapes).toHaveLength(2);

    const rect = result.shapes[0] as RectShape;
    expect(rect.type).toBe('rect');
    expect(rect.x).toBe(50);
    expect(rect.y).toBe(50);
    expect(rect.width).toBe(100);
    expect(rect.rx).toBe(10);
    expect(rect.fill).toBe('#ff0000');

    const ellipse = result.shapes[1] as EllipseShape;
    expect(ellipse.type).toBe('ellipse');
    expect(ellipse.x).toBe(150); // cx - rx = 200 - 50 = 150
    expect(ellipse.y).toBe(170); // cy - ry = 200 - 30 = 170
    expect(ellipse.width).toBe(100);
    expect(ellipse.height).toBe(60);
    expect(ellipse.fill).toBe('#00ff00');
  });

  it('parses SVG text layers and tspans', () => {
    const code = `
      <text x="100" y="100" font-size="16" font-family="Arial" font-weight="700">
        <tspan>Hello</tspan>
        <tspan>World</tspan>
      </text>
    `;
    const result = parseSvgCode(code);
    expect(result.errors).toHaveLength(0);
    expect(result.shapes).toHaveLength(1);

    const text = result.shapes[0] as TextShape;
    expect(text.type).toBe('text');
    expect(text.x).toBe(100);
    expect(text.y).toBe(100);
    expect(text.fontSize).toBe(16);
    expect(text.fontWeight).toBe(700);
    expect(text.fontFamily).toBe('Arial');
    expect(text.text).toContain('Hello\nWorld');
  });

  it('ignores background rectangles and handles defs/gradients', () => {
    const code = `
      <svg width="400" height="400">
        <defs>
          <linearGradient id="grad-1" data-angle="90" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="100%" stop-color="#000000" />
          </linearGradient>
        </defs>
        <rect data-grove="background" fill="#e2e8f0" />
        <rect x="0" y="0" width="10" height="10" fill="url(#grad-1)" />
      </svg>
    `;
    const result = parseSvgCode(code);
    expect(result.errors).toHaveLength(0);
    expect(result.background).toBe('#e2e8f0');
    // Only the second rect is parsed as a shape
    expect(result.shapes).toHaveLength(1);
    const rect = result.shapes[0] as RectShape;
    expect(rect.fill).toBe('#ffffff'); // Solid fallback color is first stop color
    expect(rect.gradient).toBeDefined();
    expect(rect.gradient!.type).toBe('linear');
    expect(rect.gradient!.angle).toBe(90);
    expect(rect.gradient!.stops).toHaveLength(2);
  });

  it('runs round-trip documentToSvg and parseSvgCode successfully', () => {
    const doc: VectorDocument = {
      width: 600,
      height: 400,
      background: '#fafafa',
      shapes: [
        {
          id: 'shape-1',
          type: 'rect',
          name: 'My Rect',
          visible: true,
          locked: false,
          fill: '#0000ff',
          stroke: 'none',
          strokeWidth: 0,
          opacity: 1,
          rotation: 0,
          x: 20,
          y: 20,
          width: 80,
          height: 80,
          rx: 4,
        },
      ],
    };
    const serialized = documentToSvg(doc, undefined, true);
    const parsedResult = parseSvgCode(serialized);
    expect(parsedResult.errors).toHaveLength(0);
    expect(parsedResult.shapes).toHaveLength(1);
    const parsedRect = parsedResult.shapes[0] as RectShape;
    expect(parsedRect.type).toBe('rect');
    expect(parsedRect.x).toBe(20);
    expect(parsedRect.y).toBe(20);
    expect(parsedRect.width).toBe(80);
    expect(parsedRect.fill).toBe('#0000ff');
  });
});
