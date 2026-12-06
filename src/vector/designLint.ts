/**
 * Vector Studio — linter runtime and fixes.
 * The API mirrors OpenPencil's `createLinter`, `lintDocument`, `safeFixes`,
 * `applyLintFixes` and `presets`; the Audit panel and AI tools consume it.
 */

import { listComponents } from './components';
import { canonicalColor } from './designColor';
import { analyzeDocument, type DesignAnalysis } from './designAnalysis';
import {
  allRules,
} from './designLintRules';
import {
  presets,
  type LintConfig,
  type LintFix,
  type LintMessage,
  type LintNode,
  type LintResult,
  type LintVariables,
  type RuleConfig,
  type RuleContext,
  type Severity,
} from './designLintTypes';
import { DEFAULT_DESIGN_TOKENS } from './designTokens';
import { shapeBBox } from './geometry';
import {
  shapeChildren,
  removeShapesDeep,
  updateShapesDeep,
  type FrameShape,
  type GroupShape,
  type VectorDocument,
  type VectorShape,
} from './types';

export * from './designLintTypes';
export { allRules } from './designLintRules';

interface LinterOptions {
  config?: LintConfig;
  preset?: string;
  /** Restrict the run to these rule ids, as OpenPencil's `rules` option does. */
  rules?: string[];
}

function ruleConfigFor(
  ruleId: string,
  config: LintConfig | undefined,
  preset: string | undefined,
  selectedRules: ReadonlySet<string> | null
): RuleConfig | null {
  if (selectedRules && !selectedRules.has(ruleId)) return null;
  let base: RuleConfig | undefined;
  if (preset && presets[preset]?.rules[ruleId] !== undefined) base = presets[preset].rules[ruleId];
  if (config?.extends) {
    const ids = Array.isArray(config.extends) ? config.extends : [config.extends];
    for (const id of ids) {
      const candidate = presets[id]?.rules[ruleId];
      if (candidate !== undefined) base = candidate;
    }
  }
  if (config?.rules[ruleId] !== undefined) base = config.rules[ruleId];
  return base ?? null;
}

function nodePath(node: LintNode): string[] {
  const path: string[] = [];
  for (let current: LintNode | undefined = node; current; current = current.parent) {
    path.unshift(current.name);
  }
  return path;
}

function toLintNode(shape: VectorShape, parent: LintNode | undefined, depth: number): LintNode {
  const box = shapeBBox(shape);
  const node: LintNode = {
    id: shape.id,
    name: shape.name,
    type: shape.type,
    x: 'x' in shape && typeof shape.x === 'number' ? shape.x : box.x,
    y: 'y' in shape && typeof shape.y === 'number' ? shape.y : box.y,
    width: 'width' in shape && typeof shape.width === 'number' ? shape.width : box.width,
    height: 'height' in shape && typeof shape.height === 'number' ? shape.height : box.height,
    rotation: shape.rotation,
    visible: shape.visible,
    locked: shape.locked,
    opacity: shape.opacity,
    depth,
    childIds: [],
    children: [],
    parent,
    shape,
    fill: shape.fill,
    stroke: shape.stroke,
    strokeWidth: shape.strokeWidth,
    cornerRadius: 'rx' in shape && typeof shape.rx === 'number' ? shape.rx : 0,
    autoLayout: shape.type === 'frame' ? shape.autoLayout : undefined,
    text: shape.type === 'text' ? shape.text : '',
    fontSize: shape.type === 'text' ? shape.fontSize : 0,
    fontWeight: shape.type === 'text' ? shape.fontWeight : 0,
    fontFamily: shape.type === 'text' ? shape.fontFamily : '',
    lineHeight: shape.type === 'text' ? shape.lineHeight : undefined,
    fillToken: shape.fillToken,
    strokeToken: shape.strokeToken,
    effectToken: shape.effectToken,
    textStyleToken: shape.type === 'text' ? shape.textStyleToken : undefined,
    hasShadow: !!shape.shadow || !!shape.blur,
    componentId: shape.type === 'instance' ? shape.componentId : undefined,
    isComponent: !!shape.isComponent,
  };
  const children = shapeChildren(shape);
  if (children) {
    node.children = children.map((child) => toLintNode(child, node, depth + 1));
    node.childIds = node.children.map((child) => child.id);
  }
  return node;
}

