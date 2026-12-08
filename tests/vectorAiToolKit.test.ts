import { beforeAll, describe, expect, it } from 'vitest';
import {
  toolArrangeNodes,
  toolBooleanOperation,
  toolCloneNodes,
  toolConvertToComponents,
  toolCreateInstance,
  toolDeleteNodes,
  toolDetachInstance,
  toolExportSvg,
  toolFindNodes,
  toolGetBounds,
  toolGetNode,
  toolGetPageTree,
  toolGetSelection,
  toolGroupNodes,
  toolListComponents,
  toolQueryNodes,
  toolReparentNode,
  toolSetEffects,
  toolSetFill,
  toolSetLayout,
  toolSetRadius,
  toolSetStroke,
  toolSetText,
  toolSetTextProperties,
  toolToJsx,
  toolUngroupNodes,
  toolUpdateNode,
} from '../../src/renderer/src/views/vector/aiToolKit';
import {
  createDocument,
  type FrameShape,
  type RectShape,
  type TextShape,
  type VectorDocument,
} from '../../src/renderer/src/views/vector/types';

function rect(partial: Partial<RectShape> = {}): RectShape {
  return {
    id: 'rect-1',
    type: 'rect',
    name: 'Carte',
    visible: true,
    locked: false,
    fill: '#18181b',
    stroke: 'none',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 10,
    y: 10,
    width: 100,
    height: 40,
    rx: 8,
    ...partial,
  };
}

function text(partial: Partial<TextShape> = {}): TextShape {
  return {
    id: 'text-1',
    type: 'text',
    name: 'Titre',
    visible: true,
    locked: false,
    fill: '#f4f4f5',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 20,
    y: 20,
    text: 'Bonjour',
    fontSize: 16,
    fontFamily: 'Inter, sans-serif',
    fontWeight: 500,
    ...partial,
  };
}

function frame(partial: Partial<FrameShape> = {}): FrameShape {
  return {
    id: 'frame-1',
    type: 'frame',
    name: 'Écran',
    visible: true,
    locked: false,
    fill: '#09090b',
    stroke: 'none',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    rx: 12,
    clip: true,
    children: [],
    ...partial,
  };
}

function doc(shapes: VectorDocument['shapes']): VectorDocument {
  return { ...createDocument(), width: 400, height: 300, shapes };
}

