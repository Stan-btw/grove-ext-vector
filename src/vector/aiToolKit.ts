/**
 * Vector Studio — local AI tool kit, aligned with OpenPencil's core tool names.
 *
 * These are pure document transformations/readers. The editor hook handles the
 * few tools that need editor state (page switching, selection, undo).
 */

import type { AiToolResult } from './aiTools';
import { applyBooleanOp, type BooleanOp } from './booleanOps';
import { detachInstance, findComponentMaster, listComponents } from './components';
import { emitReactComponent } from './codeEmission';
import { shapeBBox, translateShape, unionBBox } from './geometry';
import { findAncestors, findNodeById, groupNodes, reparentNode, ungroupNode } from './sceneGraph';
import { documentToSvg } from './svg';
import {
  cloneShape,
  collectShapesDeep,
  makeShapeId,
  removeShapesDeep,
  shapeDefaults,
  updateShapesDeep,
  type BBox,
  type FrameShape,
  type GradientFill,
  type InstanceShape,
  type ShapeType,
  type TextShape,
  type VectorDocument,
  type VectorShape,
} from './types';

function ok(doc: VectorDocument, message: string, affectedIds: string[] = []): AiToolResult {
  return { success: true, message, doc, affectedIds };
}

function fail(doc: VectorDocument, message: string): AiToolResult {
  return { success: false, message, doc, affectedIds: [] };
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

function summary(shape: VectorShape) {
  const box = shapeBBox(shape);
  return {
    id: shape.id,
    name: shape.name,
    type: shape.type,
    x: rounded(box.x),
    y: rounded(box.y),
    width: rounded(box.width),
    height: rounded(box.height),
    visible: shape.visible,
    locked: shape.locked,
    ...(shape.type === 'text' ? { text: shape.text } : {}),
  };
}

function walk(shapes: VectorShape[], fn: (shape: VectorShape, parent: VectorShape | null) => void, parent: VectorShape | null = null) {
  for (const shape of shapes) {
    fn(shape, parent);
    if (shape.type === 'group' || shape.type === 'frame') walk(shape.children, fn, shape);
  }
}

function updateOne(
  doc: VectorDocument,
  id: string,
  updater: (shape: VectorShape) => VectorShape
): VectorDocument {
  return { ...doc, shapes: updateShapesDeep(doc.shapes, new Set([id]), updater) };
}

// ─── Read tools ──────────────────────────────────────────────────────────────

export function toolGetSelection(doc: VectorDocument, selectedIds: string[]): AiToolResult {
  const shapes = collectShapesDeep(doc.shapes, new Set(selectedIds));
  return ok(doc, JSON.stringify({ count: shapes.length, nodes: shapes.map(summary) }, null, 2), selectedIds);
}

export function toolGetNode(doc: VectorDocument, id: string, depth = 2): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape) return fail(doc, `Node "${id}" not found`);
  const serialize = (node: VectorShape, level: number): Record<string, unknown> => {
    const base = summary(node);
    if ((node.type === 'group' || node.type === 'frame') && level > 0) {
      return { ...base, children: node.children.map((child) => serialize(child, level - 1)) };
    }
    return base;
  };
  return ok(doc, JSON.stringify(serialize(shape, depth), null, 2), [id]);
}

export function toolGetPageTree(doc: VectorDocument, depth = Infinity): AiToolResult {
  const serialize = (shape: VectorShape, level: number): Record<string, unknown> => {
    const base = summary(shape);
    if ((shape.type === 'group' || shape.type === 'frame') && level < depth) {
      return { ...base, children: shape.children.map((child) => serialize(child, level + 1)) };
    }
    return base;
  };
  return ok(
    doc,
    JSON.stringify(
      {
        page: { width: doc.width, height: doc.height, background: doc.background },
        children: doc.shapes.map((shape) => serialize(shape, 0)),
      },
      null,
      2
    )
  );
}