function variablesFor(doc: VectorDocument): LintVariables {
  const colorsByHex = new Map<string, { id: string; name: string }>();
  const tokens = doc.tokens;
  for (const token of tokens?.colors ?? []) {
    const color = canonicalColor(token.value);
    if (color && !colorsByHex.has(color)) colorsByHex.set(color, { id: token.id, name: token.name });
  }
  return {
    colorsByHex,
    fontSizes: tokens?.fontSizes ?? [],
    componentIds: new Set(listComponents(doc.shapes).map((master) => master.id)),
    pageBackground:
      doc.background && doc.background !== 'transparent' ? doc.background : null,
  };
}

export class Linter {
  private readonly config?: LintConfig;
  private readonly preset?: string;
  private readonly selectedRules: ReadonlySet<string> | null;

  constructor(options: LinterOptions = {}) {
    this.config = options.config;
    // A bare lint run uses the recommended preset, as OpenPencil's CLI does.
    this.preset = options.preset ?? (options.config ? undefined : 'recommended');
    this.selectedRules = options.rules ? new Set(options.rules) : null;
  }

  lintDocument(doc: VectorDocument): LintResult {
    const roots = doc.shapes.map((shape) => toLintNode(shape, undefined, 1));
    const variables = variablesFor(doc);
    const messages: LintMessage[] = [];
    const checks = Object.entries(allRules).flatMap(([ruleId, rule]) => {
      const config = ruleConfigFor(ruleId, this.config, this.preset, this.selectedRules);
      if (!config || config === 'off') return [];
      const severity: Severity = typeof config === 'string' ? config : config.severity;
      if (severity === 'off') return [];
      const options = typeof config === 'string' ? undefined : config.options;
      const context: RuleContext = {
        variables,
        report: ({ node, message, suggest, data, fix, suggestions }) => {
          messages.push({
            ruleId,
            severity,
            message,
            nodeId: node.id,
            nodeName: node.name,
            nodePath: nodePath(node),
            suggest,
            data,
            fix,
            suggestions,
          });
        },
        getConfig: () => options,
        getParent: (node) => node.parent ?? null,
        getChildren: (node) => node.children,
      };
      return [{ rule, context }];
    });

    const walk = (nodes: LintNode[]) => {
      for (const node of nodes) {
        for (const { rule, context } of checks) {
          if (rule.match && !rule.match.includes(node.type)) continue;
          rule.check(node, context);
        }
        if (node.children.length > 0) walk(node.children);
      }
    };
    walk(roots);

    if (doc.shapes.length === 0) {
      messages.push({
        ruleId: 'empty-document',
        severity: 'info',
        message: 'The page has no layers.',
        nodeId: 'document',
        nodeName: 'Document',
        nodePath: [],
        suggest: 'Draw a frame or use the command palette to start.',
      });
    }

    const rank: Record<Exclude<Severity, 'off'>, number> = { error: 0, warning: 1, info: 2 };
    messages.sort((a, b) => rank[a.severity] - rank[b.severity] || a.message.localeCompare(b.message));
    return {
      messages,
      errorCount: messages.filter((message) => message.severity === 'error').length,
      warningCount: messages.filter((message) => message.severity === 'warning').length,
      infoCount: messages.filter((message) => message.severity === 'info').length,
    };
  }
}

export function createLinter(options: LinterOptions = {}): Linter {
  return new Linter(options);
}

/** Lint one document, optionally through a preset or a rule subset. */
export function lintDocument(
  doc: VectorDocument,
  options: LinterOptions = {}
): LintResult {
  return createLinter(options).lintDocument(doc);
}

export interface AuditReport extends LintResult {
  /** Alias kept for the Audit panel's older API. */
  issues: LintMessage[];
  counts: Record<Exclude<Severity, 'off'>, number>;
  score: number;
  analysis: DesignAnalysis;
}

function scoreMessages(messages: readonly LintMessage[]): number {
  const penalty = messages.reduce((total, message) => {
    if (message.severity === 'error') return total + 10;
    if (message.severity === 'warning') return total + 4;
    return total + 1;
  }, 0);
  return Math.max(0, Math.min(100, 100 - penalty));
}

export function auditDocument(doc: VectorDocument, options: LinterOptions = {}): AuditReport {
  const result = lintDocument(doc, options);
  const counts = {
    error: result.errorCount,
    warning: result.warningCount,
    info: result.infoCount,
  };
  return {
    ...result,
    issues: result.messages,
    counts,
    score: scoreMessages(result.messages),
    analysis: analyzeDocument(doc),
  };
}

// ─── Fixes ───────────────────────────────────────────────────────────────────

export interface LintFixRequest {
  nodeId: string;
  fix: LintFix;
}

