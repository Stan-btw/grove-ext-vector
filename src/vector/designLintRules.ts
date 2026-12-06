/**
 * Vector Studio — lint rules, ported from OpenPencil's `packages/core/src/lint`.
 * The rule ids and semantics intentionally match OpenPencil so reports, presets
 * and the AI `lint`/`lint_fix` tools stay compatible.
 */

import { canonicalColor, compositeColor, contrastRatio, parseColor, type Rgba } from './designColor';
import { shapeBBox } from './geometry';
import type { Rule, RuleContext, LintNode } from './designLintTypes';

export function defineRule(definition: {
  meta: Omit<Rule['meta'], 'severity'> & { severity?: Rule['meta']['severity'] };
  match?: string[];
  check: (node: LintNode, context: RuleContext) => void;
}): Rule {
  return {
    meta: { severity: 'warning', ...definition.meta },
    match: definition.match,
    check: definition.check,
  };
}

/** OpenPencil's default-name heuristic, shared with the inspector naming flow. */
export function isDefaultName(name: string): boolean {
  return /^(Frame|Rectangle|Ellipse|Line|Text|Group|Vector|Polygon|Star|Section|Component|Instance|Slice|Groupe|Forme|Calque|Bouton|Carte|Champ)(\s*\d*)?$/i.test(
    name
  );
}

/** Lowercase words, split at separators and camelCase humps. */
export function nameWords(name: string): string[] {
  return name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter(Boolean);
}

export function isMultipleOf(value: number, base: number, tolerance = 0.01): boolean {
  if (base === 0) return false;
  const remainder = value % base;
  return remainder < tolerance || base - remainder < tolerance;
}

/** Candidate closest to `value`; ties go to the larger candidate. */
export function nearestValue(value: number, candidates: Iterable<number>): number | null {
  let best: number | null = null;
  for (const candidate of candidates) {
    if (best === null) best = candidate;
    const distance = Math.abs(candidate - value);
    const bestDistance = Math.abs(best - value);
    if (distance < bestDistance || (distance === bestDistance && candidate > best)) best = candidate;
  }
  return best;
}

const SPACING_SCALE = [0, 1, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80, 96, 128];
const RADIUS_SCALE = [0, 2, 4, 6, 8, 12, 16, 20, 24, 32];
const PILL_RADIUS = 9999;
const COMPONENT_TREE_TYPES = new Set(['COMPONENT', 'COMPONENT_SET', 'INSTANCE']);
const BOX_TYPES = new Set(['frame', 'rect', 'ellipse', 'instance']);

export function ownsComponentTree(node: LintNode): boolean {
  return (
    COMPONENT_TREE_TYPES.has(node.type.toUpperCase()) ||
    node.isComponent ||
    node.type === 'instance'
  );
}

export function inComponentTree(node: LintNode): boolean {
  for (let current = node.parent; current; current = current.parent) {
    if (ownsComponentTree(current)) return true;
  }
  return false;
}

function nodeBox(node: LintNode) {
  return shapeBBox(node.shape);
}

function bboxContains(outer: { x: number; y: number; width: number; height: number }, inner: ReturnType<typeof nodeBox>, slack = 0.5): boolean {
  return (
    outer.x - slack <= inner.x &&
    outer.y - slack <= inner.y &&
    outer.x + outer.width + slack >= inner.x + inner.width &&
    outer.y + outer.height + slack >= inner.y + inner.height
  );
}

function bboxIntersects(a: ReturnType<typeof nodeBox>, b: ReturnType<typeof nodeBox>): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Solid fill as RGBA, null for gradients/images/none. */
function fillColor(node: LintNode): Rgba | null {
  if (node.shape.gradient || !node.fill || node.fill === 'none') return null;
  return parseColor(node.fill);
}

function hasVisibleChildren(node: LintNode): boolean {
  return node.children.length > 0;
}

interface Backdrop {
  color: Rgba | null;
}

function compositeCoats(base: Rgba, coats: Rgba[]): Rgba {
  let background = base;
  // Coats are collected nearest-first while climbing; paint farthest-first.
  for (let i = coats.length - 1; i >= 0; i -= 1) {
    background = compositeColor(coats[i], background);
  }
  return background;
}