export function toolFindNodes(
  doc: VectorDocument,
  params: { name?: string; type?: ShapeType; limit?: number } = {}
): AiToolResult {
  const name = params.name?.toLowerCase();
  const matches: VectorShape[] = [];
  walk(doc.shapes, (shape) => {
    if (params.type && shape.type !== params.type) return;
    if (name && !shape.name.toLowerCase().includes(name)) return;
    matches.push(shape);
  });
  const nodes = matches.slice(0, params.limit ?? matches.length).map(summary);
  return ok(doc, JSON.stringify({ count: matches.length, nodes }, null, 2), nodes.map((node) => node.id));
}

export function toolQueryNodes(
  doc: VectorDocument,
  params: { id?: string; type?: ShapeType; name?: string; visible?: boolean; locked?: boolean; hasAutoLayout?: boolean; limit?: number } = {}
): AiToolResult {
  const matches: VectorShape[] = [];
  walk(doc.shapes, (shape) => {
    if (params.id && shape.id !== params.id) return;
    if (params.type && shape.type !== params.type) return;
    if (params.name && !shape.name.toLowerCase().includes(params.name.toLowerCase())) return;
    if (params.visible !== undefined && shape.visible !== params.visible) return;
    if (params.locked !== undefined && shape.locked !== params.locked) return;
    if (params.hasAutoLayout !== undefined && (shape.type === 'frame' && !!shape.autoLayout) !== params.hasAutoLayout) return;
    matches.push(shape);
  });
  const nodes = matches.slice(0, params.limit ?? 1000).map(summary);
  return ok(doc, JSON.stringify({ count: matches.length, nodes }, null, 2), nodes.map((node) => node.id));
}

export function toolGetBounds(doc: VectorDocument, ids?: string[]): AiToolResult {
  const shapes = ids?.length ? collectShapesDeep(doc.shapes, new Set(ids)) : doc.shapes;
  if (shapes.length === 0) return fail(doc, 'No layers in scope');
  const box: BBox = unionBBox(shapes.map(shapeBBox));
  return ok(doc, JSON.stringify({ x: rounded(box.x), y: rounded(box.y), width: rounded(box.width), height: rounded(box.height) }, null, 2), ids);
}

export function toolListComponents(doc: VectorDocument): AiToolResult {
  const components = listComponents(doc.shapes).map((master) => summary(master));
  return ok(doc, JSON.stringify({ count: components.length, components }, null, 2));
}

// ─── Modify tools ────────────────────────────────────────────────────────────

const ALLOWED_UPDATE_KEYS = new Set([
  'name',
  'visible',
  'locked',
  'x',
  'y',
  'width',
  'height',
  'rotation',
  'opacity',
  'fill',
  'stroke',
  'strokeWidth',
  'rx',
  'text',
  'fontSize',
  'fontFamily',
  'fontWeight',
  'textAlign',
  'lineHeight',
  'letterSpacing',
  'shadow',
  'blur',
]);

export function toolUpdateNode(doc: VectorDocument, id: string, patch: Record<string, unknown>): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape) return fail(doc, `Node "${id}" not found`);
  const safe = Object.fromEntries(Object.entries(patch).filter(([key]) => ALLOWED_UPDATE_KEYS.has(key)));
  if (Object.keys(safe).length === 0) return fail(doc, 'No editable properties supplied');
  const next = updateOne(doc, id, (current) => ({ ...current, ...safe }) as VectorShape);
  return ok(next, JSON.stringify({ id, updated: Object.keys(safe) }, null, 2), [id]);
}

export function toolSetFill(
  doc: VectorDocument,
  id: string,
  color: string,
  colorEnd?: string,
  gradient?: 'top-bottom' | 'bottom-top' | 'left-right' | 'right-left'
): AiToolResult {
  if (!findNodeById(doc.shapes, id)) return fail(doc, `Node "${id}" not found`);
  const angle = gradient === 'bottom-top' ? 270 : gradient === 'right-left' ? 180 : gradient === 'left-right' ? 0 : 90;
  const next = updateOne(doc, id, (shape) => {
    if (colorEnd && gradient) {
      const gradientFill: GradientFill = {
        type: 'linear',
        angle,
        stops: [
          { offset: 0, color },
          { offset: 1, color: colorEnd },
        ],
      };
      return { ...shape, fill: color, gradient: gradientFill };
    }
    return { ...shape, fill: color, gradient: undefined };
  });
  return ok(next, `Fill ${color}${colorEnd && gradient ? ` → ${colorEnd} (${gradient})` : ''} applied.`, [id]);
}

