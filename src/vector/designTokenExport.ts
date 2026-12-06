/**
 * Vector Studio — design token extraction and export.
 * The equivalent of OpenPencil's `export_design_tokens`: tokens are derived from
 * real document usage, with Graphite & Zinc matches reused, and emitted as CSS,
 * DTCG JSON or a Tailwind theme extension.
 */

import { colorSaturation, isNeutralColor, parseColor, relativeLuminance } from './designColor';
import {
  analyzeDocument,
  analyzeColors,
  analyzeSpacing,
  analyzeTypography,
  type AnalyzeColorsResult,
  type AnalyzeClustersResult,
  type AnalyzeSpacingResult,
  type AnalyzeTypographyResult,
  type DesignAnalysis,
  type LayerCluster,
} from './designAnalysis';
import { DEFAULT_DESIGN_TOKENS, findMatchingToken, type ColorToken, type DesignTokens } from './designTokens';
import type { VectorDocument } from './types';

export interface ExtractedToken<T> {
  name: string;
  value: T;
  count: number;
}

export interface ExtractedDesignTokens {
  colors: Array<ExtractedToken<string> & { token: string | null }>;
  fontSizes: ExtractedToken<number>[];
  fontFamilies: ExtractedToken<string>[];
  fontWeights: ExtractedToken<number>[];
  spacing: ExtractedToken<number>[];
  radii: ExtractedToken<number>[];
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'token'
  );
}

function uniqueName(base: string, used: Set<string>): string {
  let name = base;
  let index = 2;
  while (used.has(name)) {
    name = `${base}-${index}`;
    index += 1;
  }
  used.add(name);
  return name;
}

function colorTokenName(entry: DesignAnalysis['palette'][number]): string {
  if (entry.boundTokens[0]) return slugify(entry.boundTokens[0]);
  const matching = findMatchingToken(entry.value, 'color', DEFAULT_DESIGN_TOKENS);
  if (matching) return matching.slice(1);
  const parsed = parseColor(entry.value);
  if (!parsed) return 'color';
  if (parsed.a < 0.95) return 'overlay';
  if (isNeutralColor(parsed)) {
    const luminance = relativeLuminance(parsed);
    if (entry.text > entry.fill + entry.stroke) return luminance > 0.5 ? 'ink-light' : 'ink';
    if (entry.stroke > entry.fill) return 'border';
    return luminance > 0.5 ? 'surface-light' : 'surface';
  }
  if (colorSaturation(parsed) > 0.55) return 'accent';
  return entry.text > 0 ? 'text-color' : 'color';
}

/** Build a compact token set from what the document actually uses. */
export function extractDesignTokens(doc: VectorDocument): ExtractedDesignTokens {
  const analysis = analyzeDocument(doc);
  const sizesUsed = new Set<string>();
  const familiesUsed = new Set<string>();
  const weightsUsed = new Set<string>();
  const spacingUsed = new Set<string>();
  const radiiUsed = new Set<string>();
  const colorsUsed = new Set<string>();

  return {
    colors: analysis.palette.map((entry) => ({
      name: uniqueName(colorTokenName(entry), colorsUsed),
      value: entry.value,
      count: entry.count,
      token: entry.boundTokens[0] ? `$${entry.boundTokens[0]}` : findMatchingToken(entry.value, 'color', DEFAULT_DESIGN_TOKENS),
    })),
    fontSizes: analysis.fontSizes.map((entry) => ({
      name: uniqueName(`text-${entry.value}`, sizesUsed),
      value: entry.value,
      count: entry.count,
    })),
    fontFamilies: analysis.fonts.map((entry) => ({
      name: uniqueName(slugify(entry.family.split(',')[0]), familiesUsed),
      value: entry.family,
      count: entry.count,
    })),
    fontWeights: analysis.fontWeights.map((entry) => ({
      name: uniqueName(`weight-${entry.value}`, weightsUsed),
      value: entry.value,
      count: entry.count,
    })),
    spacing: analysis.spacing.map((entry) => ({
      name: uniqueName(`space-${entry.value}`, spacingUsed),
      value: entry.value,
      count: entry.count,
    })),
    radii: analysis.radii
      .filter((entry) => entry.value > 0)
      .map((entry) => ({
        name: uniqueName(`radius-${entry.value}`, radiiUsed),
        value: entry.value,
        count: entry.count,
      })),
  };
}

