/**
 * Vector Studio — Audit panel copy and per-rule detail formatting.
 * Kepts separate from the panel so rule wording and fix labels stay testable.
 */

import type { LintFix, LintMessage } from './designLintTypes';
import type { DesignIssue } from './designIssues';

export interface RuleCopy {
  title: string;
  help: string;
}

export const RULE_COPY: Record<string, RuleCopy> = {
  'color-contrast': {
    title: 'Contraste du texte',
    help: 'Le texte doit rester lisible sur son fond (WCAG AA : 4,5:1, ou 3:1 pour le grand texte).',
  },
  'touch-target-size': {
    title: 'Cible tactile trop petite',
    help: 'Les contrôles interactifs doivent être assez grands pour être cliqués.',
  },
  'min-text-size': {
    title: 'Texte trop petit',
    help: 'Le texte doit rester lisible, avec une taille minimale de 12 px.',
  },
  'consistent-spacing': {
    title: 'Espacement hors échelle',
    help: 'Les gaps et paddings doivent suivre l’échelle d’espacement ou un multiple de 4 px.',
  },
  'consistent-radius': {
    title: 'Rayon hors échelle',
    help: 'Les rayons doivent suivre l’échelle ou former une pilule complète.',
  },
  'no-hardcoded-colors': {
    title: 'Couleur codée en dur',
    help: 'Une couleur qui correspond à un token doit être liée à ce token.',
  },
  'no-default-names': {
    title: 'Nom de calque par défaut',
    help: 'Renommez les calques pour décrire leur rôle.',
  },
  'prefer-auto-layout': {
    title: 'Auto-layout recommandé',
    help: 'Un cadre avec plusieurs enfants gagne à utiliser l’auto-layout.',
  },
  'text-style-required': {
    title: 'Style de texte non lié',
    help: 'Liez la typographie à un token de texte quand le document en définit.',
  },
  'no-hidden-layers': {
    title: 'Calque masqué',
    help: 'Un calque masqué peut être inutilisé ; supprimez-le ou gardez-le pour un état de composant.',
  },
  'no-deeply-nested': {
    title: 'Hiérarchie trop profonde',
    help: 'Aplatissez la structure ou extrayez un composant.',
  },
  'no-empty-frames': {
    title: 'Cadre vide',
    help: 'Un cadre vide sans fond peut être supprimé ou rempli.',
  },
  'pixel-perfect': {
    title: 'Valeurs sous-pixel',
    help: 'Arrondissez la géométrie aux pixels entiers pour un rendu net.',
  },
  'no-groups': {
    title: 'Groupe au lieu d’un cadre',
    help: 'Les groupes ne peuvent pas utiliser l’auto-layout ; convertissez-les en cadres.',
  },
  'effect-style-required': {
    title: 'Effet non lié',
    help: 'Extrayez les ombres et flous réutilisables dans des tokens.',
  },
  'no-mixed-styles': {
    title: 'Styles de texte mélangés',
    help: 'Séparez ou unifiez les styles d’un même calque texte.',
  },
  'no-detached-instances': {
    title: 'Composant potentiellement détaché',
    help: 'Un cadre qui ressemble à un composant devrait être une instance.',
  },
  'no-missing-components': {
    title: 'Composant maître introuvable',
    help: 'L’instance pointe vers un composant supprimé ou inconnu.',
  },
  'empty-document': {
    title: 'Page vide',
    help: 'Commencez par dessiner un cadre ou utilisez la palette de commandes.',
  },
};

export function ruleTitle(ruleId: string): string {
  return RULE_COPY[ruleId]?.title ?? ruleId;
}

export function ruleHelp(ruleId: string): string | null {
  return RULE_COPY[ruleId]?.help ?? null;
}

export type IssueSwatch =
  | { kind: 'color'; color: string }
  | { kind: 'contrast'; foreground: string; background: string };

export interface IssueAction {
  request: { nodeId: string; fix: LintFix };
  label: string;
  kind: LintFix['kind'];
}

function numberAt(message: LintMessage, key: string): number | undefined {
  const value = message.data?.[key];
  return typeof value === 'number' ? value : undefined;
}

function stringAt(message: LintMessage, key: string): string | undefined {
  const value = message.data?.[key];
  return typeof value === 'string' ? value : undefined;
}