function backdropFor(node: LintNode, context: RuleContext, pageBackground: Rgba | null): Backdrop {
  const textBox = nodeBox(node);
  const coats: Rgba[] = [];
  let branch = node;

  for (let parent = context.getParent(node); parent; parent = context.getParent(parent)) {
    const children = context.getChildren(parent);
    const index = children.findIndex((child) => child.id === branch.id);
    for (let i = index - 1; i >= 0; i -= 1) {
      const sibling = children[i];
      if (!sibling.visible || sibling.opacity <= 0 || sibling.type === 'text') continue;
      const box = nodeBox(sibling);
      const covers = bboxContains(box, textBox);
      if (!covers) {
        if (bboxIntersects(box, textBox)) return { color: null };
        continue;
      }
      if (!BOX_TYPES.has(sibling.type) || hasVisibleChildren(sibling)) return { color: null };
      const color = fillColor(sibling);
      if (!color) continue;
      const alpha = color.a * sibling.opacity;
      if (alpha <= 0) continue;
      if (alpha >= 0.999) return { color: compositeCoats({ ...color, a: 1 }, coats) };
      coats.push({ ...color, a: alpha });
    }

    const parentColor = fillColor(parent);
    if (parentColor && parent.opacity > 0) {
      const alpha = parentColor.a * parent.opacity;
      if (alpha >= 0.999) return { color: compositeCoats({ ...parentColor, a: 1 }, coats) };
      if (alpha > 0) coats.push({ ...parentColor, a: alpha });
    }
    branch = parent;
  }

  if (!pageBackground) return { color: null };
  return { color: compositeCoats(pageBackground, coats) };
}

function minContrast(style: { fontSize: number; fontWeight: number }): number {
  const large = style.fontSize >= 24 || (style.fontSize >= 18.66 && style.fontWeight >= 700);
  return large ? 3 : 4.5;
}

function colorHex(color: Rgba): string {
  return canonicalColor(`rgba(${Math.round(color.r)},${Math.round(color.g)},${Math.round(color.b)},${color.a})`) ?? '#000000';
}

// ─── Rules ───────────────────────────────────────────────────────────────────

const noHardcodedColors = defineRule({
  meta: {
    id: 'no-hardcoded-colors',
    category: 'design-tokens',
    severity: 'info',
    description: 'Colors that match a token should be bound to it',
  },
  check(node, context) {
    const { colorsByHex } = context.variables;
    if (colorsByHex.size === 0) return;
    const check = (paint: string, field: 'fill' | 'stroke', bound: string | undefined) => {
      if (!paint || paint === 'none') return;
      if (field === 'fill' && node.shape.gradient) return;
      if (bound) return;
      const color = canonicalColor(paint);
      if (!color) return;
      const token = colorsByHex.get(color.toLowerCase());
      if (!token) return;
      context.report({
        node,
        message: `Hardcoded ${field} color ${color} matches token "${token.name}"`,
        suggest: `Bind ${field} to "${token.name}"`,
        data: {
          paint: field,
          color,
          variableId: token.id,
          variableName: token.name,
        },
        fix: {
          kind: 'bind-variable',
          path: field === 'fill' ? 'fills/0/color' : 'strokes/0/color',
          variableId: token.id,
          variableName: token.name,
        },
      });
    };
    check(node.fill, 'fill', node.fillToken);
    check(node.stroke, 'stroke', node.strokeToken);
  },
});

const noDefaultNames = defineRule({
  meta: {
    id: 'no-default-names',
    category: 'naming',
    severity: 'info',
    description: 'Layers should have descriptive names',
  },
  check(node, context) {
    if (!isDefaultName(node.name)) return;
    const isSmallDecorative =
      ['rect', 'ellipse', 'line'].includes(node.type) && node.width < 24 && node.height < 24;
    if (isSmallDecorative) return;
    context.report({
      node,
      message: `Default layer name "${node.name}" is not descriptive`,
      suggest: 'Rename to describe the layer purpose',
      data: { name: node.name },
    });
  },
});

const preferAutoLayout = defineRule({
  meta: {
    id: 'prefer-auto-layout',
    category: 'layout',
    severity: 'info',
    description: 'Frames with multiple children should use auto layout',
  },
  match: ['frame'],
  check(node, context) {
    const config = context.getConfig() as { minChildren?: number } | undefined;
    const minChildren = config?.minChildren ?? 2;
    const children = context.getChildren(node).length;
    if (node.autoLayout || children < minChildren) return;
    context.report({
      node,
      message: `Frame with ${children} children doesn't use auto layout`,
      suggest: 'Add horizontal or vertical auto layout',
      data: { children },
    });
  },
});

