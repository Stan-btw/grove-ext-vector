import { describe, expect, it } from 'vitest';
import {
  analyzeClusters,
  analyzeColors,
  analyzeDocument,
  analyzeSpacing,
  analyzeTypography,
  calcClusterConfidence,
} from '../../src/renderer/src/views/vector/designAnalysis';
import {
  extractDesignTokens,
  extractedToDesignTokens,
  tokensToCss,
  tokensToJson,
  tokensToTailwind,
} from '../../src/renderer/src/views/vector/designTokenExport';
import { analyzeOverlaps } from '../../src/renderer/src/views/vector/designOverlaps';
import {
  applyLintFixes,
  auditDocument,
  auditToMarkdown,
  lintDocument,
  safeFixes,
  suggestionFixes,
} from '../../src/renderer/src/views/vector/designLint';
import {
  groupIssuesByRule,
  layerIssueMarks,
  markersForIssues,
  toDesignIssues,
} from '../../src/renderer/src/views/vector/designIssues';
import {
  createDocument,
  type FrameShape,
  type InstanceShape,
  type RectShape,
  type TextShape,
  type VectorDocument,
} from '../../src/renderer/src/views/vector/types';

function frame(partial: Partial<FrameShape> = {}): FrameShape {
  return {
    id: 'frame-1',
    type: 'frame',
    name: 'Écran principal',
    visible: true,
    locked: false,
    fill: '#18181b',
    stroke: 'none',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 0,
    y: 0,
    width: 400,
    height: 300,
    rx: 16,
    clip: true,
    children: [],
    autoLayout: { direction: 'column', gap: 12, padding: 16, align: 'start' },
    ...partial,
  };
}

function text(partial: Partial<TextShape> = {}): TextShape {
  return {
    id: 'text-1',
    type: 'text',
    name: 'Titre principal',
    visible: true,
    locked: false,
    fill: '#f4f4f5',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 20,
    y: 40,
    text: 'Bonjour Grove',
    fontSize: 24,
    fontFamily: 'Inter, sans-serif',
    fontWeight: 600,
    ...partial,
  };
}

function rect(partial: Partial<RectShape> = {}): RectShape {
  return {
    id: 'rect-1',
    type: 'rect',
    name: 'Carte surface',
    visible: true,
    locked: false,
    fill: '#27272a',
    stroke: '#3f3f46',
    strokeWidth: 1,
    opacity: 1,
    rotation: 0,
    x: 10,
    y: 10,
    width: 120,
    height: 48,
    rx: 8,
    ...partial,
  };
}

function instance(partial: Partial<InstanceShape> = {}): InstanceShape {
  return {
    id: 'instance-1',
    type: 'instance',
    name: 'Bouton principal',
    visible: true,
    locked: false,
    fill: 'none',
    stroke: 'none',
    strokeWidth: 0,
    opacity: 1,
    rotation: 0,
    x: 40,
    y: 120,
    width: 120,
    height: 40,
    componentId: 'master-1',
    overrides: {},
    ...partial,
  };
}

function doc(shapes: VectorDocument['shapes'], tokens?: VectorDocument['tokens']): VectorDocument {
  return { ...createDocument(), width: 400, height: 300, shapes, tokens };
}

function messages(document: VectorDocument, preset = 'recommended') {
  return lintDocument(document, { preset }).messages;
}

