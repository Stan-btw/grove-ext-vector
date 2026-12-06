/**
 * Vector Studio — lint contracts, modeled on OpenPencil's `@open-pencil/core/lint`.
 *
 * Keeping the same rule ids, categories, severities and fix shapes means our
 * Audit panel, AI tools and future exporters all speak the OpenPencil language
 * instead of a one-off local dialect.
 */

import type { AutoLayout, VectorShape } from './types';

export type Severity = 'error' | 'warning' | 'info' | 'off';

export type Category =
  | 'layout'
  | 'accessibility'
  | 'naming'
  | 'structure'
  | 'components'
  | 'design-tokens'
  | 'typography';

export interface RuleMeta {
  id: string;
  severity: Severity;
  category: Category;
  description: string;
}

export type LintMessageData = Readonly<Record<string, string | number>>;

export type LintFixProperty =
  | 'x'
  | 'y'
  | 'width'
  | 'height'
  | 'cornerRadius'
  | 'gap'
  | 'padding'
  | 'fontSize';

export type LintFix =
  | { kind: 'bind-variable'; path: string; variableId: string; variableName: string }
  | { kind: 'set'; changes: Readonly<Partial<Record<LintFixProperty, number>>> }
  | { kind: 'convert-to-frame' }
  | { kind: 'delete' };

export interface LintMessage {
  ruleId: string;
  severity: Exclude<Severity, 'off'>;
  message: string;
  nodeId: string;
  nodeName: string;
  nodePath: string[];
  suggest?: string;
  data?: LintMessageData;
  fix?: LintFix;
  suggestions?: LintFix[];
}

export interface LintResult {
  messages: LintMessage[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
}

export type RuleConfig = Severity | { severity: Severity; options?: Record<string, unknown> };

export interface LintConfig {
  extends?: string | string[];
  rules: Record<string, RuleConfig>;
}

/** The rule-facing view of a shape, with its parent chain and the fields rules read. */
export interface LintNode {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible: boolean;
  locked: boolean;
  opacity: number;
  depth: number;
  childIds: string[];
  children: LintNode[];
  parent?: LintNode;
  shape: VectorShape;
  fill: string;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
  autoLayout?: AutoLayout;
  text: string;
  fontSize: number;
  fontWeight: number;
  fontFamily: string;
  lineHeight?: number;
  fillToken?: string;
  strokeToken?: string;
  effectToken?: string;
  textStyleToken?: string;
  hasShadow: boolean;
  componentId?: string;
  isComponent: boolean;
}

export interface LintVariables {
  /** Color tokens the document defines, by canonical hex. */
  colorsByHex: ReadonlyMap<string, { id: string; name: string }>;
  /** Font-size tokens, for `text-style-required`. */
  fontSizes: ReadonlyArray<{ id: string; name: string; value: number }>;
  /** Component master ids currently present in the document. */
  componentIds: ReadonlySet<string>;
  /** The page background paint, or null when transparent. */
  pageBackground: string | null;
}

export interface RuleContext {
  variables: LintVariables;
  report(issue: {
    node: LintNode;
    message: string;
    suggest?: string;
    data?: LintMessageData;
    fix?: LintFix;
    suggestions?: LintFix[];
  }): void;
  getConfig(): unknown;
  getParent(node: LintNode): LintNode | null;
  getChildren(node: LintNode): LintNode[];
}

export interface Rule {
  meta: RuleMeta;
  match?: string[];
  check(node: LintNode, context: RuleContext): void;
}

export interface Preset {
  rules: Record<string, RuleConfig>;
}

export const recommended: Preset = {
  rules: {
    'no-hardcoded-colors': 'info',
    'no-default-names': 'info',
    'prefer-auto-layout': 'info',
    'consistent-spacing': { severity: 'info', options: { base: 4 } },
    'consistent-radius': 'info',
    'color-contrast': 'error',
    'touch-target-size': { severity: 'warning', options: { minSize: 24 } },
    'text-style-required': 'info',
    'min-text-size': { severity: 'warning', options: { minSize: 12 } },
    'no-hidden-layers': 'info',
    'no-deeply-nested': { severity: 'info', options: { maxDepth: 6 } },
    'no-empty-frames': 'info',
    'pixel-perfect': 'info',
    'no-groups': 'info',
    'effect-style-required': 'info',
    'no-mixed-styles': 'info',
    'no-detached-instances': 'off',
    'no-missing-components': 'error',
  },
};

export const strict: Preset = {
  rules: Object.fromEntries(
    Object.keys(recommended.rules).map((id) => [id, id === 'color-contrast' ? 'error' : 'warning'])
  ),
};

export const accessibility: Preset = {
  rules: {
    'color-contrast': 'error',
    'touch-target-size': { severity: 'error', options: { minSize: 24 } },
    'min-text-size': { severity: 'error', options: { minSize: 12 } },
    'no-hardcoded-colors': 'off',
    'no-default-names': 'off',
    'prefer-auto-layout': 'off',
    'consistent-spacing': 'off',
    'consistent-radius': 'off',
    'text-style-required': 'off',
    'no-hidden-layers': 'off',
    'no-deeply-nested': 'off',
    'no-empty-frames': 'off',
    'pixel-perfect': 'off',
    'no-groups': 'off',
    'effect-style-required': 'off',
    'no-mixed-styles': 'off',
    'no-detached-instances': 'off',
    'no-missing-components': 'off',
  },
};

export const presets: Record<string, Preset> = { recommended, strict, accessibility };