const consistentSpacing = defineRule({
  meta: {
    id: 'consistent-spacing',
    category: 'layout',
    severity: 'info',
    description: 'Spacing should follow the spacing scale',
  },
  match: ['frame'],
  check(node, context) {
    if (!node.autoLayout) return;
    const config = context.getConfig() as { base?: number } | undefined;
    const base = config?.base ?? 4;
    const valid = (value: number) => SPACING_SCALE.includes(value) || isMultipleOf(value, base);
    const values = [
      ['gap', node.autoLayout.gap],
      ['padding', node.autoLayout.padding],
    ] as const;
    for (const [property, value] of values) {
      if (value <= 0 || valid(value)) continue;
      const step = base > 0 ? base : 1;
      const multiples = [Math.floor(value / step) * step, Math.ceil(value / step) * step];
      const suggested = nearestValue(
        value,
        [...SPACING_SCALE, ...multiples].filter((candidate) => candidate > 0)
      );
      context.report({
        node,
        message: `${property === 'gap' ? 'gap' : 'padding'} ${value}px is not in spacing scale`,
        suggest: `Use a spacing token or a multiple of ${base}px`,
        data: { property, value, base },
        suggestions:
          suggested === null ? undefined : [{ kind: 'set', changes: { [property]: suggested } }],
      });
    }
  },
});

const consistentRadius = defineRule({
  meta: {
    id: 'consistent-radius',
    category: 'layout',
    severity: 'info',
    description: 'Corner radius should follow the radius scale',
  },
  match: ['rect', 'frame'],
  check(node, context) {
    const radius = node.cornerRadius;
    if (radius <= 0 || radius === PILL_RADIUS || RADIUS_SCALE.includes(radius)) return;
    const pill = radius >= Math.min(node.width, node.height) / 2;
    const suggested = pill ? PILL_RADIUS : nearestValue(radius, RADIUS_SCALE.slice(1));
    context.report({
      node,
      message: `Corner radius ${radius}px is not in scale`,
      suggest: 'Use a radius token or a scale value',
      data: { radius },
      suggestions:
        suggested === null ? undefined : [{ kind: 'set', changes: { cornerRadius: suggested } }],
    });
  },
});

const colorContrast = defineRule({
  meta: {
    id: 'color-contrast',
    category: 'accessibility',
    severity: 'error',
    description: 'Text must have sufficient contrast against its background',
  },
  match: ['text'],
  check(node, context) {
    if (!node.text.trim()) return;
    if (node.shape.gradient) return;
    const foreground = parseColor(node.fill);
    if (!foreground || foreground.a <= 0) return;
    const pageBackground = parseColor(context.variables.pageBackground ?? null);
    const backdrop = backdropFor(node, context, pageBackground).color;
    if (!backdrop) return;
    const fg = compositeColor({ ...foreground, a: foreground.a * node.opacity }, backdrop);
    const ratio = contrastRatio(fg, backdrop);
    const required = minContrast({ fontSize: node.fontSize, fontWeight: node.fontWeight });
    if (ratio >= required) return;
    context.report({
      node,
      message: `Contrast ratio ${ratio.toFixed(2)}:1 is below WCAG AA`,
      suggest: 'Increase contrast between text and background',
      data: {
        ratio: Math.floor(ratio * 100) / 100,
        minRatio: required,
        foreground: colorHex(fg),
        background: colorHex(backdrop),
      },
    });
  },
});

const touchTargetSize = defineRule({
  meta: {
    id: 'touch-target-size',
    category: 'accessibility',
    severity: 'warning',
    description: 'Interactive elements should be large enough to tap',
  },
  match: ['frame', 'rect', 'ellipse', 'instance'],
  check(node, context) {
    const CONTROL_WORDS = new Set([
      'button',
      'btn',
      'link',
      'cta',
      'checkbox',
      'radio',
      'switch',
      'toggle',
      'input',
      'select',
      'dropdown',
      'menu',
      'tab',
      'chip',
      'tag',
      'close',
      'dismiss',
      'action',
    ]);
    const isPluralControlWord = (word: string) =>
      word.endsWith('s') && CONTROL_WORDS.has(word.slice(0, -1));
    const isInteractive = (name: string) =>
      nameWords(name).some((word) => CONTROL_WORDS.has(word) || isPluralControlWord(word));
    const isPluralOnlyGroup = (name: string, childCount: number) => {
      if (childCount < 2) return false;
      const words = nameWords(name);
      return words.some(isPluralControlWord) && !words.some((word) => CONTROL_WORDS.has(word));
    };
    if (!isInteractive(node.name) || isPluralOnlyGroup(node.name, node.children.length)) return;
    const config = context.getConfig() as { minSize?: number } | undefined;
    const minSize = config?.minSize ?? 44;
    if (node.width >= minSize && node.height >= minSize) return;
    for (let ancestor = context.getParent(node); ancestor; ancestor = context.getParent(ancestor)) {
      if (isInteractive(ancestor.name) && !isPluralOnlyGroup(ancestor.name, ancestor.children.length)) {
        return;
      }
    }
    context.report({
      node,
      message: `Touch target too small: ${Math.round(node.width)}×${Math.round(node.height)}px`,
      suggest: `Resize to at least ${minSize}×${minSize}px or add padding`,
      data: { width: node.width, height: node.height, minSize },
    });
  },
});

