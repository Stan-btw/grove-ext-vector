/**
 * Vector Studio — design analysis.
 * Mirrors OpenPencil's `analyze_colors`, `analyze_typography`, `analyze_spacing`
 * and `analyze_clusters` tools: counts come from the live document, never from a
 * fixed palette, and the Audit panel and AI share these exact results.
 */

import { listComponents } from './components';
import {
  canonicalColor,
  colorDistance,
  parseColor,
  type Rgba,
} from './designColor';
import { DEFAULT_DESIGN_TOKENS, findMatchingToken } from './designTokens';
import { shapeBBox, unionBBox } from './geometry';
import {
  shapeChildren,
  type BBox,
  type VectorDocument,
  type VectorShape,
} from './types';

export interface ColorUsage {
  /** Canonical CSS color (hex when opaque). */
  value: string;
  count: number;
  fill: number;
  stroke: number;
  text: number;
  gradient: number;
  shadow: number;
  /** Closest Graphite & Zinc token in `$id` form, when the color matches one. */
  token: string | null;
  /** Design-token bindings found on the layers using this color. */
  boundTokens: string[];
}

export interface FontUsage {
  family: string;
  count: number;
}

export interface NumericUsage {
  value: number;
  count: number;
}

export interface TypographyStyle {
  family: string;
  size: number;
  weight: number;
  lineHeight: string;
  count: number;
}

export interface SpacingValue {
  value: number;
  count: number;
  onGrid: boolean;
}

export interface LayerCluster {
  signature: string;
  count: number;
  avgWidth: number;
  avgHeight: number;
  widthRange: number;
  heightRange: number;
  /** How alike the layers are, 0–100. */
  confidence: number;
  examples: Array<{ id: string; name: string }>;
}

export interface DesignAnalysis {
  totalNodes: number;
  nodeCount: number;
  visibleCount: number;
  textCount: number;
  frameCount: number;
  componentCount: number;
  instanceCount: number;
  autoLayoutFrames: number;
  maxDepth: number;
  bbox: BBox | null;
  palette: ColorUsage[];
  fonts: FontUsage[];
  fontSizes: NumericUsage[];
  fontWeights: NumericUsage[];
  spacing: NumericUsage[];
  radii: NumericUsage[];
  typographyStyles: TypographyStyle[];
  gaps: SpacingValue[];
  paddings: SpacingValue[];
  clusters: LayerCluster[];
  /** Number of color paints bound to a design token. */
  tokenBindings: number;
}

export interface AnalyzeColorsResult {
  totalNodes: number;
  uniqueColors: number;
  /** Unique colors bound to a token at least once. */
  variableColors: number;
  colors: Array<{ hex: string; count: number; variableName: string | null }>;
  similarClusters?: SimilarColorCluster[];
}

export interface SimilarColorCluster {
  colors: string[];
  totalCount: number;
  suggestedHex: string;
}

export interface AnalyzeTypographyResult {
  totalTextNodes: number;
  uniqueStyles?: number;
  styles?: TypographyStyle[];
  groups?: Array<{ family: string; count: number }> | Array<{ size: number; count: number }> | Array<{ weight: number; count: number }>;
}

export interface AnalyzeSpacingResult {
  totalNodes: number;
  gridSize: number;
  gaps: SpacingValue[];
  paddings: SpacingValue[];
  offGridGaps: number[];
  offGridPaddings: number[];
}

export interface AnalyzeClustersResult {
  totalNodes: number;
  clusters: LayerCluster[];
}

interface ColorBucket {
  value: string;
  color: Rgba | null;
  count: number;
  fill: number;
  stroke: number;
  text: number;
  gradient: number;
  shadow: number;
  boundTokens: Set<string>;
}

function bumpNumber(map: Map<number, number>, value: number): void {
  map.set(value, (map.get(value) ?? 0) + 1);
}

function bumpString(map: Map<string, number>, value: string): void {
  const key = value.trim() || 'Inter, sans-serif';
  map.set(key, (map.get(key) ?? 0) + 1);
}

