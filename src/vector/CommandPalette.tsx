import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ACTIONS, Action, ActionGroup } from './actions';
import { cn } from '@grove/ui';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  recent: string[];
  addRecent: (id: string) => void;
  actionContext: any; // Context matching ActionContext
  extraActions?: Action[];
}

function fuzzyMatch(text: string, query: string): { matches: boolean; score: number; indices: number[] } {
  const t = text.toLowerCase();
  const q = query.toLowerCase();
  let qIdx = 0;
  const indices: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === q[qIdx]) {
      indices.push(i);
      qIdx++;
      if (qIdx === q.length) {
        const spread = indices[indices.length - 1] - indices[0] + 1;
        const score = (q.length / spread) * 100;
        return { matches: true, score, indices };
      }
    }
  }
  return { matches: false, score: 0, indices: [] };
}

function HighlightedText({ text, indices }: { text: string; indices: number[] }) {
  if (indices.length === 0) return <span>{text}</span>;
  const indexSet = new Set(indices);
  return (
    <>
      {text.split('').map((char, idx) => {
        const isMatch = indexSet.has(idx);
        return isMatch ? (
          <mark key={idx} className="bg-primary/25 text-primary-text rounded-sm font-semibold">
            {char}
          </mark>
        ) : (
          <span key={idx}>{char}</span>
        );
      })}
    </>
  );
}