describe('Vector Studio AI tool kit (OpenPencil tool parity)', () => {
  beforeAll(() => {
    const path = {
      d: '',
      setAttribute(name: string, value: string) {
        if (name === 'd') this.d = value;
      },
      getTotalLength: () => 100,
      getPointAtLength(offset: number) {
        const matches = this.d.match(/-?\d+(\.\d+)?/g) ?? [];
        const nums = matches.map(Number).filter(Number.isFinite);
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = 0; i + 1 < nums.length; i += 2) {
          minX = Math.min(minX, nums[i]);
          maxX = Math.max(maxX, nums[i]);
          minY = Math.min(minY, nums[i + 1]);
          maxY = Math.max(maxY, nums[i + 1]);
        }
        if (!Number.isFinite(minX)) return { x: offset, y: offset };
        const t = offset / 100;
        return {
          x: (minX + maxX) / 2 + ((maxX - minX) / 2) * Math.cos(t * Math.PI * 2),
          y: (minY + maxY) / 2 + ((maxY - minY) / 2) * Math.sin(t * Math.PI * 2),
        };
      },
    };
    const svg = { style: {}, appendChild: () => {}, removeChild: () => {}, isConnected: true };
    global.document = {
      createElementNS: (_ns: string, name: string) => (name === 'svg' ? svg : path),
      body: { appendChild: () => {} },
    } as unknown as Document;
  });

  it('reads selection, nodes, trees, matches and bounds', () => {
    const document = doc([frame({ children: [rect(), text()] })]);

    const selection = toolGetSelection(document, ['rect-1']);
    expect(selection.success).toBe(true);
    expect(selection.message).toContain('"id": "rect-1"');

    const node = toolGetNode(document, 'frame-1', 1);
    expect(node.success).toBe(true);
    expect(node.message).toContain('"children"');

    const tree = toolGetPageTree(document, 2);
    expect(tree.message).toContain('"page"');

    const found = toolFindNodes(document, { type: 'text' });
    expect(found.message).toContain('"count": 1');

    const queried = toolQueryNodes(document, { hasAutoLayout: false, visible: true });
    expect(queried.success).toBe(true);

    const bounds = toolGetBounds(document, ['rect-1', 'text-1']);
    expect(bounds.message).toContain('"width"');
  });

  it('modifies node properties, fill, stroke, text, radius, layout and effects', () => {
    let document = doc([frame({ children: [rect(), text()] })]);

    document = toolUpdateNode(document, 'rect-1', { name: 'Panneau', x: 24, fill: '#27272a' }).doc;
    expect(document.shapes[0].type).toBe('frame');

    document = toolSetFill(document, 'rect-1', '#6366f1', '#0ea5e9', 'left-right').doc;
    const filled = document.shapes[0] as FrameShape;
    const child = filled.children[0] as RectShape;
    expect(child.fill).toBe('#6366f1');
    expect(child.gradient?.angle).toBe(0);

    document = toolSetStroke(document, 'rect-1', '#3f3f46', 2).doc;
    expect((document.shapes[0] as FrameShape).children[0]).toMatchObject({ stroke: '#3f3f46', strokeWidth: 2 });

    document = toolSetText(document, 'text-1', 'Nouveau titre').doc;
    document = toolSetTextProperties(document, 'text-1', { fontSize: 24, fontWeight: 700, textAlign: 'center' }).doc;
    expect((document.shapes[0] as FrameShape).children[1]).toMatchObject({ text: 'Nouveau titre', fontSize: 24, fontWeight: 700 });

    document = toolSetRadius(document, 'frame-1', 20).doc;
    expect((document.shapes[0] as FrameShape).rx).toBe(20);

    document = toolSetLayout(document, 'frame-1', { direction: 'row', gap: 8, padding: 12, align: 'center' }).doc;
    expect((document.shapes[0] as FrameShape).autoLayout).toMatchObject({ direction: 'row', gap: 8, padding: 12, align: 'center' });

    document = toolSetEffects(document, 'frame-1', { shadow: { x: 0, y: 4, blur: 12, color: 'rgba(0,0,0,0.5)' }, blur: 2 }).doc;
    expect(document.shapes[0].shadow).toBeDefined();
    expect(document.shapes[0].blur).toBe(2);

    document = toolDeleteNodes(document, ['text-1']).doc;
    expect((document.shapes[0] as FrameShape).children).toHaveLength(1);
  });

  it('groups, ungroups, clones and reparents layers', () => {
    let document = doc([rect({ id: 'a' }), rect({ id: 'b', x: 120 }), frame({ id: 'target', x: 300 })]);

    document = toolGroupNodes(document, ['a', 'b']).doc;
    const group = document.shapes[0];
    expect(group.type).toBe('group');
    const groupId = group.id;

    document = toolUngroupNodes(document, [groupId]).doc;
    expect(document.shapes.some((shape) => shape.type === 'group')).toBe(false);

    document = toolCloneNodes(document, ['a'], 20, 20).doc;
    expect(document.shapes).toHaveLength(4);

    document = toolReparentNode(document, 'a', 'target').doc;
    const target = document.shapes.find((shape) => shape.id === 'target') as FrameShape;
    expect(target.children.some((shape) => shape.id === 'a')).toBe(true);
  });

  it('converts components, creates and detaches instances', () => {
    let document = doc([frame({ id: 'master', name: 'Bouton', children: [rect()] })]);

    document = toolConvertToComponents(document, ['master']).doc;
    expect(document.shapes[0].isComponent).toBe(true);

    const listed = toolListComponents(document);
    expect(listed.message).toContain('"count": 1');

    const created = toolCreateInstance(document, 'master');
    expect(created.success).toBe(true);
    document = created.doc;
    const instanceId = created.affectedIds[0];
    expect(document.shapes.some((shape) => shape.id === instanceId && shape.type === 'instance')).toBe(true);

    document = toolDetachInstance(document, instanceId).doc;
    const detached = document.shapes.find((shape) => shape.id === instanceId);
    expect(detached?.type).not.toBe('instance');
  });

  it('arranges, combines, exports SVG and JSX', () => {
    let document = doc([rect({ id: 'a', x: 10 }), rect({ id: 'b', x: 50, y: 80 }), rect({ id: 'c', x: 120, y: 40 })]);
    document = toolArrangeNodes(document, ['a', 'b'], { align: 'left' }).doc;
    expect((document.shapes[0] as RectShape).x).toBe((document.shapes[1] as RectShape).x);

    document = toolArrangeNodes(document, ['a', 'b', 'c'], { distribute: 'horizontal' }).doc;
    expect(document.shapes).toHaveLength(3);

    const union = toolBooleanOperation(document, ['a', 'b'], 'union');
    expect(union.success).toBe(true);
    expect(union.doc.shapes).toHaveLength(2);

    const svg = toolExportSvg(document);
    expect(svg.message).toContain('<svg');

    const jsx = toolToJsx(document, ['c'], 'Panel');
    expect(jsx.message).toContain('export function Panel');
  });
});