const minTextSize = defineRule({
  meta: {
    id: 'min-text-size',
    category: 'accessibility',
    severity: 'warning',
    description: 'Text should be large enough to be readable (minimum 12px)',
  },
  match: ['text'],
  check(node, context) {
    const config = context.getConfig() as { minSize?: number } | undefined;
    const minSize = config?.minSize ?? 12;
    if (node.fontSize >= minSize) return;
    context.report({
      node,
      message: `Text size ${node.fontSize}px is below minimum ${minSize}px`,
      suggest: `Increase to at least ${minSize}px for readability`,
      data: { fontSize: node.fontSize, minSize },
      suggestions: [{ kind: 'set', changes: { fontSize: minSize } }],
    });
  },
});

const textStyleRequired = defineRule({
  meta: {
    id: 'text-style-required',
    category: 'typography',
    severity: 'info',
    description: 'Text layers should use typography tokens',
  },
  match: ['text'],
  check(node, context) {
    if (node.text.length <= 2 || node.textStyleToken) return;
    const sizes = context.variables.fontSizes;
    if (sizes.length === 0) return;
    const matching = sizes.find((size) => size.value === node.fontSize);
    context.report({
      node,
      message: 'Text layer without typography token binding',
      suggest: 'Bind font size to a shared text token when possible',
      data: { fontSize: node.fontSize },
      ...(matching
        ? {
            fix: {
              kind: 'bind-variable',
              path: 'textStyle',
              variableId: matching.id,
              variableName: matching.name,
            },
          }
        : {}),
    });
  },
});

const noHiddenLayers = defineRule({
  meta: {
    id: 'no-hidden-layers',
    category: 'structure',
    severity: 'info',
    description: 'Hidden layers may indicate unused elements',
  },
  check(node, context) {
    if (node.visible) return;
    context.report({
      node,
      message: 'Hidden layer detected',
      suggest: 'Delete if unused or keep only if required for component states',
      ...(node.locked || inComponentTree(node) ? {} : { suggestions: [{ kind: 'delete' }] }),
    });
  },
});

const noDeeplyNested = defineRule({
  meta: {
    id: 'no-deeply-nested',
    category: 'structure',
    severity: 'info',
    description: 'Avoid deeply nested layers',
  },
  check(node, context) {
    const config = context.getConfig() as { maxDepth?: number } | undefined;
    const maxDepth = config?.maxDepth ?? 6;
    if (node.depth === maxDepth + 1) {
      context.report({
        node,
        message: `Layer nested ${node.depth} levels deep (max ${maxDepth})`,
        suggest: 'Flatten structure or extract a component',
        data: { depth: node.depth, maxDepth },
      });
    }
  },
});

const noEmptyFrames = defineRule({
  meta: {
    id: 'no-empty-frames',
    category: 'structure',
    severity: 'info',
    description: 'Frames should not be empty unless used as spacers',
  },
  match: ['frame'],
  check(node, context) {
    if (context.getChildren(node).length > 0) return;
    const isSpacer = node.name.toLowerCase().includes('spacer') || node.width <= 1 || node.height <= 1;
    const hasFill = node.fill && node.fill !== 'none' && node.fill !== 'transparent';
    if (isSpacer || hasFill) return;
    context.report({
      node,
      message: 'Empty frame with no fill',
      suggest: 'Delete if unused, or add content/fill',
    });
  },
});

const pixelPerfect = defineRule({
  meta: {
    id: 'pixel-perfect',
    category: 'layout',
    severity: 'info',
    description: 'Elements should align to whole pixels',
  },
  check(node, context) {
    const values: Array<['x' | 'y' | 'width' | 'height', number]> = [];
    const add = (key: 'x' | 'y' | 'width' | 'height', value: number | undefined) => {
      if (value !== undefined) values.push([key, value]);
    };
    if (['rect', 'ellipse', 'frame', 'instance'].includes(node.type)) {
      add('x', node.x);
      add('y', node.y);
      add('width', node.width);
      add('height', node.height);
    } else if (node.type === 'text') {
      add('x', node.x);
      add('y', node.y);
    }
    const subpixel = values.filter(([, value]) => Math.abs(value - Math.round(value)) >= 0.01);
    if (subpixel.length === 0) return;

    const owned = new Set<string>();
    const parent = context.getParent(node);
    if (parent?.autoLayout) owned.add('x').add('y');
    if (node.autoLayout) owned.add('width').add('height');
    if (node.type === 'text') owned.add('width').add('height');

    const rounded = subpixel
      .filter(([key]) => !owned.has(key))
      .map(([key, value]) => [key, Math.round(value)] as const);
    const changes: Partial<Record<'x' | 'y' | 'width' | 'height', number>> = {};
    for (const [key, value] of rounded) changes[key] = value;
    context.report({
      node,
      message: `Subpixel values: ${subpixel.map(([key, value]) => `${key}: ${value}`).join(', ')}`,
      suggest: 'Round to whole pixels for crisp rendering',
      data: Object.fromEntries(subpixel),
      fix: rounded.length > 0 ? { kind: 'set', changes } : undefined,
    });
  },
});