export function CommandPalette({
  isOpen,
  onClose,
  recent,
  addRecent,
  actionContext,
  extraActions = [],
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      // Autofocus input
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  // Click outside handling
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (isOpen && containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    return () => window.removeEventListener('pointerdown', handlePointerDown, true);
  }, [isOpen, onClose]);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isOpen && e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const GROUPS: ActionGroup[] = [
    'Outils',
    'Édition',
    'Affichage',
    'Insertion',
    'Pages',
    'Composants',
    'Fichier',
    'Aide',
  ];

  const allActions = useMemo(() => [...extraActions, ...ACTIONS], [extraActions]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();

    // Map all actions to their match status and scores
    const items = allActions.map((action) => {
      const isEnabled = action.when ? action.when(actionContext) : true;
      const disabled = action.disabled || !isEnabled;

      if (!q) {
        return { action, matches: true, score: 0, indices: [], disabled };
      }

      // Check substring match (highest priority)
      const labelLower = action.label.toLowerCase();
      const subIdx = labelLower.indexOf(q);
      if (subIdx >= 0) {
        const indices: number[] = [];
        for (let i = 0; i < q.length; i++) indices.push(subIdx + i);
        return {
          action,
          matches: true,
          score: 1000 - labelLower.length,
          indices,
          disabled,
        };
      }

      // Check keyword match
      const keywordMatch = action.keywords?.some((k) => k.toLowerCase().includes(q));
      if (keywordMatch) {
        return { action, matches: true, score: 500, indices: [], disabled };
      }

      // Check fuzzy match
      const fuzzy = fuzzyMatch(action.label, q);
      if (fuzzy.matches) {
        return { action, matches: true, score: fuzzy.score, indices: fuzzy.indices, disabled };
      }

      // Check ID match
      if (action.id.toLowerCase().includes(q)) {
        return { action, matches: true, score: 100, indices: [], disabled };
      }

      return { action, matches: false, score: 0, indices: [], disabled };
    }).filter((r) => r.matches);

    // Sort results by score descending
    const sorted = items.sort((a, b) => b.score - a.score);

    // Grouping structure
    const grouped: Record<string, typeof sorted> = {};
    const groupOrder: string[] = [];

    // 1. Show Recents at top if query is empty
    if (!q && recent.length > 0) {
      const recentResults = recent
        .map((id) => {
          const action = allActions.find((a) => a.id === id);
          if (!action) return null;
          const isEnabled = action.when ? action.when(actionContext) : true;
          const disabled = action.disabled || !isEnabled;
          return { action, matches: true, score: 0, indices: [], disabled };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (recentResults.length > 0) {
        grouped['Récents'] = recentResults;
        groupOrder.push('Récents');
      }
    }

    // 2. Add other groups in standard order
    GROUPS.forEach((g) => {
      const groupActions = sorted.filter((r) => r.action.group === g);
      if (groupActions.length > 0) {
        grouped[g] = groupActions;
        groupOrder.push(g);
      }
    });

    // 3. Build flat ordered list for selection navigation
    const flatList: typeof sorted = [];
    groupOrder.forEach((g) => {
      grouped[g].forEach((item) => {
        flatList.push(item);
      });
    });

    return { grouped, groupOrder, flatList };
  }, [query, recent, actionContext, allActions]);

  const enabledActions = useMemo(() => {
    return results.flatList.filter((item) => !item.disabled);
  }, [results.flatList]);

  // Adjust selectedIndex if it goes out of bounds
  useEffect(() => {
    if (enabledActions.length === 0) {
      setSelectedIndex(0);
    } else if (selectedIndex >= enabledActions.length) {
      setSelectedIndex(enabledActions.length - 1);
    }
  }, [enabledActions, selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (enabledActions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((idx) => (idx + 1) % enabledActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((idx) => (idx - 1 + enabledActions.length) % enabledActions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = enabledActions[selectedIndex];
      if (target && !target.disabled) {
        addRecent(target.action.id);
        target.action.run(actionContext);
        onClose();
      }
    }
  };

  if (!isOpen) return null;

  const currentSelectedActionId = enabledActions[selectedIndex]?.action.id;

  return (
    <div className="fixed inset-0 z-[99] flex items-start justify-center bg-background/40 p-4 pt-[15vh] backdrop-blur-xs">
      <div
        ref={containerRef}
        className="flex w-[520px] flex-col overflow-hidden rounded-xl border border-border bg-card/95 shadow-2xl backdrop-blur-md"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center border-b border-border px-3 py-2.5">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tapez une commande…"
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div className="max-h-[300px] overflow-y-auto p-1.5">
          {results.flatList.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">
              Aucun résultat pour « {query} »
            </div>
          ) : (
            results.groupOrder.map((groupName) => (
              <div key={groupName} className="mb-2 last:mb-0">
                <div className="px-2 py-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {groupName}
                </div>
                <div className="space-y-0.5">
                  {results.grouped[groupName].map((item) => {
                    const isSelected = item.action.id === currentSelectedActionId && !item.disabled;
                    return (
                      <button
                        key={item.action.id}
                        disabled={item.disabled}
                        onClick={() => {
                          if (!item.disabled) {
                            addRecent(item.action.id);
                            item.action.run(actionContext);
                            onClose();
                          }
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                          isSelected
                            ? 'bg-primary text-primary-foreground'
                            : 'text-foreground hover:bg-accent/50',
                          item.disabled && 'opacity-30 pointer-events-none'
                        )}
                      >
                        <div className="flex flex-col min-w-0 pr-4">
                          <span className="font-medium truncate">
                            <HighlightedText text={item.action.label} indices={item.indices} />
                          </span>
                          {item.action.description && (
                            <span
                              className={cn(
                                'text-[10px] truncate mt-0.5',
                                isSelected ? 'text-primary-foreground/70' : 'text-muted-foreground'
                              )}
                            >
                              {item.action.description}
                            </span>
                          )}
                        </div>
                        {item.action.shortcut && (
                          <span
                            className={cn(
                              'text-[10px] font-mono px-1.5 py-0.5 rounded border tracking-wide select-none flex-shrink-0',
                              isSelected
                                ? 'bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground'
                                : 'bg-muted border-border text-muted-foreground'
                            )}
                          >
                            {item.action.shortcut}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-muted/40 px-3.5 py-2 text-[10px] text-muted-foreground select-none">
          <div className="flex items-center gap-2">
            <span>↑↓ naviguer</span>
            <span className="text-border">·</span>
            <span>↵ exécuter</span>
            <span className="text-border">·</span>
            <span>esc fermer</span>
          </div>
          <span>Vector Command Palette</span>
        </div>
      </div>
    </div>
  );
}
