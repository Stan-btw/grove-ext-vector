/**
 * Vector Studio — layers panel as a Figma-style tree: groups and frames are
 * collapsible rows, children are indented and individually selectable.
 * Drag-reorder applies to top-level rows.
 */

import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Circle,
  Component as ComponentIcon,
  Eye,
  EyeOff,
  Frame,
  Group as GroupIcon,
  Lock,
  Minus,
  PenTool,
  Plus,
  Square,
  Type,
  Unlock,
} from 'lucide-react';
import { cn } from '@grove/ui';
import { type ComponentMaster, listComponents } from './components';
import type { LayerIssueMark } from './designIssues';
import { shapeChildren, type VectorShape } from './types';

const TYPE_ICONS: Record<VectorShape['type'], React.ReactNode> = {
  rect: <Square size={11} />,
  ellipse: <Circle size={11} />,
  line: <Minus size={11} />,
  path: <PenTool size={11} />,
  text: <Type size={11} />,
  group: <GroupIcon size={11} />,
  frame: <Frame size={11} />,
  instance: <ComponentIcon size={11} />,
};

interface LayersPanelProps {
  shapes: VectorShape[];
  selectedIds: string[];
  filterQuery?: string;
  onSelect: (id: string, additive: boolean) => void;
  onRename: (id: string, name: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleLocked: (id: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onInsertComponent: (master: ComponentMaster) => void;
  onContextMenu: (id: string, e: React.MouseEvent) => void;
  /** Lint marks by layer id, shown while the Audit panel is open. */
  issueMarks?: Map<string, LayerIssueMark>;
}

interface Row {
  shape: VectorShape;
  depth: number;
  /** Index in the top-level array (only for depth-0 rows, used by drag-reorder). */
  topIndex: number | null;
  hasChildren: boolean;
}

export function LayersPanel({
  shapes,
  selectedIds,
  filterQuery = '',
  onSelect,
  onRename,
  onToggleVisible,
  onToggleLocked,
  onReorder,
  onInsertComponent,
  onContextMenu,
  issueMarks,
}: LayersPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const q = filterQuery.trim().toLowerCase();

  // Topmost shape first (shapes render bottom→top), recursively.
  const rows: Row[] = [];
  const walk = (list: VectorShape[], depth: number, topIndexOf: (i: number) => number | null) => {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const shape = list[i];
      const children = shapeChildren(shape);
      rows.push({
        shape,
        depth,
        topIndex: q ? null : topIndexOf(i),
        hasChildren: !!children && children.length > 0,
      });
      if (children && children.length > 0 && (q || !collapsed.has(shape.id))) {
        walk(children, depth + 1, () => null);
      }
    }
  };
  walk(shapes, 0, (i) => i);
  const visibleRows = q
    ? rows.filter(
        (r) =>
          r.shape.name.toLowerCase().includes(q) || r.shape.type.toLowerCase().includes(q)
      )
    : rows;
  const components = listComponents(shapes).filter(
    (c) => !q || c.name.toLowerCase().includes(q)
  );

  const toggleCollapsed = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const commitRename = (id: string) => {
    const name = draft.trim();
    if (name) onRename(id, name);
    setEditingId(null);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-8 flex-shrink-0 items-center justify-between border-b border-border px-3">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Calques
        </span>
        <span className="text-[10px] tabular-nums text-muted-foreground">{shapes.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {visibleRows.length === 0 && (
          <div className="px-3 py-4 text-[11px] leading-relaxed text-muted-foreground">
            {q
              ? 'Aucun calque correspondant.'
              : "Canvas vide. Dessinez avec les outils (F pour un frame), ou demandez à l'assistant."}
          </div>
        )}
        {visibleRows.map(({ shape, depth, topIndex, hasChildren }) => {
          const isSelected = selectedIds.includes(shape.id);
          const isCollapsed = collapsed.has(shape.id);
          return (
            <div
              key={shape.id}
              draggable={editingId !== shape.id && topIndex !== null}
              onDragStart={() => topIndex !== null && setDragIndex(topIndex)}
              onDragOver={(e) => {
                if (topIndex === null) return;
                e.preventDefault();
                setOverIndex(topIndex);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDrop={(e) => {
                if (topIndex === null) return;
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== topIndex) onReorder(dragIndex, topIndex);
                setDragIndex(null);
                setOverIndex(null);
              }}
              onClick={(e) => onSelect(shape.id, e.shiftKey || e.metaKey)}
              onDoubleClick={() => {
                setEditingId(shape.id);
                setDraft(shape.name);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                onContextMenu(shape.id, e);
              }}
              style={{ paddingLeft: 8 + depth * 14 }}
              className={cn(
                'group mx-1 flex cursor-default items-center gap-1.5 rounded-md py-1.5 pr-2',
                isSelected
                  ? 'bg-primary/15 text-foreground'
                  : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                topIndex !== null &&
                  overIndex === topIndex &&
                  dragIndex !== null &&
                  dragIndex !== topIndex &&
                  'outline outline-1 outline-primary/60',
                !shape.visible && 'opacity-50'
              )}
            >
              {hasChildren ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCollapsed(shape.id);
                  }}
                  title={isCollapsed ? 'Déplier' : 'Replier'}
                  className="flex-shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  {isCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
                </button>
              ) : (
                <span className="w-[18px] flex-shrink-0" />
              )}
              <span
                className={cn(
                  'flex-shrink-0',
                  shape.isComponent || shape.type === 'instance'
                    ? 'text-violet-400'
                    : isSelected
                      ? 'text-primary-text'
                      : ''
                )}
                title={
                  shape.isComponent ? 'Composant principal' : shape.type === 'instance' ? 'Instance de composant' : undefined
                }
              >
                {TYPE_ICONS[shape.type]}
              </span>
              {editingId === shape.id ? (
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => commitRename(shape.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(shape.id);
                    if (e.key === 'Escape') setEditingId(null);
                    e.stopPropagation();
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="min-w-0 flex-1 rounded border border-border bg-background px-1 py-0 text-[11px] text-foreground outline-none focus:border-primary"
                />
              ) : (
                <span className="min-w-0 flex-1 truncate text-[11px]">{shape.name}</span>
              )}
              {(() => {
                const mark = issueMarks?.get(shape.id);
                if (!mark || (!mark.own && !isCollapsed)) return null;
                return (
                  <span
                    title={`${mark.count || 1} problème(s) ${mark.severity === 'error' ? 'bloquant(s)' : 'à vérifier'}`}
                    className={cn(
                      'flex h-3 min-w-3 flex-shrink-0 items-center justify-center rounded-full px-0.5 text-[7px] font-bold text-white',
                      mark.severity === 'error' ? 'bg-red-500' : 'bg-amber-500'
                    )}
                  >
                    {mark.count || ''}
                  </span>
                );
              })()}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLocked(shape.id);
                }}
                className={cn(
                  'flex-shrink-0 rounded p-0.5 hover:text-foreground',
                  shape.locked ? 'text-foreground' : 'text-muted-foreground opacity-0 group-hover:opacity-100'
                )}
                title={shape.locked ? 'Déverrouiller' : 'Verrouiller'}
              >
                {shape.locked ? <Lock size={10} /> : <Unlock size={10} />}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleVisible(shape.id);
                }}
                className={cn(
                  'flex-shrink-0 rounded p-0.5 hover:text-foreground',
                  shape.visible
                    ? 'text-muted-foreground opacity-0 group-hover:opacity-100'
                    : 'text-foreground'
                )}
                title={shape.visible ? 'Masquer' : 'Afficher'}
              >
                {shape.visible ? <Eye size={10} /> : <EyeOff size={10} />}
              </button>
            </div>
          );
        })}
      </div>
      {components.length > 0 && (
        <div className="max-h-40 flex-shrink-0 overflow-y-auto border-t border-border py-1">
          <div className="flex h-6 items-center justify-between px-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Composants
            </span>
            <span className="text-[10px] tabular-nums text-muted-foreground">{components.length}</span>
          </div>
          {components.map((master) => (
            <button
              key={master.id}
              onClick={() => onInsertComponent(master)}
              title={`Insérer une instance de « ${master.name} »`}
              className="mx-1 flex w-[calc(100%-8px)] items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            >
              <ComponentIcon size={11} className="flex-shrink-0 text-violet-400" />
              <span className="min-w-0 flex-1 truncate text-[11px]">{master.name}</span>
              <Plus size={11} className="flex-shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
