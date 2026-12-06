/**
 * Vector Studio — drafts home: recent files as cards with live SVG
 * thumbnails, plus create / rename / duplicate / delete.
 */

import React, { useMemo, useRef, useState } from 'react';
import { CopyPlus, FilePen, Plus, Search, Trash2, Upload } from 'lucide-react';
import { cn } from '@grove/ui';
import { WindowQuickSearch } from '../ui/WindowQuickSearch';
import type { QuickSearchItem } from '../ui/quickSearchModel';
import { ContextMenu, type ContextMenuEntry } from './ContextMenu';
import { relativeTime, type VectorFile } from './persistence';
import { documentToSvg, parseSvgCode } from './svg';
import { parsePenFile } from './penFormat';
import { createPage } from './persistence';

interface FilesHomeProps {
  files: VectorFile[];
  onOpen: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onImportFile?: (file: VectorFile) => void;
}

function Thumbnail({ file }: { file: VectorFile }) {
  const page = file.pages.find((p) => p.id === file.activePageId) ?? file.pages[0];
  const src = useMemo(() => {
    if (!page) return null;
    try {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(documentToSvg(page.doc))}`;
    } catch {
      return null;
    }
  }, [page]);
  if (!src) return <div className="h-full w-full bg-muted" />;
  return <img src={src} alt="" draggable={false} className="h-full w-full object-cover" />;
}

export function FilesHome({
  files,
  onOpen,
  onCreate,
  onRename,
  onDuplicate,
  onDelete,
  onImportFile,
}: FilesHomeProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; fileId: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sorted = [...files].sort((a, b) => b.updatedAt - a.updatedAt);

  const quickSearchItems = useMemo<QuickSearchItem[]>(() => {
    const actions: QuickSearchItem[] = [
      {
        id: 'vec-create',
        label: 'Nouveau design',
        group: 'Actions Vector Studio',
        icon: <Plus size={14} />,
        onSelect: onCreate,
      },
      {
        id: 'vec-import',
        label: 'Importer un fichier (.pen, .svg)…',
        group: 'Actions Vector Studio',
        icon: <Upload size={14} />,
        onSelect: () => fileInputRef.current?.click(),
      },
    ];
    const drafts: QuickSearchItem[] = sorted.map((file) => ({
      id: `vec-file-${file.id}`,
      label: file.name,
      subtitle: `Modifié ${relativeTime(file.updatedAt)}`,
      badge: `${file.pages.length} page${file.pages.length > 1 ? 's' : ''}`,
      group: 'Brouillons',
      icon: <FilePen size={14} />,
      onSelect: () => onOpen(file.id),
    }));
    return [...actions, ...drafts];
  }, [onCreate, onOpen, sorted]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;

      if (file.name.endsWith('.svg')) {
        const parsed = parseSvgCode(content);
        const newFile: VectorFile = {
          id: `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name.replace(/\.svg$/i, ''),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          pages: [
            createPage('Page 1', {
              width: parsed.width ?? 1280,
              height: parsed.height ?? 800,
              background: parsed.background ?? 'transparent',
              shapes: parsed.shapes,
            }),
          ],
          activePageId: 'page-1',
        };
        onImportFile?.(newFile);
      } else {
        // Try parsing as .pen or .json
        const { file: parsedFile } = parsePenFile(content);
        if (parsedFile) {
          onImportFile?.(parsedFile);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const commitRename = (id: string) => {
    const name = draft.trim();
    if (name) onRename(id, name);
    setEditingId(null);
  };

  const menuEntries = (file: VectorFile): ContextMenuEntry[] => [
    {
      type: 'item',
      label: 'Renommer',
      icon: <FilePen size={13} />,
      onSelect: () => {
        setEditingId(file.id);
        setDraft(file.name);
      },
    },
    {
      type: 'item',
      label: 'Dupliquer',
      icon: <CopyPlus size={13} />,
      onSelect: () => onDuplicate(file.id),
    },
    { type: 'separator' },
    {
      type: 'item',
      label: 'Supprimer',
      icon: <Trash2 size={13} />,
      danger: true,
      onSelect: () => onDelete(file.id),
    },
  ];

  return (
    <div className="h-full overflow-y-auto bg-background text-foreground">
      <div className="mx-auto max-w-5xl px-8 py-8">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h1 className="text-lg font-semibold">Brouillons</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {sorted.length} fichier{sorted.length > 1 ? 's' : ''} · enregistrés automatiquement
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pen,.json,.svg"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              onClick={() => setQuickSearchOpen(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              title="Recherche rapide (⌘K)"
            >
              <Search size={13} />
              <span className="font-mono text-[10px]">⌘K</span>
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              title="Importer un fichier OpenPencil (.pen) ou SVG"
            >
              <Upload size={13} />
              Importer (.pen, .svg)
            </button>
            <button
              onClick={onCreate}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              <Plus size={14} />
              Nouveau design
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {sorted.map((file) => (
            <div
              key={file.id}
              onClick={() => editingId !== file.id && onOpen(file.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, fileId: file.id });
              }}
              className={cn(
                'group cursor-pointer overflow-hidden rounded-xl border border-border bg-card transition-colors',
                'hover:border-primary/50'
              )}
            >
              <div className="aspect-video w-full overflow-hidden border-b border-border bg-muted/40">
                <Thumbnail file={file} />
              </div>
              <div className="px-3 py-2.5">
                {editingId === file.id ? (
                  <input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => commitRename(file.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename(file.id);
                      if (e.key === 'Escape') setEditingId(null);
                      e.stopPropagation();
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full rounded border border-border bg-background px-1 py-0.5 text-xs text-foreground outline-none focus:border-primary"
                  />
                ) : (
                  <div
                    className="truncate text-xs font-medium"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingId(file.id);
                      setDraft(file.name);
                    }}
                  >
                    {file.name}
                  </div>
                )}
                <div className="mt-0.5 text-[10px] text-muted-foreground">
                  Modifié {relativeTime(file.updatedAt)}
                </div>
              </div>
            </div>
          ))}

          <button
            onClick={onCreate}
            className="flex aspect-[16/12.5] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
          >
            <Plus size={20} />
            <span className="text-xs">Nouveau design</span>
          </button>
        </div>
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          entries={menuEntries(sorted.find((f) => f.id === menu.fileId) ?? sorted[0])}
          onClose={() => setMenu(null)}
        />
      )}

      <WindowQuickSearch
        items={quickSearchItems}
        open={quickSearchOpen}
        onOpenChange={setQuickSearchOpen}
        placeholder="Rechercher un design ou exécuter une action…"
        footerLabel="Vector Studio · ⌘K"
      />
    </div>
  );
}