export function toolSetStroke(doc: VectorDocument, id: string, color: string, weight = 1): AiToolResult {
  if (!findNodeById(doc.shapes, id)) return fail(doc, `Node "${id}" not found`);
  const next = updateOne(doc, id, (shape) => ({ ...shape, stroke: color, strokeWidth: weight }));
  return ok(next, `Stroke ${color} (${weight}px) applied.`, [id]);
}

export function toolSetText(doc: VectorDocument, id: string, text: string): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape) return fail(doc, `Node "${id}" not found`);
  if (shape.type !== 'text') return fail(doc, `Node "${id}" is not a text layer`);
  const next = updateOne(doc, id, (current) => ({ ...(current as TextShape), text }));
  return ok(next, 'Text updated.', [id]);
}

export function toolSetTextProperties(
  doc: VectorDocument,
  id: string,
  props: Partial<Pick<TextShape, 'fontSize' | 'fontFamily' | 'fontWeight' | 'textAlign' | 'lineHeight' | 'letterSpacing'>>
): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape) return fail(doc, `Node "${id}" not found`);
  if (shape.type !== 'text') return fail(doc, `Node "${id}" is not a text layer`);
  const allowed = ['fontSize', 'fontFamily', 'fontWeight', 'textAlign', 'lineHeight', 'letterSpacing'] as const;
  const safe = Object.fromEntries(
    Object.entries(props).filter(([key]) => (allowed as readonly string[]).includes(key))
  );
  const next = updateOne(doc, id, (current) => ({ ...current, ...safe }) as VectorShape);
  return ok(next, `Text properties updated: ${Object.keys(safe).join(', ')}`, [id]);
}

export function toolSetRadius(doc: VectorDocument, id: string, radius: number): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape) return fail(doc, `Node "${id}" not found`);
  if (shape.type !== 'rect' && shape.type !== 'frame') return fail(doc, `Node "${id}" has no corner radius`);
  const next = updateOne(doc, id, (current) => ({ ...current, rx: radius }) as VectorShape);
  return ok(next, `Corner radius ${radius}px applied.`, [id]);
}

export function toolSetLayout(
  doc: VectorDocument,
  id: string,
  params: { direction?: 'row' | 'column'; gap?: number; padding?: number; align?: 'start' | 'center' | 'end'; remove?: boolean }
): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape) return fail(doc, `Node "${id}" not found`);
  if (shape.type !== 'frame') return fail(doc, `Node "${id}" is not a frame`);
  const next = updateOne(doc, id, (current) => {
    const frame = current as FrameShape;
    if (params.remove) return { ...frame, autoLayout: undefined };
    return {
      ...frame,
      autoLayout: {
        direction: params.direction ?? frame.autoLayout?.direction ?? 'column',
        gap: params.gap ?? frame.autoLayout?.gap ?? 12,
        padding: params.padding ?? frame.autoLayout?.padding ?? 16,
        align: params.align ?? frame.autoLayout?.align ?? 'start',
      },
    };
  });
  return ok(next, `Auto-layout ${params.remove ? 'removed' : 'applied'}.`, [id]);
}

export function toolSetEffects(
  doc: VectorDocument,
  id: string,
  params: { shadow?: { x: number; y: number; blur: number; color: string } | null; blur?: number | null }
): AiToolResult {
  if (!findNodeById(doc.shapes, id)) return fail(doc, `Node "${id}" not found`);
  const next = updateOne(doc, id, (shape) => ({
    ...shape,
    ...(params.shadow !== undefined ? { shadow: params.shadow ?? undefined } : {}),
    ...(params.blur !== undefined ? { blur: params.blur ?? undefined } : {}),
  }));
  return ok(next, 'Effects updated.', [id]);
}

