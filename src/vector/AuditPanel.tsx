/**
 * Vector Studio — Audit panel.
 *
 * Aligned with OpenPencil's design-check panel: page/selection/document scopes,
 * preset picker, severity filters, findings grouped by rule, copyable details,
 * one-click safe fixes and suggestion fixes, plus palette/typography/tokens.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Info,
  Layers,
  Palette,
  Ruler,
  ScanSearch,
  Sparkles,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import { cn } from '@grove/ui';
import type { VectorDocument } from './types';
import type { VectorPage } from './persistence';
import { auditDocument, type LintFixRequest } from './designLint';
import { extractDesignTokens, tokensToCss, tokensToJson, tokensToTailwind } from './designTokenExport';
import {
  countIssues,
  groupIssuesByRule,
  issuesWithin,
  toDesignIssues,
  type DesignIssue,
  type DesignIssueSeverity,
} from './designIssues';
import {
  issueAction,
  issueDetail,
  issueSwatch,
  ruleHelp,
  ruleTitle,
  safeFixesForGroup,
  suggestionFixesForGroup,
  type IssueAction,
} from './auditFormat';

interface AuditPanelProps {
  doc: VectorDocument;
  pages?: VectorPage[];
  activePageId?: string;
  selectedIds: string[];
  preset: 'recommended' | 'strict' | 'accessibility';
  onPresetChange: (preset: 'recommended' | 'strict' | 'accessibility') => void;
  onOpenIssue: (pageId: string, shapeId: string) => void;
  onApplyFix: (requests: LintFixRequest[]) => number;
  onApplyTokens?: () => number;
  onHoverIssue?: (shapeId: string | null) => void;
  onClose: () => void;
}

type Tab = 'issues' | 'analysis' | 'tokens';
type Scope = 'page' | 'selection' | 'document';
type TokenFormat = 'css' | 'json' | 'tailwind';

const SEVERITY_STYLE: Record<DesignIssueSeverity, { icon: React.ReactNode; text: string; bg: string; dot: string }> = {
  error: {
    icon: <AlertCircle size={13} />,
    text: 'text-red-400',
    bg: 'bg-red-500/10',
    dot: 'bg-red-400',
  },
  warning: {
    icon: <AlertTriangle size={13} />,
    text: 'text-amber-400',
    bg: 'bg-amber-500/10',
    dot: 'bg-amber-400',
  },
  info: { icon: <Info size={13} />, text: 'text-sky-400', bg: 'bg-sky-500/10', dot: 'bg-sky-400' },
};

const ROW_PAGE = 40;

function writeClipboard(text: string): Promise<void> {
  const write = window.grove?.writeClipboard
    ? window.grove.writeClipboard(text)
    : navigator.clipboard?.writeText(text);
  return Promise.resolve(write).catch(() => undefined);
}

function download(name: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function ScoreBadge({ score }: { score: number }) {
  const color = score >= 85 ? 'text-emerald-400' : score >= 60 ? 'text-amber-400' : 'text-red-400';
  return (
    <div className="flex items-center gap-2">
      <div
        className="relative flex h-10 w-10 items-center justify-center rounded-full"
        style={{
          color: 'currentColor',
          background: `conic-gradient(currentColor ${score * 3.6}deg, rgba(255,255,255,0.08) 0)`,
        }}
      >
        <div className="absolute inset-[3px] rounded-full bg-card" />
        <span className={cn('relative text-[11px] font-semibold tabular-nums', color)}>{score}</span>
      </div>
      <div className="leading-tight">
        <div className="text-[10px] font-medium text-foreground">Santé du design</div>
        <div className="text-[9px] text-muted-foreground">sur 100</div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-border bg-background/60 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-[14px] font-semibold tabular-nums text-foreground">{value}</div>
    </div>
  );
}

function Swatch({ issue }: { issue: DesignIssue }) {
  const swatch = issueSwatch(issue);
  if (!swatch) return null;
  if (swatch.kind === 'color') {
    return <span className="h-4 w-4 flex-shrink-0 rounded border border-border" style={{ backgroundColor: swatch.color }} />;
  }
  return (
    <span
      className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border border-border text-[8px] font-bold"
      style={{ backgroundColor: swatch.background, color: swatch.foreground }}
      title={`${swatch.foreground} sur ${swatch.background}`}
    >
      Aa
    </span>
  );
}

function IssueRow({
  issue,
  selected,
  canFix,
  onOpen,
  onFix,
  onHover,
}: {
  issue: DesignIssue;
  selected: boolean;
  canFix: boolean;
  onOpen: () => void;
  onFix: (action: IssueAction) => void;
  onHover: (id: string | null) => void;
}) {
  const style = SEVERITY_STYLE[issue.severity];
  const detail = issueDetail(issue);
  const action = issueAction(issue);
  return (
    <div
      className={cn(
        'group flex cursor-default items-start gap-2 border-b border-border/60 px-3 py-2 transition-colors hover:bg-accent/40',
        selected && 'bg-primary/10'
      )}
      onMouseEnter={() => onHover(issue.nodeId)}
      onMouseLeave={() => onHover(null)}
      onClick={onOpen}
    >
      <span className={cn('mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded', style.bg, style.text)}>
        {style.icon}
      </span>
      <Swatch issue={issue} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[11px] font-medium text-foreground">{issue.nodeName}</span>
          {detail && <span className="flex-shrink-0 text-[9px] tabular-nums text-muted-foreground">{detail}</span>}
        </span>
        <span className="mt-0.5 block text-[10px] leading-snug text-muted-foreground">{issue.message}</span>
        {issue.nodePath.length > 1 && (
          <span className="mt-0.5 block truncate text-[9px] text-muted-foreground/70">
            {issue.nodePath.slice(0, -1).join(' / ')}
          </span>
        )}
      </span>
      {action && canFix && (
        <button
          onClick={(event) => {
            event.stopPropagation();
            onFix(action);
          }}
          title={action.label}
          className="mt-0.5 hidden flex-shrink-0 items-center gap-1 rounded border border-border bg-background/70 px-1.5 py-0.5 text-[9px] text-muted-foreground hover:text-foreground group-hover:flex"
        >
          <Wand2 size={9} />
          Corriger
        </button>
      )}
    </div>
  );
}

export function AuditPanel({
  doc,
  pages,
  activePageId,
  selectedIds,
  preset,
  onPresetChange,
  onOpenIssue,
  onApplyFix,
  onApplyTokens,
  onHoverIssue,
  onClose,
}: AuditPanelProps) {
  const [tab, setTab] = useState<Tab>('issues');
  const [scope, setScope] = useState<Scope>('page');
  const [visibleSeverities, setVisibleSeverities] = useState<DesignIssueSeverity[]>(['error', 'warning', 'info']);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [rowLimits, setRowLimits] = useState<Record<string, number>>({});
  const [tokenFormat, setTokenFormat] = useState<TokenFormat>('css');
  const [tokenApplied, setTokenApplied] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [fixed, setFixed] = useState<number | null>(null);

  const pageId = activePageId ?? pages?.[0]?.id ?? 'page';

  const currentReport = useMemo(() => auditDocument(doc, { preset }), [doc, preset]);
  const currentIssues = useMemo(() => toDesignIssues(currentReport.messages, pageId), [currentReport.messages, pageId]);

  const pageData = useMemo(() => {
    if (!pages || pages.length === 0) {
      return [{ pageId, name: 'Page', report: currentReport, issues: currentIssues }];
    }
    return pages.map((page) => {
      if (page.id === pageId) return { pageId: page.id, name: page.name, report: currentReport, issues: currentIssues };
      const report = auditDocument(page.doc, { preset });
      return { pageId: page.id, name: page.name, report, issues: toDesignIssues(report.messages, page.id) };
    });
  }, [pages, pageId, currentReport, currentIssues, preset]);

  const allIssues = useMemo(() => pageData.flatMap((page) => page.issues), [pageData]);
  const scopedIssues = useMemo(() => {
    if (scope === 'page') return currentIssues;
    if (scope === 'document') return allIssues;
    return issuesWithin(currentIssues, doc.shapes, new Set(selectedIds));
  }, [scope, currentIssues, allIssues, doc.shapes, selectedIds]);

  const counts = useMemo(() => {
    const fromScope = countIssues(scopedIssues);
    const pagesCount = pageData.reduce(
      (acc, page) => {
        const pageCounts = countIssues(page.issues);
        acc.error += pageCounts.error;
        acc.warning += pageCounts.warning;
        acc.info += pageCounts.info;
        return acc;
      },
      { error: 0, warning: 0, info: 0 }
    );
    return scope === 'document' ? pagesCount : fromScope;
  }, [scopedIssues, pageData, scope]);

  const groups = useMemo(() => {
    const filtered = scopedIssues.filter((issue) => visibleSeverities.includes(issue.severity));
    return groupIssuesByRule(filtered);
  }, [scopedIssues, visibleSeverities]);

  const analysis = currentReport.analysis;
  const scopedScore = Math.max(
    0,
    100 - counts.error * 10 - counts.warning * 4 - counts.info
  );
  const tokens = useMemo(() => extractDesignTokens(doc), [doc]);
  const tokenText = useMemo(() => {
    if (tokenFormat === 'json') return tokensToJson(tokens);
    if (tokenFormat === 'tailwind') return tokensToTailwind(tokens);
    return tokensToCss(tokens);
  }, [tokenFormat, tokens]);

  const copy = (text: string, label: string) => {
    void writeClipboard(text).then(() => {
      setCopied(label);
      window.setTimeout(() => setCopied((current) => (current === label ? null : current)), 1400);
    });
  };

  const apply = (requests: LintFixRequest[]) => {
    if (requests.length === 0) return;
    const applied = onApplyFix(requests);
    if (applied > 0) {
      setFixed(applied);
      window.setTimeout(() => setFixed(null), 1600);
    }
  };

  const groupOpen = (ruleId: string, severity: DesignIssueSeverity) =>
    openGroups[ruleId] ?? severity !== 'info';
  const toggleGroup = (ruleId: string, severity: DesignIssueSeverity) => {
    setOpenGroups((current) => ({ ...current, [ruleId]: !groupOpen(ruleId, severity) }));
  };
  const rowLimit = (ruleId: string) => rowLimits[ruleId] ?? ROW_PAGE;

  const toggleSeverity = (severity: DesignIssueSeverity) => {
    setVisibleSeverities((current) =>
      current.includes(severity)
        ? current.length === 1
          ? current
          : current.filter((item) => item !== severity)
        : [...current, severity]
    );
  };

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'issues', label: 'Problèmes', icon: <ScanSearch size={11} />, count: scopedIssues.length },
    { id: 'analysis', label: 'Analyse', icon: <Palette size={11} /> },
    { id: 'tokens', label: 'Tokens', icon: <Ruler size={11} />, count: tokens.colors.length },
  ];

  return (
    <div className="relative flex h-full flex-col bg-card select-none">
      <div className="flex h-10 flex-shrink-0 items-center gap-2 border-b border-border px-3">
        <ScanSearch size={13} className="text-primary-text" />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold text-foreground">Audit du design</div>
          <div className="truncate text-[9px] text-muted-foreground">Lint · analyse · tokens — OpenPencil parity</div>
        </div>
        <button
          onClick={onClose}
          title="Fermer l'audit"
          className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X size={13} />
        </button>
      </div>

      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <ScoreBadge score={scopedScore} />
        <div className="flex flex-col items-end gap-0.5 text-[9px]">
          <span className="text-red-400">{counts.error} erreurs</span>
          <span className="text-amber-400">{counts.warning} alertes</span>
          <span className="text-sky-400">{counts.info} infos</span>
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-border px-3 py-1.5">
        <select
          value={preset}
          onChange={(event) => onPresetChange(event.target.value as typeof preset)}
          className="h-6 flex-1 rounded border border-border bg-background px-1.5 text-[10px] text-foreground outline-none focus:border-primary"
          title="Preset de règles"
        >
          <option value="recommended">Recommandé</option>
          <option value="strict">Strict</option>
          <option value="accessibility">Accessibilité</option>
        </select>
        <button
          onClick={() => apply(safeFixesForGroup(scopedIssues.filter((issue) => issue.pageId === pageId)))}
          disabled={safeFixesForGroup(scopedIssues.filter((issue) => issue.pageId === pageId)).length === 0}
          className="flex h-6 items-center gap-1 rounded border border-border px-1.5 text-[9px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          title="Appliquer toutes les corrections sûres de la page courante"
        >
          <Wand2 size={9} />
          Sûres
        </button>
        <button
          onClick={() => apply(suggestionFixesForGroup(scopedIssues.filter((issue) => issue.pageId === pageId)))}
          disabled={suggestionFixesForGroup(scopedIssues.filter((issue) => issue.pageId === pageId)).length === 0}
          className="flex h-6 items-center gap-1 rounded border border-border px-1.5 text-[9px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
          title="Appliquer la première suggestion de chaque problème de la page courante"
        >
          <Sparkles size={9} />
          Suggestions
        </button>
      </div>

      <div className="flex flex-shrink-0 border-b border-border">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'flex flex-1 items-center justify-center gap-1 border-b-2 px-1 py-1.5 text-[10px] font-medium transition-colors',
              tab === item.id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            {item.icon}
            {item.label}
            {item.count !== undefined && (
              <span className="rounded bg-accent px-1 text-[8px] tabular-nums text-muted-foreground">{item.count}</span>
            )}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'issues' && (
          <>
            <div className="flex items-center gap-1 border-b border-border px-3 py-1.5">
              {(['page', 'selection', 'document'] as const).map((item) => (
                <button
                  key={item}
                  onClick={() => setScope(item)}
                  disabled={item === 'selection' && selectedIds.length === 0}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[9px] transition-colors disabled:opacity-40',
                    scope === item
                      ? 'bg-primary/15 text-primary-text'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                >
                  {item === 'page' ? 'Page' : item === 'selection' ? 'Sélection' : 'Document'}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1">
                {(['error', 'warning', 'info'] as const).map((severity) => (
                  <button
                    key={severity}
                    onClick={() => toggleSeverity(severity)}
                    title={`${SEVERITY_STYLE[severity].text}`}
                    className={cn(
                      'rounded-full border p-1 transition-colors',
                      visibleSeverities.includes(severity) ? 'border-border' : 'border-transparent opacity-30'
                    )}
                  >
                    <span className={cn('block h-1.5 w-1.5 rounded-full', SEVERITY_STYLE[severity].dot)} />
                  </button>
                ))}
                <button
                  onClick={() => copy(currentReport.messages.map((message) => `${message.ruleId}: ${message.message}`).join('\n'), 'audit')}
                  className="flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted-foreground hover:text-foreground"
                >
                  <Copy size={9} />
                  {copied === 'audit' ? 'Copié' : 'Rapport'}
                </button>
              </div>
            </div>

            {groups.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <CheckCircle2 size={20} className="text-emerald-400" />
                <div className="text-[11px] font-medium text-foreground">
                  {scopedIssues.length > 0 ? 'Aucun problème pour ces filtres' : 'Aucun problème détecté'}
                </div>
                <div className="text-[10px] leading-relaxed text-muted-foreground">
                  {scope === 'selection'
                    ? 'Sélectionnez un ou plusieurs calques pour vérifier leur sous-arbre.'
                    : 'Noms, grille, contraste, tokens et composants sont cohérents.'}
                </div>
              </div>
            ) : (
              groups.map((group) => {
                const open = groupOpen(group.ruleId, group.severity);
                const fixable = group.issues.filter((issue) => issue.pageId === pageId);
                const safe = safeFixesForGroup(fixable);
                const suggestions = suggestionFixesForGroup(fixable);
                const style = SEVERITY_STYLE[group.severity];
                return (
                  <div key={group.ruleId} className="border-b border-border/70">
                    <div className="flex items-center gap-1.5 px-3 py-2">
                      <button
                        onClick={() => toggleGroup(group.ruleId, group.severity)}
                        className={cn('flex h-5 w-5 flex-shrink-0 items-center justify-center rounded', style.bg, style.text)}
                      >
                        {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                      </button>
                      <button
                        onClick={() => toggleGroup(group.ruleId, group.severity)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-[10px] font-semibold text-foreground">
                          {ruleTitle(group.ruleId)}
                          <span className="ml-1.5 rounded bg-accent px-1 text-[8px] tabular-nums text-muted-foreground">
                            {group.issues.length}
                          </span>
                        </div>
                        {ruleHelp(group.ruleId) && (
                          <div className="mt-0.5 truncate text-[9px] text-muted-foreground">{ruleHelp(group.ruleId)}</div>
                        )}
                      </button>
                      {(safe.length > 0 || suggestions.length > 0) && (
                        <button
                          onClick={() => apply(safe.length > 0 ? safe : suggestions)}
                          title={safe.length > 0 ? 'Appliquer les corrections sûres de ce groupe' : 'Appliquer la première suggestion'}
                          className="flex flex-shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <Wand2 size={9} />
                          {safe.length > 0 ? 'Corriger' : 'Suggestion'}
                        </button>
                      )}
                    </div>
                    {open && (
                      <div>
                        {group.issues.slice(0, rowLimit(group.ruleId)).map((issue) => (
                          <IssueRow
                            key={issue.id}
                            issue={issue}
                            selected={issue.pageId === pageId && selectedIds.includes(issue.nodeId)}
                            canFix={issue.pageId === pageId}
                            onOpen={() => onOpenIssue(issue.pageId, issue.nodeId)}
                            onFix={(action) => apply([action.request])}
                            onHover={(id) => onHoverIssue?.(id)}
                          />
                        ))}
                        {group.issues.length > rowLimit(group.ruleId) && (
                          <button
                            onClick={() =>
                              setRowLimits((current) => ({
                                ...current,
                                [group.ruleId]: rowLimit(group.ruleId) + ROW_PAGE * 4,
                              }))
                            }
                            className="w-full px-3 py-1.5 text-left text-[9px] text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            Afficher {Math.min(ROW_PAGE * 4, group.issues.length - rowLimit(group.ruleId))} problèmes de plus
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {tab === 'analysis' && (
          <div className="flex flex-col gap-3 px-3 py-3">
            <div className="grid grid-cols-2 gap-1.5">
              <Stat label="Nœuds" value={analysis.totalNodes} />
              <Stat label="Cadres" value={analysis.frameCount} />
              <Stat label="Composants" value={analysis.componentCount} />
              <Stat label="Instances" value={analysis.instanceCount} />
              <Stat
                label="Auto-layout"
                value={analysis.frameCount ? `${Math.round((analysis.autoLayoutFrames / analysis.frameCount) * 100)}%` : '—'}
              />
              <Stat label="Tokens liés" value={analysis.tokenBindings} />
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Palette size={10} /> Palette ({analysis.palette.length})
              </div>
              <div className="overflow-hidden rounded-md border border-border">
                {analysis.palette.length === 0 && (
                  <div className="px-2 py-3 text-[10px] text-muted-foreground">Aucune couleur solide.</div>
                )}
                {analysis.palette.map((color) => (
                  <button
                    key={color.value}
                    onClick={() => copy(color.value, color.value)}
                    title={`Copier ${color.value}`}
                    className="flex w-full items-center gap-2 border-b border-border/50 px-2 py-1 text-left last:border-0 hover:bg-accent/40"
                  >
                    <span className="h-4 w-4 flex-shrink-0 rounded border border-border" style={{ backgroundColor: color.value }} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-foreground">{color.value}</span>
                    {color.boundTokens[0] && (
                      <span className="rounded bg-primary/10 px-1 text-[8px] text-primary-text">{color.boundTokens[0]}</span>
                    )}
                    {!color.boundTokens[0] && color.token && (
                      <span className="rounded bg-accent px-1 text-[8px] text-muted-foreground">{color.token}</span>
                    )}
                    <span className="text-[9px] tabular-nums text-muted-foreground">{color.count}×</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Type size={10} /> Typographie
              </div>
              {analysis.typographyStyles.length === 0 ? (
                <div className="text-[10px] text-muted-foreground">Aucun calque de texte.</div>
              ) : (
                <div className="flex flex-col gap-1">
                  {analysis.typographyStyles.slice(0, 12).map((style) => (
                    <div key={`${style.family}-${style.size}-${style.weight}-${style.lineHeight}`} className="flex items-center justify-between gap-2 text-[10px]">
                      <span className="truncate text-foreground">{style.family}</span>
                      <span className="flex-shrink-0 font-mono text-[9px] text-muted-foreground">
                        {style.size}px · {style.weight} · {style.lineHeight}
                      </span>
                      <span className="w-6 flex-shrink-0 text-right tabular-nums text-muted-foreground">{style.count}×</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Layers size={10} /> Espacements
              </div>
              <div className="flex flex-wrap gap-1">
                {analysis.gaps.map((gap) => (
                  <span
                    key={`gap-${gap.value}`}
                    className={cn(
                      'rounded border px-1.5 py-0.5 font-mono text-[9px]',
                      gap.onGrid ? 'border-border text-muted-foreground' : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    )}
                  >
                    gap {gap.value} · {gap.count}×
                  </span>
                ))}
                {analysis.paddings.map((padding) => (
                  <span
                    key={`padding-${padding.value}`}
                    className={cn(
                      'rounded border px-1.5 py-0.5 font-mono text-[9px]',
                      padding.onGrid ? 'border-border text-muted-foreground' : 'border-amber-500/40 bg-amber-500/10 text-amber-400'
                    )}
                  >
                    pad {padding.value} · {padding.count}×
                  </span>
                ))}
                {analysis.radii
                  .filter((radius) => radius.value > 0)
                  .map((radius) => (
                    <span key={`radius-${radius.value}`} className="rounded border border-border px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                      r {radius.value} · {radius.count}×
                    </span>
                  ))}
              </div>
            </div>

            {analysis.clusters.length > 0 && (
              <div>
                <div className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Sparkles size={10} /> Structures répétées
                </div>
                <div className="flex flex-col gap-1">
                  {analysis.clusters.slice(0, 8).map((cluster) => (
                    <div key={cluster.signature} className="rounded border border-border bg-background/50 px-2 py-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[9px] text-foreground">{cluster.signature}</span>
                        <span className="flex-shrink-0 text-[9px] tabular-nums text-muted-foreground">
                          {cluster.count}× · {cluster.confidence}%
                        </span>
                      </div>
                      <div className="truncate text-[8px] text-muted-foreground">{cluster.examples.map((example) => example.name).join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'tokens' && (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <div className="text-[9px] text-muted-foreground">
                {tokens.colors.length} couleurs · {tokens.fontSizes.length} tailles · {tokens.spacing.length} espacements
              </div>
              <div className="flex gap-1">
                {(['css', 'json', 'tailwind'] as const).map((format) => (
                  <button
                    key={format}
                    onClick={() => setTokenFormat(format)}
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[9px] font-medium transition-colors',
                      tokenFormat === format
                        ? 'bg-primary/15 text-primary-text'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                  >
                    {format === 'tailwind' ? 'TW' : format.toUpperCase()}
                  </button>
                ))}
                {onApplyTokens && (
                  <button
                    onClick={() => {
                      if (onApplyTokens() > 0) {
                        setTokenApplied(true);
                        window.setTimeout(() => setTokenApplied(false), 1500);
                      }
                    }}
                    title="Adopter ces tokens dans le document pour activer les corrections de couleurs"
                    className="rounded border border-border px-1.5 py-0.5 text-[9px] text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {tokenApplied ? 'Appliqués' : 'Utiliser'}
                  </button>
                )}
              </div>
            </div>
            <div className="flex gap-1 border-b border-border px-3 py-2">
              <button
                onClick={() => copy(tokenText, tokenFormat)}
                className="flex h-6 flex-1 items-center justify-center gap-1 rounded border border-border text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Copy size={10} />
                {copied === tokenFormat ? 'Copié !' : 'Copier'}
              </button>
              <button
                onClick={() => {
                  if (tokenFormat === 'json') download('grove-tokens.json', tokenText, 'application/json');
                  else if (tokenFormat === 'tailwind') download('tokens.css', tokenText, 'text/css');
                  else download('grove-tokens.css', tokenText, 'text/css');
                }}
                className="flex h-6 flex-1 items-center justify-center gap-1 rounded border border-border text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Download size={10} />
                Télécharger
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[10px] leading-relaxed text-foreground select-all whitespace-pre">
              {tokenText}
            </pre>
          </div>
        )}
      </div>

      {fixed !== null && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-[9px] font-medium text-primary-foreground shadow-lg">
          {fixed} correction{fixed > 1 ? 's' : ''} appliquée{fixed > 1 ? 's' : ''}
        </div>
      )}
    </div>
  );
}