describe('Vector Studio design analysis (OpenPencil analyze_* parity)', () => {
  it('inventories nodes, components, instances, palette and typography', () => {
    const componentMaster = frame({ id: 'master-1', name: 'Bouton maître', isComponent: true, x: 500 });
    const document = doc([frame({ children: [text(), rect()] }), instance(), componentMaster]);

    const analysis = analyzeDocument(document);

    expect(analysis.totalNodes).toBe(5);
    expect(analysis.frameCount).toBe(2);
    expect(analysis.textCount).toBe(1);
    expect(analysis.componentCount).toBe(1);
    expect(analysis.instanceCount).toBe(1);
    expect(analysis.autoLayoutFrames).toBe(2);
    expect(analysis.palette[0].value).toBe('#18181b');
    expect(analysis.palette.find((entry) => entry.value === '#f4f4f5')?.text).toBe(1);
    expect(analysis.typographyStyles[0]).toMatchObject({
      family: 'Inter, sans-serif',
      size: 24,
      weight: 600,
      count: 1,
    });
    expect(analysis.fontSizes).toEqual([{ value: 24, count: 1 }]);
    expect(analysis.gaps).toContainEqual({ value: 12, count: 2, onGrid: false });
    expect(analysis.paddings).toContainEqual({ value: 16, count: 2, onGrid: true });
  });

  it('returns the analyze_colors, typography, spacing and cluster contracts', () => {
    const document = doc([
      frame({
        children: [
          text({ fontSize: 13 }),
          rect({ x: 12, width: 120 }),
          rect({ id: 'rect-2', x: 12, width: 120 }),
        ],
      }),
    ]);

    const colors = analyzeColors(document, { showSimilar: true, threshold: 10 });
    expect(colors.totalNodes).toBe(4);
    expect(colors.uniqueColors).toBeGreaterThan(0);
    expect(colors.colors[0]).toHaveProperty('hex');
    expect(colors.colors[0]).toHaveProperty('count');
    expect(colors.colors[0]).toHaveProperty('variableName');

    const typography = analyzeTypography(document);
    expect(typography.totalTextNodes).toBe(1);
    expect(typography.styles?.[0]).toMatchObject({ family: 'Inter, sans-serif', size: 13 });

    const grouped = analyzeTypography(document, { groupBy: 'size' });
    expect(grouped.groups).toEqual([{ size: 13, count: 1 }]);

    const spacing = analyzeSpacing(document, 4);
    expect(spacing.gridSize).toBe(4);
    expect(spacing.gaps.length).toBeGreaterThan(0);

    const clusters = analyzeClusters(document, { minCount: 2, minSize: 30 });
    expect(clusters.clusters.some((cluster) => cluster.signature.startsWith('rect:120x50'))).toBe(true);
    expect(calcClusterConfidence([{ width: 100, height: 40, childCount: 0 }])).toBe(100);
  });

  it('finds sibling overlaps and parent overflow', () => {
    const document = doc([
      frame({
        children: [
          rect({ id: 'a', x: 10, y: 10, width: 100, height: 60 }),
          rect({ id: 'b', x: 60, y: 30, width: 100, height: 60 }),
          rect({ id: 'outside', x: 380, y: 10, width: 80, height: 40 }),
        ],
      }),
    ]);

    const result = analyzeOverlaps(document);
    expect(result.summary.overlapCount).toBeGreaterThan(0);
    expect(result.overlaps.some((item) => item.category === 'sibling-overlap')).toBe(true);
    expect(result.overlaps.some((item) => item.category === 'parent-overflow' && item.nodeA.id === 'outside')).toBe(true);
  });

  it('extracts document-driven tokens and exports CSS, JSON and Tailwind', () => {
    const document = doc([frame({ children: [text(), rect({ rx: 8 })] })]);

    const tokens = extractDesignTokens(document);
    const surface = tokens.colors.find((token) => token.value === '#18181b');

    expect(surface?.name).toBe('zinc-900');
    expect(surface?.token).toBe('$zinc-900');
    expect(tokens.fontSizes.map((token) => token.value)).toContain(24);
    expect(tokens.spacing.map((token) => token.value)).toEqual(expect.arrayContaining([12, 16]));
    expect(tokens.radii.map((token) => token.value)).toEqual(expect.arrayContaining([8, 16]));

    const css = tokensToCss(tokens);
    expect(css).toContain(':root {');
    expect(css).toContain('--grove-color-zinc-900: #18181b;');
    expect(css).toContain('--grove-font-size-24: 24px;');

    const json = JSON.parse(tokensToJson(tokens));
    expect(json.color['zinc-900']).toEqual({ $type: 'color', $value: '#18181b' });
    expect(json.fontSize['text-24']).toEqual({ $type: 'dimension', $value: '24px' });

    const tailwind = tokensToTailwind(tokens);
    expect(tailwind).toContain('@theme {');
    expect(tailwind).toContain('--color-zinc-900: #18181b;');

    const documentTokens = extractedToDesignTokens(tokens);
    expect(documentTokens.colors.some((token) => token.value === '#18181b')).toBe(true);
    expect(documentTokens.fontSizes?.some((token) => token.value === 24)).toBe(true);
  });
});