function tokenNameForId(doc: VectorDocument, id: string | undefined): string | null {
  if (!id) return null;
  const tokens = doc.tokens ?? DEFAULT_DESIGN_TOKENS;
  return tokens.colors.find((token) => token.id === id)?.name ?? id;
}

function addColor(
  bucket: Map<string, ColorBucket>,
  paint: string | null | undefined,
  role: 'fill' | 'stroke' | 'text' | 'gradient' | 'shadow',
  boundToken: string | null
): void {
  const value = canonicalColor(paint);
  if (!value) return;
  const entry =
    bucket.get(value) ??
    {
      value,
      color: parseColor(value),
      count: 0,
      fill: 0,
      stroke: 0,
      text: 0,
      gradient: 0,
      shadow: 0,
      boundTokens: new Set<string>(),
    };
  entry.count += 1;
  entry[role] += 1;
  if (boundToken) entry.boundTokens.add(boundToken);
  bucket.set(value, entry);
}

function gradientAverage(shape: VectorShape): string | null {
  if (!shape.gradient || shape.gradient.stops.length === 0) return null;
  const parsed = shape.gradient.stops
    .map((stop) => parseColor(stop.color))
    .filter((color): color is Rgba => color !== null);
  if (parsed.length === 0) return null;
  const average = parsed.reduce(
    (acc, color) => ({ r: acc.r + color.r, g: acc.g + color.g, b: acc.b + color.b, a: 1 }),
    { r: 0, g: 0, b: 0, a: 1 }
  );
  const count = parsed.length;
  const hex = [average.r / count, average.g / count, average.b / count]
    .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
    .join('');
  return `#${hex}`;
}

function collectShapeColor(
  shape: VectorShape,
  doc: VectorDocument,
  bucket: Map<string, ColorBucket>
): void {
  const fillToken = tokenNameForId(doc, shape.fillToken);
  if (shape.type === 'text') {
    addColor(bucket, shape.fill, 'text', fillToken);
  } else {
    addColor(bucket, shape.gradient ? gradientAverage(shape) : shape.fill, 'fill', fillToken);
  }
  if (shape.gradient) {
    for (const stop of shape.gradient.stops) addColor(bucket, stop.color, 'gradient', fillToken);
  }
  if (shape.stroke && shape.stroke !== 'none' && shape.strokeWidth > 0) {
    addColor(bucket, shape.stroke, 'stroke', tokenNameForId(doc, shape.strokeToken));
  }
  if (shape.shadow) {
    addColor(bucket, shape.shadow.color, 'shadow', tokenNameForId(doc, shape.effectToken));
  }
}

function sortNumericUsage(map: Map<number, number>): NumericUsage[] {
  return [...map.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value - b.value);
}

function sortStringUsage(map: Map<string, number>): FontUsage[] {
  return [...map.entries()]
    .map(([family, count]) => ({ family, count }))
    .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family));
}

/** Number of instance layers at any depth. */
function countInstances(shapes: VectorShape[]): number {
  let count = 0;
  const walk = (list: VectorShape[]) => {
    for (const shape of list) {
      if (shape.type === 'instance') count += 1;
      const children = shapeChildren(shape);
      if (children) walk(children);
    }
  };
  walk(shapes);
  return count;
}

/** Width/height used for clustering. Text/path fall back to measured bounds. */
function sizeOf(shape: VectorShape): { width: number; height: number } {
  if ('width' in shape && typeof shape.width === 'number') {
    return { width: shape.width, height: shape.height };
  }
  const box = shapeBBox(shape);
  return { width: box.width, height: box.height };
}