function px(value: number | undefined): string {
  return value === undefined ? '' : `${Math.round(value * 100) / 100} px`;
}

/** The value that makes this finding different from others of the same rule. */
export function issueDetail(issue: DesignIssue): string | null {
  switch (issue.ruleId) {
    case 'color-contrast': {
      const ratio = numberAt(issue, 'ratio');
      return ratio === undefined ? null : `${ratio}:1`;
    }
    case 'touch-target-size': {
      const width = numberAt(issue, 'width');
      const height = numberAt(issue, 'height');
      return width === undefined || height === undefined ? null : `${width} × ${height}`;
    }
    case 'min-text-size':
      return px(numberAt(issue, 'fontSize')) || null;
    case 'consistent-radius':
      return px(numberAt(issue, 'radius')) || null;
    case 'consistent-spacing': {
      const property = stringAt(issue, 'property');
      const value = numberAt(issue, 'value');
      if (!property || value === undefined) return null;
      return `${property === 'gap' ? 'gap' : 'padding'} ${px(value)}`;
    }
    case 'no-hardcoded-colors': {
      const name = stringAt(issue, 'variableName');
      return name ? `token ${name}` : null;
    }
    case 'prefer-auto-layout': {
      const children = numberAt(issue, 'children');
      return children === undefined ? null : `${children} enfants`;
    }
    case 'no-deeply-nested': {
      const depth = numberAt(issue, 'depth');
      return depth === undefined ? null : `profondeur ${depth}`;
    }
    case 'pixel-perfect': {
      const parts = [
        ['x', numberAt(issue, 'x')],
        ['y', numberAt(issue, 'y')],
        ['W', numberAt(issue, 'width')],
        ['H', numberAt(issue, 'height')],
      ].flatMap(([label, value]) =>
        typeof value === 'number' ? [`${label} ${Math.round(value * 100) / 100}`] : []
      );
      return parts.length > 0 ? parts.join(', ') : null;
    }
    default:
      return null;
  }
}

/** A preview of the colors a finding is about. */
export function issueSwatch(issue: DesignIssue): IssueSwatch | null {
  if (issue.ruleId === 'no-hardcoded-colors') {
    const color = stringAt(issue, 'color');
    return color ? { kind: 'color', color } : null;
  }
  if (issue.ruleId === 'color-contrast') {
    const foreground = stringAt(issue, 'foreground');
    const background = stringAt(issue, 'background');
    return foreground && background ? { kind: 'contrast', foreground, background } : null;
  }
  return null;
}

const FULL_RADIUS = 9999;

function fixLabel(fix: LintFix): string {
  if (fix.kind === 'bind-variable') return `Lier « ${fix.variableName} »`;
  if (fix.kind === 'convert-to-frame') return 'Convertir en cadre';
  if (fix.kind === 'delete') return 'Supprimer le calque';
  const changes = Object.entries(fix.changes);
  if (
    changes.length !== 1 ||
    changes.some(([property]) => property === 'x' || property === 'y' || property === 'width' || property === 'height')
  ) {
    return 'Arrondir les pixels';
  }
  const [property, value] = changes[0];
  if (property === 'cornerRadius' && value === FULL_RADIUS) return 'Arrondir en pilule';
  return `Utiliser ${Math.round(value * 100) / 100} px`;
}

/** The one-step fix a row offers: the rule's safe fix, or its first suggestion. */
export function issueAction(issue: DesignIssue): IssueAction | null {
  const fix = issue.fix ?? issue.suggestions?.[0];
  if (!fix) return null;
  return { request: { nodeId: issue.nodeId, fix }, label: fixLabel(fix), kind: fix.kind };
}

export function safeFixesForGroup(issues: readonly DesignIssue[]): Array<{ nodeId: string; fix: LintFix }> {
  return issues.flatMap((issue) => (issue.fix ? [{ nodeId: issue.nodeId, fix: issue.fix }] : []));
}

export function suggestionFixesForGroup(issues: readonly DesignIssue[]): Array<{ nodeId: string; fix: LintFix }> {
  return issues.flatMap((issue) =>
    issue.suggestions && issue.suggestions.length > 0
      ? [{ nodeId: issue.nodeId, fix: issue.suggestions[0] }]
      : []
  );
}