describe('Vector Studio design lint (OpenPencil lint parity)', () => {
  it('flags low-contrast text against its frame background', () => {
    const document = doc([frame({ children: [text({ fill: '#27272a' })] })]);

    const contrast = messages(document).find((issue) => issue.ruleId === 'color-contrast');

    expect(contrast).toBeDefined();
    expect(contrast!.severity).toBe('error');
    expect(contrast!.nodeId).toBe('text-1');
    expect(contrast!.data).toMatchObject({ foreground: '#27272a', background: '#18181b' });
  });

  it('accepts high-contrast text and resolves a filled sibling behind the text', () => {
    const siblingBacked = doc([
      frame({
        fill: 'none',
        children: [rect({ id: 'bg', name: 'Fond', x: 0, y: 0, width: 400, height: 300, fill: '#18181b' }), text()],
      }),
    ]);
    expect(messages(siblingBacked).some((issue) => issue.ruleId === 'color-contrast')).toBe(false);

    const highContrast = doc([frame({ children: [text()] })]);
    expect(messages(highContrast).some((issue) => issue.ruleId === 'color-contrast')).toBe(false);
  });

  it('flags default names, tiny text and subpixel geometry with OpenPencil rule ids', () => {
    const document = doc([
      rect({ name: 'Rectangle 1', x: 10.4, y: 10, width: 99.6, height: 40 }),
      text({ name: 'Texte', fontSize: 9, x: 7.2, y: 8 }),
    ]);

    const issues = messages(document);
    expect(issues.some((issue) => issue.ruleId === 'no-default-names' && issue.nodeId === 'rect-1')).toBe(true);
    expect(issues.some((issue) => issue.ruleId === 'min-text-size' && issue.nodeId === 'text-1')).toBe(true);
    expect(issues.some((issue) => issue.ruleId === 'pixel-perfect' && issue.nodeId === 'rect-1')).toBe(true);
    expect(issues.find((issue) => issue.ruleId === 'pixel-perfect')?.fix).toEqual({
      kind: 'set',
      changes: { x: 10, width: 100 },
    });
  });

  it('flags missing component masters and detached-looking frames', () => {
    const document = doc([
      instance({ componentId: 'nope' }),
      frame({ id: 'button-frame', name: 'Button primaire', autoLayout: { direction: 'row', gap: 8, padding: 12, align: 'center' }, children: [text()] }),
    ]);

    const recommended = messages(document);
    expect(recommended.some((issue) => issue.ruleId === 'no-missing-components' && issue.severity === 'error')).toBe(true);

    const strict = messages(document, 'strict');
    expect(strict.some((issue) => issue.ruleId === 'no-detached-instances')).toBe(true);
  });

  it('checks spacing/radius scale and creates safe or suggested fixes', () => {
    const document = doc([
      frame({
        id: 'bad-frame',
        name: 'Carte',
        rx: 10,
        autoLayout: { direction: 'column', gap: 7, padding: 13, align: 'start' },
        children: [text(), rect()],
      }),
    ]);

    const issues = messages(document);
    const spacing = issues.filter((issue) => issue.ruleId === 'consistent-spacing');
    const radius = issues.find((issue) => issue.ruleId === 'consistent-radius');

    expect(spacing.length).toBe(2);
    expect(spacing.every((issue) => issue.fix === undefined)).toBe(true);
    expect(spacing.every((issue) => issue.suggestions?.length === 1)).toBe(true);
    expect(radius?.suggestions?.[0]).toEqual({ kind: 'set', changes: { cornerRadius: 12 } });

    const fixed = applyLintFixes(document, suggestionFixes(issues));
    expect(fixed.applied).toBe(3);
    const updated = fixed.doc.shapes[0] as FrameShape;
    expect(updated.autoLayout?.gap).toBe(8);
    expect(updated.autoLayout?.padding).toBe(12);
    expect(updated.rx).toBe(12);
  });

  it('binds a hardcoded color to a matching document token as a safe fix', () => {
    const tokens = {
      colors: [{ id: 'zinc-900', name: 'Zinc 900', value: '#18181b', category: 'background' as const }],
      spacings: [],
      radii: [],
    };
    const document = doc([rect({ fill: '#18181b', stroke: 'none' })], tokens);

    const issues = messages(document);
    const hardcoded = issues.find((issue) => issue.ruleId === 'no-hardcoded-colors');
    expect(hardcoded?.fix).toEqual({
      kind: 'bind-variable',
      path: 'fills/0/color',
      variableId: 'zinc-900',
      variableName: 'Zinc 900',
    });

    const fixed = applyLintFixes(document, safeFixes(issues));
    expect(fixed.applied).toBe(1);
    expect((fixed.doc.shapes[0] as RectShape).fillToken).toBe('zinc-900');
    expect(messages(fixed.doc).some((issue) => issue.ruleId === 'no-hardcoded-colors')).toBe(false);
  });

  it('converts groups to frames and deletes hidden layers only when safe', () => {
    const hidden = rect({ id: 'hidden', name: 'Calque masqué', visible: false, x: 100, y: 100 });
    const lockedHidden = rect({ id: 'locked-hidden', name: 'Calque verrouillé', visible: false, locked: true, x: 200, y: 100 });
    const document = doc([
      { id: 'group-1', type: 'group', name: 'Groupe logo', visible: true, locked: false, fill: 'none', stroke: 'none', strokeWidth: 0, opacity: 1, rotation: 0, children: [rect({ id: 'dot', x: 0, y: 0, width: 10, height: 10 })] },
      hidden,
      lockedHidden,
    ]);

    const issues = messages(document);
    const fixed = applyLintFixes(document, suggestionFixes(issues));

    expect(fixed.applied).toBe(2);
    expect(fixed.doc.shapes.find((shape) => shape.id === 'group-1')?.type).toBe('frame');
    expect(fixed.doc.shapes.some((shape) => shape.id === 'hidden')).toBe(false);
    expect(fixed.doc.shapes.some((shape) => shape.id === 'locked-hidden')).toBe(true);
  });

  it('builds a scored report and a markdown summary for agents', () => {
    const report = auditDocument(doc([frame({ children: [text({ fill: '#27272a' })] })]));

    expect(report.score).toBeGreaterThanOrEqual(0);
    expect(report.score).toBeLessThan(100);
    expect(report.counts.error).toBeGreaterThan(0);
    expect(report.analysis.totalNodes).toBe(2);

    const markdown = auditToMarkdown(report);
    expect(markdown).toContain('## Audit du design — score');
    expect(markdown).toContain('### Erreurs');
    expect(markdown).toContain('color-contrast');
  });

  it('reports an empty page instead of crashing', () => {
    const report = auditDocument(createDocument());
    expect(report.messages.some((message) => message.ruleId === 'empty-document')).toBe(true);
    expect(report.score).toBe(99);
  });
});

describe('Vector Studio design issues (OpenPencil design-check parity)', () => {
  it('creates stable ids, groups by rule, markers and layer marks', () => {
    const document = doc([frame({ children: [text({ fill: '#27272a' })] })]);
    const report = auditDocument(document);
    const issues = toDesignIssues(report.messages, 'page-1');

    const contrast = issues.filter((issue) => issue.ruleId === 'color-contrast');
    expect(contrast[0].id).toBe('color-contrast:text-1:0');
    expect(groupIssuesByRule(issues)[0].issues.length).toBeGreaterThan(0);

    const markers = markersForIssues(issues);
    expect(markers[0]).toMatchObject({ nodeId: 'text-1', severity: 'error' });

    const marks = layerIssueMarks(issues, document.shapes);
    expect(marks.get('text-1')?.own).toBe(true);
    expect(marks.get('frame-1')?.own).toBe(false);
  });
});