/** Safe fixes of a lint run, which apply together without review. */
export function safeFixes(messages: readonly LintMessage[]): LintFixRequest[] {
  return messages.flatMap(({ nodeId, fix }) => (fix ? [{ nodeId, fix }] : []));
}

/** The first suggestion of every finding, for the "fix suggestions" action. */
export function suggestionFixes(messages: readonly LintMessage[]): LintFixRequest[] {
  return messages.flatMap(({ nodeId, suggestions }) =>
    suggestions && suggestions.length > 0 ? [{ nodeId, fix: suggestions[0] }] : []
  );
}

function findShape(
  shapes: VectorShape[],
  id: string,
  parent: VectorShape | null = null
): { shape: VectorShape; parent: VectorShape | null } | null {
  for (const shape of shapes) {
    if (shape.id === id) return { shape, parent };
    const children = shapeChildren(shape);
    if (children) {
      const found = findShape(children, id, shape);
      if (found) return found;
    }
  }
  return null;
}

function inComponentTree(
  shapeId: string,
  parentOf: ReadonlyMap<string, string>,
  shapeOf: ReadonlyMap<string, VectorShape>
): boolean {
  let currentId: string | undefined = shapeId;
  while (currentId) {
    const shape = shapeOf.get(currentId);
    if (!shape) return false;
    if (shape.isComponent || shape.type === 'instance') return true;
    currentId = parentOf.get(currentId);
  }
  return false;
}

function indexTree(
  shapes: VectorShape[],
  shapeOf: Map<string, VectorShape>,
  parentOf: Map<string, string>,
  parentId?: string
): void {
  for (const shape of shapes) {
    shapeOf.set(shape.id, shape);
    if (parentId) parentOf.set(shape.id, parentId);
    const children = shapeChildren(shape);
    if (children) indexTree(children, shapeOf, parentOf, shape.id);
  }
}

function tokenColor(doc: VectorDocument, id: string): string | null {
  const tokens = doc.tokens ?? DEFAULT_DESIGN_TOKENS;
  const token = tokens.colors.find((candidate) => candidate.id === id);
  return token ? canonicalColor(token.value) : null;
}

function applySet(
  shape: VectorShape,
  changes: Readonly<Partial<Record<string, number>>>
): VectorShape | null {
  let next = shape;
  let changed = false;
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) continue;
    if (key === 'x' || key === 'y' || key === 'width' || key === 'height') {
      if (key in next && (next as unknown as Record<string, unknown>)[key] !== value) {
        next = { ...next, [key]: value } as VectorShape;
        changed = true;
      }
    } else if (key === 'cornerRadius') {
      if ((next.type === 'rect' || next.type === 'frame') && next.rx !== value) {
        next = { ...next, rx: value } as VectorShape;
        changed = true;
      }
    } else if (key === 'fontSize') {
      if (next.type === 'text' && next.fontSize !== value) {
        next = { ...next, fontSize: value } as VectorShape;
        changed = true;
      }
    } else if (key === 'gap' || key === 'padding') {
      if (next.type === 'frame' && next.autoLayout) {
        const autoLayout = { ...next.autoLayout, [key]: value };
        if (autoLayout.gap !== next.autoLayout.gap || autoLayout.padding !== next.autoLayout.padding) {
          next = { ...next, autoLayout } as VectorShape;
          changed = true;
        }
      }
    }
  }
  return changed ? next : null;
}

/**
 * Applies fixes that still hold against the live document. Set changes merge
 * per layer; deletions run last so other fixes still find their layers.
 */