// ─── Structure tools ─────────────────────────────────────────────────────────

export function toolDeleteNodes(doc: VectorDocument, ids: string[]): AiToolResult {
  if (ids.length === 0) return fail(doc, 'No node ids supplied');
  return ok({ ...doc, shapes: removeShapesDeep(doc.shapes, new Set(ids)) }, `${ids.length} layer(s) deleted.`);
}

export function toolReparentNode(doc: VectorDocument, id: string, parentId: string): AiToolResult {
  if (!findNodeById(doc.shapes, id)) return fail(doc, `Node "${id}" not found`);
  const parent = findNodeById(doc.shapes, parentId);
  if (!parent || (parent.type !== 'frame' && parent.type !== 'group')) {
    return fail(doc, `Parent "${parentId}" is not a frame or group`);
  }
  const ancestors = findAncestors(doc.shapes, parentId) ?? [];
  if (ancestors.some((ancestor) => ancestor.id === id)) return fail(doc, 'Cannot reparent a node into its own descendant');
  return ok({ ...doc, shapes: reparentNode(doc.shapes, id, parentId) }, `Moved "${id}" into "${parentId}".`, [id]);
}

export function toolGroupNodes(doc: VectorDocument, ids: string[]): AiToolResult {
  if (ids.length < 2) return fail(doc, 'Need at least 2 top-level nodes to group');
  const result = groupNodes(doc.shapes, ids);
  if (!result.group) return fail(doc, 'Grouping failed; nodes must share the top level');
  return ok({ ...doc, shapes: result.shapes }, `Grouped ${ids.length} layers.`, [result.group.id]);
}

export function toolUngroupNodes(doc: VectorDocument, ids: string[]): AiToolResult {
  let shapes = doc.shapes;
  const released: string[] = [];
  for (const id of ids) {
    const shape = findNodeById(shapes, id);
    if (!shape || shape.type !== 'group') continue;
    released.push(...shape.children.map((child) => child.id));
    shapes = ungroupNode(shapes, id);
  }
  if (released.length === 0) return fail(doc, 'No groups found for those ids');
  return ok({ ...doc, shapes }, `Ungrouped ${ids.length} group(s).`, released);
}

export function toolCloneNodes(doc: VectorDocument, ids: string[], offsetX = 16, offsetY = 16): AiToolResult {
  const sources = collectShapesDeep(doc.shapes, new Set(ids));
  if (sources.length === 0) return fail(doc, 'No nodes found');
  const clones = sources.map((shape) => ({ ...cloneShape(translateShape(shape, offsetX, offsetY)), name: `${shape.name} copie` }));
  return ok({ ...doc, shapes: [...doc.shapes, ...clones] }, `${clones.length} layer(s) cloned.`, clones.map((clone) => clone.id));
}

export function toolConvertToComponents(doc: VectorDocument, ids: string[]): AiToolResult {
  const converted: string[] = [];
  const shapes = updateShapesDeep(doc.shapes, new Set(ids), (shape) => {
    if ((shape.type === 'frame' || shape.type === 'group') && !shape.isComponent) {
      converted.push(shape.id);
      return { ...shape, isComponent: true };
    }
    return shape;
  });
  if (converted.length === 0) return fail(doc, 'No frame or group could be converted');
  return ok({ ...doc, shapes }, `${converted.length} component(s) created.`, converted);
}

export function toolCreateInstance(
  doc: VectorDocument,
  componentId: string,
  x?: number,
  y?: number
): AiToolResult {
  const master = findComponentMaster(doc.shapes, componentId);
  if (!master) return fail(doc, `Component "${componentId}" not found`);
  const box = shapeBBox(master);
  const instance: InstanceShape = {
    ...shapeDefaults(),
    id: makeShapeId(),
    type: 'instance',
    name: master.name,
    componentId: master.id,
    x: x ?? Math.round(box.x + box.width + 24),
    y: y ?? Math.round(box.y),
    width: box.width,
    height: box.height,
    overrides: {},
  };
  return ok({ ...doc, shapes: [...doc.shapes, instance] }, `Instance of "${master.name}" created.`, [instance.id]);
}

