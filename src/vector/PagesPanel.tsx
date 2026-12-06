/**
 * Vector Studio — "Pages" section of the left sidebar (Figma-style):
 * switch, add, rename (double-click) and delete pages.
 */

import React, { useState } from 'react';
import { FileText, Plus, X } from 'lucide-react';
import { cn } from '@grove/ui';
import type { VectorPage } from './persistence';

interface PagesPanelProps {
  pages: VectorPage[];
  activePageId: string;
  onSwitch: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}

export function PagesPanel({ pages, activePageId, onSwitch, onAdd, onRename, onDelete }: PagesPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const commitRename = (id: string) => {
    const name = draft.trim();
    if (name) onRename(id, name);
    setEditingId(null);
  };

  return (
    <div className="flex-shrink-0 border-b border-border">
      <div className="flex h-8 items-center justify-between px-3">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Pages
        </span>
        <button
          onClick={onAdd}
          title="Ajouter une page"
          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Plus size={12} />
        </button>
      </div>
      <div className="max-h-36 overflow-y-auto pb-1.5">
        {pages.map((page) => {
          const isActive = page.id === activePageId;
          return (
            <div
              key={page.id}
              onClick={() => onSwitch(page.id)}
              onDoubleClick={() => {
                setEditingId(page.id);
                setDraft(page.name);
              }}
              className={cn(
                'group mx-1 flex cursor-default items-center gap-2 rounded-md px-2 py-1',
                isActive
                  ? 'bg-primary/15 text-foreground'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
              )}
            >
              <FileText size={11} className={cn('flex-shrink-0', isActive && 'text-primary-text')} />
              {editingId === page.id ? (
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => commitRename(page.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(page.id);
                    if (e.key === 'Escape') setEditingId(null);
                    e.stopPropagation();
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="min-w-0 flex-1 rounded border border-border bg-background px-1 py-0 text-[11px] text-foreground outline-none focus:border-primary"
                />
              ) : (
                <span className="min-w-0 flex-1 truncate text-[11px]">{page.name}</span>
              )}
              {pages.length > 1 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onDelete(page.id);
                  }}
                  title="Supprimer la page"
                  className="flex-shrink-0 rounded p-0.5 text-muted-foreground opacity-0 hover:text-red-400 group-hover:opacity-100"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