export function applyLintFixes(
  doc: VectorDocument,
  requests: readonly LintFixRequest[]
): { doc: VectorDocument; applied: number } {
  let nextDoc = doc;
  let applied = 0;
  const toDelete = new Set<string>();
  const shapeOf = new Map<string, VectorShape>();
  const parentOf = new Map<string, string>();
  indexTree(nextDoc.shapes, shapeOf, parentOf);

  for (const { nodeId, fix } of requests) {
    const found = findShape(nextDoc.shapes, nodeId);
    if (!found) continue;
    const { shape } = found;
    if (fix.kind === 'set') {
      const updated = applySet(shape, fix.changes);
      if (!updated) continue;
      nextDoc = { ...nextDoc, shapes: updateShapesDeep(nextDoc.shapes, new Set([nodeId]), () => updated) };
      applied += 1;
    } else if (fix.kind === 'bind-variable') {
      if (fix.path.startsWith('fills') || fix.path.startsWith('strokes')) {
        if (fix.path.startsWith('fills') && shape.fillToken) continue;
        if (fix.path.startsWith('strokes') && shape.strokeToken) continue;
        const token = tokenColor(nextDoc, fix.variableId);
        if (!token) continue;
        const paint = fix.path.startsWith('fills') ? shape.fill : shape.stroke;
        if (canonicalColor(paint) !== token) continue;
        const field = fix.path.startsWith('fills') ? 'fillToken' : 'strokeToken';
        nextDoc = {
          ...nextDoc,
          shapes: updateShapesDeep(nextDoc.shapes, new Set([nodeId]), (current) => ({
            ...current,
            [field]: fix.variableId,
          }) as VectorShape),
        };
        applied += 1;
      } else if (fix.path === 'textStyle' && shape.type === 'text') {
        if (shape.textStyleToken) continue;
        const token = nextDoc.tokens?.fontSizes?.find((candidate) => candidate.id === fix.variableId);
        if (!token || token.value !== shape.fontSize) continue;
        nextDoc = {
          ...nextDoc,
          shapes: updateShapesDeep(nextDoc.shapes, new Set([nodeId]), (current) => ({
            ...current,
            textStyleToken: fix.variableId,
          }) as VectorShape),
        };
        applied += 1;
      } else if (fix.path === 'effects') {
        if (shape.effectToken || !shape.shadow) continue;
        nextDoc = {
          ...nextDoc,
          shapes: updateShapesDeep(nextDoc.shapes, new Set([nodeId]), (current) => ({
            ...current,
            effectToken: fix.variableId,
          }) as VectorShape),
        };
        applied += 1;
      }
    } else if (fix.kind === 'convert-to-frame') {
      if (shape.type !== 'group' || shape.locked || inComponentTree(shape.id, parentOf, shapeOf)) continue;
      const box = shapeBBox(shape);
      const frame: FrameShape = {
        ...shape,
        type: 'frame',
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        rx: 0,
        clip: false,
        isComponent: undefined,
      };
      nextDoc = { ...nextDoc, shapes: updateShapesDeep(nextDoc.shapes, new Set([nodeId]), () => frame) };
      applied += 1;
    } else if (fix.kind === 'delete') {
      if (shape.visible || shape.locked || inComponentTree(shape.id, parentOf, shapeOf)) continue;
      toDelete.add(nodeId);
      applied += 1;
    }
  }

  if (toDelete.size > 0) {
    const roots = [...toDelete].filter((id) => {
      const found = findShape(nextDoc.shapes, id);
      if (!found?.parent) return true;
      return !toDelete.has(found.parent.id);
    });
    if (roots.length > 0) {
      nextDoc = { ...nextDoc, shapes: removeShapesDeep(nextDoc.shapes, new Set(roots)) };
    }
  }

  return { doc: nextDoc, applied };
}

const SEVERITY_LABEL = { error: 'Erreurs', warning: 'Avertissements', info: 'Suggestions' } as const;

export function auditToMarkdown(report: AuditReport): string {
  const { counts, score, analysis } = report;
  const lines: string[] = [
    `## Audit du design — score ${score}/100`,
    `- ${counts.error} erreur(s), ${counts.warning} avertissement(s), ${counts.info} suggestion(s)`,
    `- ${analysis.totalNodes} nœuds, ${analysis.componentCount} composant(s), ${analysis.instanceCount} instance(s)`,
  ];

  if (report.messages.length === 0) {
    lines.push('', 'Aucun problème détecté.');
    return lines.join('\n');
  }

  for (const severity of ['error', 'warning', 'info'] as const) {
    const group = report.messages.filter((message) => message.severity === severity);
    if (group.length === 0) continue;
    lines.push('', `### ${SEVERITY_LABEL[severity]}`);
    for (const message of group.slice(0, 30)) {
      const path = message.nodePath.join(' / ');
      lines.push(`- [${message.ruleId}] ${message.message}${path ? ` (${path})` : ''}${message.suggest ? ` — ${message.suggest}` : ''}`);
    }
    if (group.length > 30) lines.push(`- … et ${group.length - 30} autre(s).`);
  }
  return lines.join('\n');
}

/** Group a layer's lint messages for the Layers panel badge. */
export function messagesForShape(report: AuditReport, shapeId: string): LintMessage[] {
  return report.messages.filter((message) => message.nodeId === shapeId);
}

/** A safe, non-mutating "what would fix this" pass used by the UI preview. */
export function previewFixes(
  doc: VectorDocument,
  requests: readonly LintFixRequest[]
): VectorDocument {
  return applyLintFixes(doc, requests).doc;
}

export type { LintConfig, LintFix, LintMessage, LintResult, Severity, VectorShape, GroupShape };
