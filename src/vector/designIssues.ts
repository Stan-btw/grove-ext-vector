/**
 * Vector Studio — derived design-check data.
 * Stable issue identities, severity ordering, rule grouping, canvas marker and
 * Layers-panel marks, matching OpenPencil's design-check presentation model.
 */

import type { LintMessage, Severity } from './designLintTypes';
import { shapeChildren, type VectorShape } from './types';

export type DesignIssueSeverity = Exclude<Severity, 'off'>;

export interface DesignIssue extends LintMessage {
  /** Stable while the finding persists across re-checks. */
  id: string;
  pageId: string;
}

export interface DesignIssueGroup {
  ruleId: string;
  severity: DesignIssueSeverity;
  issues: DesignIssue[];
}

export type DesignIssueCounts = Record<DesignIssueSeverity, number>;

export interface DesignIssueMarker {
  nodeId: string;
  severity: DesignIssueSeverity;
  count: number;
}

export interface LayerIssueMark {
  severity: DesignIssueSeverity;
  count: number;
  /** Whether the layer has issues of its own; otherwise they are in descendants. */
  own: boolean;
}

export const DESIGN_ISSUE_SEVERITIES: readonly DesignIssueSeverity[] = ['error', 'warning', 'info'];

const RANK: Record<DesignIssueSeverity, number> = { error: 0, warning: 1, info: 2 };

export function issueSeverityRank(severity: DesignIssueSeverity): number {
  return RANK[severity];
}

export function compareIssueSeverity(
  a: { severity: DesignIssueSeverity },
  b: { severity: DesignIssueSeverity }
): number {
  return RANK[a.severity] - RANK[b.severity];
}

/** Adds a stable id and the page id to each message. */
export function toDesignIssues(
  messages: readonly LintMessage[],
  pageId: string
): DesignIssue[] {
  const seen = new Map<string, number>();
  return messages.map((message) => {
    const base = `${message.ruleId}:${message.nodeId}`;
    const index = seen.get(base) ?? 0;
    seen.set(base, index + 1);
    return { ...message, id: `${base}:${index}`, pageId };
  });
}

export function countIssues(issues: readonly DesignIssue[]): DesignIssueCounts {
  const counts: DesignIssueCounts = { error: 0, warning: 0, info: 0 };
  for (const issue of issues) counts[issue.severity] += 1;
  return counts;
}

/** One marker per layer with errors or warnings; suggestions stay in the panel. */
export function markersForIssues(issues: readonly DesignIssue[]): DesignIssueMarker[] {
  const markers = new Map<string, DesignIssueMarker>();
  for (const issue of issues) {
    if (issue.severity === 'info') continue;
    const marker = markers.get(issue.nodeId);
    if (!marker) {
      markers.set(issue.nodeId, { nodeId: issue.nodeId, severity: issue.severity, count: 1 });
      continue;
    }
    marker.count += 1;
    if (RANK[issue.severity] < RANK[marker.severity]) marker.severity = issue.severity;
  }
  return [...markers.values()];
}

/** Groups findings by rule, most severe and then most frequent first. */
export function groupIssuesByRule(issues: readonly DesignIssue[]): DesignIssueGroup[] {
  const groups = new Map<string, DesignIssueGroup>();
  for (const issue of issues) {
    const group = groups.get(issue.ruleId);
    if (group) group.issues.push(issue);
    else groups.set(issue.ruleId, { ruleId: issue.ruleId, severity: issue.severity, issues: [issue] });
  }
  return [...groups.values()].sort(
    (a, b) =>
      compareIssueSeverity(a, b) ||
      b.issues.length - a.issues.length ||
      a.ruleId.localeCompare(b.ruleId)
  );
}

/** Findings on the given layers or anywhere inside them. */
export function issuesWithin(
  issues: readonly DesignIssue[],
  shapes: VectorShape[],
  rootIds: ReadonlySet<string>
): DesignIssue[] {
  if (rootIds.size === 0) return [];
  const inside = new Set(rootIds);
  const walk = (list: VectorShape[]) => {
    for (const shape of list) {
      if (inside.has(shape.id)) {
        const children = shapeChildren(shape);
        if (children) {
          for (const child of children) {
            inside.add(child.id);
            walk([child]);
          }
        }
      } else {
        const children = shapeChildren(shape);
        if (children) walk(children);
      }
    }
  };
  walk(shapes);
  return issues.filter((issue) => inside.has(issue.nodeId));
}

export function mostSevereIssue(issues: readonly DesignIssue[]): DesignIssue | undefined {
  let result: DesignIssue | undefined;
  for (const issue of issues) {
    if (!result || RANK[issue.severity] < RANK[result.severity]) result = issue;
  }
  return result;
}

/** Marks for the Layers panel: own issues and ancestors containing errors/warnings. */
export function layerIssueMarks(
  issues: readonly DesignIssue[],
  shapes: VectorShape[]
): Map<string, LayerIssueMark> {
  const parentOf = new Map<string, string>();
  const walk = (list: VectorShape[], parent?: string) => {
    for (const shape of list) {
      if (parent) parentOf.set(shape.id, parent);
      const children = shapeChildren(shape);
      if (children) walk(children, shape.id);
    }
  };
  walk(shapes);

  const marks = new Map<string, LayerIssueMark>();
  for (const issue of issues) {
    if (issue.severity === 'info') continue;
    const mark = marks.get(issue.nodeId);
    marks.set(issue.nodeId, {
      severity: mark?.own
        ? RANK[issue.severity] < RANK[mark.severity]
          ? issue.severity
          : mark.severity
        : issue.severity,
      count: (mark?.own ? mark.count : 0) + 1,
      own: true,
    });
    let parentId = parentOf.get(issue.nodeId);
    while (parentId) {
      const existing = marks.get(parentId);
      if (!existing) {
        marks.set(parentId, { severity: issue.severity, count: 0, own: false });
      } else if (!existing.own && RANK[issue.severity] < RANK[existing.severity]) {
        existing.severity = issue.severity;
      }
      parentId = parentOf.get(parentId);
    }
  }
  return marks;
}

/** Map a node id to the most severe issue, for canvas markers and tooltips. */
export function issuesByNode(issues: readonly DesignIssue[]): Map<string, DesignIssue[]> {
  const map = new Map<string, DesignIssue[]>();
  for (const issue of issues) {
    const list = map.get(issue.nodeId) ?? [];
    list.push(issue);
    map.set(issue.nodeId, list);
  }
  return map;
}