export function tokensToCss(tokens: ExtractedDesignTokens, prefix = 'grove'): string {
  const lines: string[] = ['/* Design tokens extracted from the Grove Vector document. */', ':root {'];
  for (const token of tokens.colors) lines.push(`  --${prefix}-color-${token.name}: ${token.value};`);
  for (const token of tokens.fontSizes) lines.push(`  --${prefix}-font-size-${token.value}: ${token.value}px;`);
  for (const token of tokens.fontFamilies) {
    lines.push(`  --${prefix}-font-family-${token.name}: ${token.value};`);
  }
  for (const token of tokens.fontWeights) lines.push(`  --${prefix}-font-weight-${token.value}: ${token.value};`);
  for (const token of tokens.spacing) lines.push(`  --${prefix}-space-${token.value}: ${token.value}px;`);
  for (const token of tokens.radii) lines.push(`  --${prefix}-radius-${token.value}: ${token.value}px;`);
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

/** W3C Design Tokens Community Group-style JSON structure. */
export function tokensToJson(tokens: ExtractedDesignTokens): string {
  const colors: Record<string, { $type: string; $value: string }> = {};
  const fontSizes: Record<string, { $type: string; $value: string }> = {};
  const fontFamilies: Record<string, { $type: string; $value: string }> = {};
  const fontWeights: Record<string, { $type: string; $value: number }> = {};
  const spacing: Record<string, { $type: string; $value: string }> = {};
  const radius: Record<string, { $type: string; $value: string }> = {};

  for (const token of tokens.colors) colors[token.name] = { $type: 'color', $value: token.value };
  for (const token of tokens.fontSizes) fontSizes[token.name] = { $type: 'dimension', $value: `${token.value}px` };
  for (const token of tokens.fontFamilies) fontFamilies[token.name] = { $type: 'fontFamily', $value: token.value };
  for (const token of tokens.fontWeights) fontWeights[token.name] = { $type: 'fontWeight', $value: token.value };
  for (const token of tokens.spacing) spacing[token.name] = { $type: 'dimension', $value: `${token.value}px` };
  for (const token of tokens.radii) radius[token.name] = { $type: 'dimension', $value: `${token.value}px` };

  return `${JSON.stringify(
    { color: colors, fontFamily: fontFamilies, fontSize: fontSizes, fontWeight: fontWeights, spacing, radius },
    null,
    2
  )}\n`;
}

/** Tailwind v4 `@theme` block for the extracted values. */
export function tokensToTailwind(tokens: ExtractedDesignTokens): string {
  const lines = ['@theme {'];
  for (const token of tokens.colors) lines.push(`  --color-${token.name}: ${token.value};`);
  for (const token of tokens.fontSizes) lines.push(`  --text-${token.value}: ${token.value}px;`);
  for (const token of tokens.spacing) lines.push(`  --spacing-${token.value}: ${token.value}px;`);
  for (const token of tokens.radii) lines.push(`  --radius-${token.value}: ${token.value}px;`);
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

function colorCategory(name: string): ColorToken['category'] {
  if (name.includes('text') || name.includes('ink')) return 'foreground';
  if (name.includes('border')) return 'border';
  if (name.includes('accent') || name.includes('primary')) return 'accent';
  return 'background';
}

/**
 * Adopt the extracted tokens as the document's live token collection. This
 * activates `no-hardcoded-colors` and lets the Audit panel bind matching paints.
 */
export function extractedToDesignTokens(tokens: ExtractedDesignTokens): DesignTokens {
  return {
    colors: tokens.colors.map((token) => ({
      id: token.name,
      name: token.name,
      value: token.value,
      category: colorCategory(token.name),
    })),
    spacings: tokens.spacing.map((token) => ({
      id: token.name,
      name: token.name,
      value: token.value,
    })),
    radii: tokens.radii.map((token) => ({
      id: token.name,
      name: token.name,
      value: token.value,
    })),
    fontSizes: tokens.fontSizes.map((token) => ({
      id: token.name,
      name: token.name,
      value: token.value,
    })),
  };
}

/** Convenience for the AI tool: all analyze_* results in one markdown report. */
export function analyzeDocumentToMarkdown(
  doc: VectorDocument,
  details?: {
    colors?: AnalyzeColorsResult;
    typography?: AnalyzeTypographyResult;
    spacing?: AnalyzeSpacingResult;
    clusters?: AnalyzeClustersResult;
  }
): string {
  const analysis = analyzeDocument(doc);
  const lines = [
    '## Analyse du design',
    `- ${analysis.totalNodes} nœuds (${analysis.visibleCount} visibles, profondeur max ${analysis.maxDepth})`,
    `- ${analysis.frameCount} cadre(s), ${analysis.autoLayoutFrames} avec auto-layout`,
    `- ${analysis.componentCount} composant(s) maître, ${analysis.instanceCount} instance(s)`,
    `- ${analysis.textCount} calque(s) de texte, ${analysis.tokenBindings} liaison(s) de token`,
  ];

  const colors = details?.colors ?? analyzeColors(doc, { limit: 12 });
  if (colors.colors.length > 0) {
    lines.push('', '### Palette');
    for (const color of colors.colors) {
      lines.push(`- ${color.hex} — ${color.count}×${color.variableName ? ` · ${color.variableName}` : ''}`);
    }
  }

  const typography = details?.typography ?? analyzeTypography(doc);
  if (typography.styles && typography.styles.length > 0) {
    lines.push('', '### Typographie');
    for (const style of typography.styles) {
      lines.push(`- ${style.family} ${style.size}px/${style.weight} — ${style.count}×`);
    }
  }

  const spacing = details?.spacing ?? analyzeSpacing(doc);
  if (spacing.gaps.length > 0) {
    lines.push('', `### Gaps : ${spacing.gaps.map((gap) => `${gap.value}px (${gap.count}×)`).join(', ')}`);
  }
  if (spacing.paddings.length > 0) {
    lines.push(`### Paddings : ${spacing.paddings.map((padding) => `${padding.value}px (${padding.count}×)`).join(', ')}`);
  }

  const clusters = details?.clusters?.clusters ?? analysis.clusters;
  if (clusters && clusters.length > 0) {
    lines.push('', '### Structures répétées');
    for (const cluster of clusters.slice(0, 8)) {
      lines.push(
        `- ${cluster.signature} — ${cluster.count}×, confiance ${cluster.confidence}% (${cluster.examples.map((example) => example.name).join(', ')})`
      );
    }
  }
  return lines.join('\n');
}

export function clustersToMarkdown(clusters: LayerCluster[]): string {
  return clusters
    .map((cluster) => `- ${cluster.signature} — ${cluster.count}×, confiance ${cluster.confidence}%`)
    .join('\n');
}