const noGroups = defineRule({
  meta: {
    id: 'no-groups',
    category: 'structure',
    severity: 'info',
    description: 'Use frames instead of groups for better layout control',
  },
  match: ['group'],
  check(node, context) {
    context.report({
      node,
      message: 'Group should be converted to Frame',
      suggest: 'Groups cannot use auto layout. Convert to Frame for better control.',
      ...(node.locked || inComponentTree(node)
        ? {}
        : { suggestions: [{ kind: 'convert-to-frame' as const }] }),
    });
  },
});

const effectStyleRequired = defineRule({
  meta: {
    id: 'effect-style-required',
    category: 'design-tokens',
    severity: 'info',
    description: 'Effects should use shared effect presets or tokens',
  },
  check(node, context) {
    if (!node.hasShadow || node.effectToken) return;
    context.report({
      node,
      message: 'Effect without shared style or token',
      suggest: 'Extract reusable shadows and blurs into shared presets or tokens',
    });
  },
});

const noMixedStyles = defineRule({
  meta: {
    id: 'no-mixed-styles',
    category: 'typography',
    severity: 'info',
    description: 'Text layers should not mix multiple styles in one node',
  },
  // The current Vector text model has one style per layer; kept for parity and
  // so future style runs can opt into this rule without a schema change.
  check() {},
});

const noDetachedInstances = defineRule({
  meta: {
    id: 'no-detached-instances',
    category: 'components',
    severity: 'off',
    description: 'Frames that look like components should be instances',
  },
  match: ['frame'],
  check(node, context) {
    const PATTERNS = [
      /^(button|btn)/i,
      /^(input|field|text-?field)/i,
      /^(card|modal|dialog)/i,
      /^(icon|avatar|badge)/i,
      /^(nav|menu|tab)/i,
      /^(header|footer|sidebar)/i,
      /^(list|item|row)/i,
      /^(chip|tag|label)/i,
      /^(tooltip|popover|dropdown)/i,
    ];
    if (
      node.isComponent ||
      !PATTERNS.some((pattern) => pattern.test(node.name)) ||
      context.getChildren(node).length === 0 ||
      !node.autoLayout
    ) {
      return;
    }
    context.report({
      node,
      message: `Frame "${node.name}" looks like a component but isn't an instance`,
      suggest: 'Use a component instance instead of a detached frame',
    });
  },
});

const noMissingComponents = defineRule({
  meta: {
    id: 'no-missing-components',
    category: 'components',
    severity: 'error',
    description: 'Instances should point at an existing component master',
  },
  match: ['instance'],
  check(node, context) {
    if (!node.componentId) return;
    if (context.variables.componentIds.has(node.componentId)) return;
    context.report({
      node,
      message: `Instance "${node.name}" references a missing component`,
      suggest: 'Detach the instance or recreate the component master',
      data: { componentId: node.componentId },
    });
  },
});

export const allRules: Record<string, Rule> = {
  'no-hardcoded-colors': noHardcodedColors,
  'no-default-names': noDefaultNames,
  'prefer-auto-layout': preferAutoLayout,
  'consistent-spacing': consistentSpacing,
  'consistent-radius': consistentRadius,
  'color-contrast': colorContrast,
  'touch-target-size': touchTargetSize,
  'text-style-required': textStyleRequired,
  'min-text-size': minTextSize,
  'no-hidden-layers': noHiddenLayers,
  'no-deeply-nested': noDeeplyNested,
  'no-empty-frames': noEmptyFrames,
  'pixel-perfect': pixelPerfect,
  'no-groups': noGroups,
  'effect-style-required': effectStyleRequired,
  'no-mixed-styles': noMixedStyles,
  'no-detached-instances': noDetachedInstances,
  'no-missing-components': noMissingComponents,
};