export function calcClusterConfidence(nodes: Array<{ width: number; height: number; childCount: number }>): number {
  if (nodes.length < 2) return 100;
  const base = nodes[0];
  let score = 0;
  for (const node of nodes.slice(1)) {
    const sizeDiff = Math.abs(node.width - base.width) + Math.abs(node.height - base.height);
    const childDiff = Math.abs(node.childCount - base.childCount);
    if (sizeDiff <= 4 && childDiff === 0) score += 1;
    else if (sizeDiff <= 10 && childDiff <= 1) score += 0.8;
    else if (sizeDiff <= 20 && childDiff <= 2) score += 0.6;
    else score += 0.4;
  }
  return Math.round((score / (nodes.length - 1)) * 100);
}

/** Full document inventory plus the focused analyze_* results. */
export function analyzeDocument(doc: VectorDocument): DesignAnalysis {
  const colors = new Map<string, ColorBucket>();
  const fonts = new Map<string, number>();
  const fontSizes = new Map<number, number>();
  const fontWeights = new Map<number, number>();
  const gapMap = new Map<number, number>();
  const paddingMap = new Map<number, number>();
  const radii = new Map<number, number>();
  const styleMap = new Map<string, TypographyStyle>();

  let nodeCount = 0;
  let visibleCount = 0;
  let textCount = 0;
  let frameCount = 0;
  let autoLayoutFrames = 0;
  let maxDepth = 0;
  let tokenBindings = 0;

  const walk = (shapes: VectorShape[], depth: number, parentVisible: boolean) => {
    maxDepth = Math.max(maxDepth, depth);
    for (const shape of shapes) {
      nodeCount += 1;
      const effectivelyVisible = parentVisible && shape.visible;
      if (effectivelyVisible) visibleCount += 1;

      if (shape.fillToken) tokenBindings += 1;
      if (shape.strokeToken) tokenBindings += 1;
      if (shape.effectToken) tokenBindings += 1;

      if (shape.type === 'frame') {
        frameCount += 1;
        if (shape.autoLayout) {
          autoLayoutFrames += 1;
          if (shape.autoLayout.gap > 0) bumpNumber(gapMap, shape.autoLayout.gap);
          if (shape.autoLayout.padding > 0) bumpNumber(paddingMap, shape.autoLayout.padding);
        }
        bumpNumber(radii, shape.rx);
      } else if (shape.type === 'rect') {
        bumpNumber(radii, shape.rx);
      }

      if (shape.type === 'text') {
        textCount += 1;
        bumpString(fonts, shape.fontFamily);
        bumpNumber(fontSizes, shape.fontSize);
        bumpNumber(fontWeights, shape.fontWeight);
        const key = `${shape.fontFamily}|${shape.fontSize}|${shape.fontWeight}|${shape.lineHeight ?? 'auto'}`;
        const style = styleMap.get(key);
        if (style) style.count += 1;
        else
          styleMap.set(key, {
            family: shape.fontFamily,
            size: shape.fontSize,
            weight: shape.fontWeight,
            lineHeight: shape.lineHeight ? String(shape.lineHeight) : 'auto',
            count: 1,
          });
      }

      collectShapeColor(shape, doc, colors);
      const children = shapeChildren(shape);
      if (children && children.length > 0) walk(children, depth + 1, effectivelyVisible);
    }
  };
  walk(doc.shapes, 1, true);

  const spacingMap = new Map<number, number>();
  for (const map of [gapMap, paddingMap]) {
    for (const [value, count] of map) spacingMap.set(value, (spacingMap.get(value) ?? 0) + count);
  }

  return {
    totalNodes: nodeCount,
    nodeCount,
    visibleCount,
    textCount,
    frameCount,
    componentCount: listComponents(doc.shapes).length,
    instanceCount: countInstances(doc.shapes),
    autoLayoutFrames,
    maxDepth,
    bbox:
      doc.shapes.length > 0
        ? unionBBox(doc.shapes.filter((shape) => shape.visible).map(shapeBBox))
        : null,
    palette: [...colors.values()]
      .map((entry) => ({
        value: entry.value,
        count: entry.count,
        fill: entry.fill,
        stroke: entry.stroke,
        text: entry.text,
        gradient: entry.gradient,
        shadow: entry.shadow,
        token: findMatchingToken(entry.value, 'color', DEFAULT_DESIGN_TOKENS),
        boundTokens: [...entry.boundTokens],
      }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    fonts: sortStringUsage(fonts),
    fontSizes: sortNumericUsage(fontSizes),
    fontWeights: sortNumericUsage(fontWeights),
    spacing: sortNumericUsage(spacingMap).filter((entry) => entry.value !== 0),
    radii: sortNumericUsage(radii),
    typographyStyles: [...styleMap.values()].sort((a, b) => b.count - a.count || a.size - b.size),
    gaps: sortNumericUsage(gapMap).map((entry) => ({
      ...entry,
      onGrid: entry.value % 8 === 0,
    })),
    paddings: sortNumericUsage(paddingMap).map((entry) => ({
      ...entry,
      onGrid: entry.value % 8 === 0,
    })),
    clusters: analyzeClusters(doc).clusters,
    tokenBindings,
  };
}

/** `analyze_colors`: color usage, token bindings and optional similar-color clusters. */
export function analyzeColors(
  doc: VectorDocument,
  options: { limit?: number; showSimilar?: boolean; threshold?: number } = {}
): AnalyzeColorsResult {
  const limit = options.limit ?? 30;
  const threshold = options.threshold ?? 15;
  const { palette, totalNodes } = analyzeDocument(doc);
  const byValue = new Map(palette.map((entry) => [entry.value, entry]));
  const colors = palette.slice(0, limit).map((entry) => ({
    hex: entry.value,
    count: entry.count,
    variableName: entry.boundTokens[0] ?? null,
  }));

  const result: AnalyzeColorsResult = {
    totalNodes,
    uniqueColors: palette.length,
    variableColors: palette.filter((entry) => entry.boundTokens.length > 0).length,
    colors,
  };

  if (options.showSimilar) {
    const hardcoded = palette.filter((entry) => entry.boundTokens.length === 0);
    const used = new Set<string>();
    const clusters: SimilarColorCluster[] = [];
    for (const entry of hardcoded) {
      if (used.has(entry.value)) continue;
      const color = byValue.get(entry.value)?.value;
      const parsed = color ? parseColor(color) : null;
      if (!parsed) continue;
      const cluster = [entry];
      used.add(entry.value);
      for (const other of hardcoded) {
        if (used.has(other.value)) continue;
        const otherParsed = parseColor(other.value);
        if (otherParsed && colorDistance(parsed, otherParsed) <= threshold) {
          cluster.push(other);
          used.add(other.value);
        }
      }
      if (cluster.length > 1) {
        clusters.push({
          colors: cluster.map((item) => item.value),
          totalCount: cluster.reduce((sum, item) => sum + item.count, 0),
          suggestedHex: cluster[0].value,
        });
      }
    }
    result.similarClusters = clusters.sort((a, b) => b.colors.length - a.colors.length);
  }

  return result;
}

/** `analyze_typography`: text styles, optionally grouped by family, size or weight. */
export function analyzeTypography(
  doc: VectorDocument,
  options: { limit?: number; groupBy?: 'family' | 'size' | 'weight' } = {}
): AnalyzeTypographyResult {
  const limit = options.limit ?? 30;
  const analysis = analyzeDocument(doc);
  const styles = analysis.typographyStyles;

  if (options.groupBy === 'family') {
    const byFamily = new Map<string, number>();
    for (const style of styles) byFamily.set(style.family, (byFamily.get(style.family) ?? 0) + style.count);
    return {
      totalTextNodes: analysis.textCount,
      groups: [...byFamily.entries()]
        .map(([family, count]) => ({ family, count }))
        .sort((a, b) => b.count - a.count),
    };
  }
  if (options.groupBy === 'size') {
    const bySize = new Map<number, number>();
    for (const style of styles) bySize.set(style.size, (bySize.get(style.size) ?? 0) + style.count);
    return {
      totalTextNodes: analysis.textCount,
      groups: [...bySize.entries()]
        .map(([size, count]) => ({ size, count }))
        .sort((a, b) => a.size - b.size),
    };
  }
  if (options.groupBy === 'weight') {
    const byWeight = new Map<number, number>();
    for (const style of styles) byWeight.set(style.weight, (byWeight.get(style.weight) ?? 0) + style.count);
    return {
      totalTextNodes: analysis.textCount,
      groups: [...byWeight.entries()]
        .map(([weight, count]) => ({ weight, count }))
        .sort((a, b) => b.count - a.count),
    };
  }
  return {
    totalTextNodes: analysis.textCount,
    uniqueStyles: styles.length,
    styles: styles.slice(0, limit),
  };
}

/** `analyze_spacing`: auto-layout gaps and paddings, checked against a grid. */
export function analyzeSpacing(doc: VectorDocument, grid = 8): AnalyzeSpacingResult {
  const analysis = analyzeDocument(doc);
  const gaps = analysis.gaps.map((entry) => ({ ...entry, onGrid: entry.value % grid === 0 }));
  const paddings = analysis.paddings.map((entry) => ({ ...entry, onGrid: entry.value % grid === 0 }));
  return {
    totalNodes: analysis.totalNodes,
    gridSize: grid,
    gaps,
    paddings,
    offGridGaps: gaps.filter((entry) => !entry.onGrid).map((entry) => entry.value),
    offGridPaddings: paddings.filter((entry) => !entry.onGrid).map((entry) => entry.value),
  };
}

/** `analyze_clusters`: repeated structures, most repeated first. */
export function analyzeClusters(
  doc: VectorDocument,
  options: { minCount?: number; minSize?: number; limit?: number } = {}
): AnalyzeClustersResult {
  const minCount = options.minCount ?? 2;
  const minSize = options.minSize ?? 30;
  const limit = options.limit ?? 20;
  const signatureMap = new Map<
    string,
    Array<{ id: string; name: string; width: number; height: number; childCount: number }>
  >();
  let totalNodes = 0;

  const walk = (shapes: VectorShape[]) => {
    for (const shape of shapes) {
      totalNodes += 1;
      const { width, height } = sizeOf(shape);
      if (shape.type !== 'instance' && width >= minSize && height >= minSize) {
        const childTypes = new Map<string, number>();
        for (const child of shapeChildren(shape) ?? []) {
          childTypes.set(child.type, (childTypes.get(child.type) ?? 0) + 1);
        }
        const childSignature = [...childTypes.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([type, count]) => `${type}:${count}`)
          .join(',');
        const signature = `${shape.type}:${Math.round(width / 10) * 10}x${Math.round(height / 10) * 10}|${childSignature}`;
        const list = signatureMap.get(signature) ?? [];
        list.push({
          id: shape.id,
          name: shape.name,
          width,
          height,
          childCount: shapeChildren(shape)?.length ?? 0,
        });
        signatureMap.set(signature, list);
      }
      const children = shapeChildren(shape);
      if (children) walk(children);
    }
  };
  walk(doc.shapes);

  const clusters = [...signatureMap.entries()]
    .filter(([, nodes]) => nodes.length >= minCount)
    .map(([signature, nodes]) => {
      const avgWidth = Math.round(nodes.reduce((sum, node) => sum + node.width, 0) / nodes.length);
      const avgHeight = Math.round(nodes.reduce((sum, node) => sum + node.height, 0) / nodes.length);
      const widths = nodes.map((node) => node.width);
      const heights = nodes.map((node) => node.height);
      return {
        signature,
        count: nodes.length,
        avgWidth,
        avgHeight,
        widthRange: Math.round(Math.max(...widths) - Math.min(...widths)),
        heightRange: Math.round(Math.max(...heights) - Math.min(...heights)),
        confidence: calcClusterConfidence(nodes),
        examples: nodes.slice(0, 3).map((node) => ({ id: node.id, name: node.name })),
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);

  return { totalNodes, clusters };
}