export function toolDetachInstance(doc: VectorDocument, id: string): AiToolResult {
  const shape = findNodeById(doc.shapes, id);
  if (!shape || shape.type !== 'instance') return fail(doc, `Instance "${id}" not found`);
  const master = findComponentMaster(doc.shapes, shape.componentId);
  if (!master) return fail(doc, `Component "${shape.componentId}" not found`);
  const next = updateOne(doc, id, () => detachInstance(shape, master));
  return ok(next, 'Instance detached.', [id]);
}

// ─── Arrange & vector ────────────────────────────────────────────────────────

export function toolArrangeNodes(
  doc: VectorDocument,
  ids: string[],
  params: { align?: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'; distribute?: 'horizontal' | 'vertical' }
): AiToolResult {
  const shapes = collectShapesDeep(doc.shapes, new Set(ids));
  if (shapes.length === 0) return fail(doc, 'No nodes found');
  const target = unionBBox(shapes.map(shapeBBox));
  const offsets = new Map<string, { dx: number; dy: number }>();
  const boxes = shapes.map((shape) => ({ shape, box: shapeBBox(shape) }));

  if (params.align) {
    for (const { shape, box } of boxes) {
      let dx = 0;
      let dy = 0;
      if (params.align === 'left') dx = target.x - box.x;
      else if (params.align === 'center') dx = target.x + (target.width - box.width) / 2 - box.x;
      else if (params.align === 'right') dx = target.x + target.width - (box.x + box.width);
      else if (params.align === 'top') dy = target.y - box.y;
      else if (params.align === 'middle') dy = target.y + (target.height - box.height) / 2 - box.y;
      else dy = target.y + target.height - (box.y + box.height);
      offsets.set(shape.id, { dx, dy });
    }
  } else if (params.distribute) {
    const axis = params.distribute === 'horizontal' ? 'x' : 'y';
    const entries = boxes
      .map(({ shape, box }) => ({ shape, center: axis === 'x' ? box.x + box.width / 2 : box.y + box.height / 2 }))
      .sort((a, b) => a.center - b.center);
    const first = entries[0].center;
    const step = (entries[entries.length - 1].center - first) / Math.max(1, entries.length - 1);
    entries.forEach((entry, index) => {
      const delta = first + step * index - entry.center;
      offsets.set(entry.shape.id, axis === 'x' ? { dx: delta, dy: 0 } : { dx: 0, dy: delta });
    });
  } else {
    return fail(doc, 'Specify align or distribute');
  }

  const next = {
    ...doc,
    shapes: updateShapesDeep(doc.shapes, new Set(offsets.keys()), (shape) => {
      const offset = offsets.get(shape.id);
      return offset ? translateShape(shape, offset.dx, offset.dy) : shape;
    }),
  };
  return ok(next, `Arranged ${shapes.length} layer(s).`, ids);
}

export function toolBooleanOperation(doc: VectorDocument, ids: string[], op: BooleanOp): AiToolResult {
  const targets = collectShapesDeep(doc.shapes, new Set(ids));
  if (targets.length < 2) return fail(doc, 'Need at least 2 shapes');
  const result = applyBooleanOp(targets, op);
  if (!result) return fail(doc, 'Boolean operation failed');
  const rest = doc.shapes.filter((shape) => !ids.includes(shape.id));
  return ok({ ...doc, shapes: [...rest, result] }, `Boolean ${op} applied.`, [result.id]);
}

export function toolExportSvg(doc: VectorDocument): AiToolResult {
  return ok(doc, `\`\`\`svg\n${documentToSvg(doc)}\n\`\`\``);
}

export function toolToJsx(doc: VectorDocument, ids?: string[], componentName = 'VectorComponent'): AiToolResult {
  const shapes = ids?.length ? collectShapesDeep(doc.shapes, new Set(ids)) : doc.shapes;
  return ok(doc, `\`\`\`jsx\n${emitReactComponent(shapes, componentName)}\n\`\`\``);
}
