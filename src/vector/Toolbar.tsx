/**
 * Vector Studio — floating toolbar, pinned to the bottom center of the canvas
 * (Figma-style pill): select, frame (with size presets), shape tools grouped
 * in a flyout, pen, pencil, text, pan — plus undo/redo, Dev Mode and export.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  Circle,
  Code2,
  Copy,
  Download,
  FileCode,
  Frame,
  Hand,
  Hexagon,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  PenTool,
  Redo2,
  ScanSearch,
  Square,
  Star,
  Type,
  Undo2,
} from 'lucide-react';
import { cn } from '@grove/ui';
import type { VectorTool } from './types';

const SHAPE_TOOLS: Array<{ id: VectorTool; icon: React.ReactNode; label: string; key: string }> = [
  { id: 'rect', icon: <Square size={15} />, label: 'Rectangle', key: 'R' },
  { id: 'ellipse', icon: <Circle size={15} />, label: 'Ellipse', key: 'O' },
  { id: 'polygon', icon: <Hexagon size={15} />, label: 'Polygone', key: 'G' },
  { id: 'star', icon: <Star size={15} />, label: 'Étoile', key: 'S' },
  { id: 'line', icon: <Minus size={15} />, label: 'Ligne', key: 'L' },
  { id: 'arrow', icon: <MoveUpRight size={15} />, label: 'Flèche', key: '⇧L' },
];

export const FRAME_PRESETS: Array<{ label: string; width: number; height: number }> = [
  { label: 'iPhone 15 Pro', width: 393, height: 852 },
  { label: 'iPhone SE', width: 375, height: 667 },
  { label: 'iPad Pro 11"', width: 834, height: 1194 },
  { label: 'MacBook Air', width: 1280, height: 832 },
  { label: 'Desktop', width: 1440, height: 1024 },
  { label: 'A4', width: 595, height: 842 },
  { label: 'Carré (post)', width: 1080, height: 1080 },
  { label: 'Bannière X', width: 1500, height: 500 },
];

interface ToolbarProps {
  tool: VectorTool;
  setTool: (tool: VectorTool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  devMode: boolean;
  onToggleDevMode: () => void;
  auditOpen: boolean;
  onToggleAudit: () => void;
  copied: boolean;
  onCopySvg: () => void;
  onExportSvg: () => void;
  onInsertFramePreset: (label: string, width: number, height: number) => void;
  onExportPen?: () => void;
}

function IconButton({
  title,
  active,
  disabled,
  onClick,
  children,
}: {
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
        active
          ? 'bg-primary text-primary-foreground'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        disabled && 'opacity-30 hover:bg-transparent'
      )}
    >
      {children}
    </button>
  );
}

/** Popup anchored above the toolbar. */
function Flyout({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);
  return (
    <div
      ref={ref}
      className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 rounded-lg border border-border bg-popover/95 p-1 shadow-xl backdrop-blur-md"
    >
      {children}
    </div>
  );
}

export function Toolbar({
  tool,
  setTool,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  devMode,
  onToggleDevMode,
  auditOpen,
  onToggleAudit,
  copied,
  onCopySvg,
  onExportSvg,
  onInsertFramePreset,
  onExportPen,
}: ToolbarProps) {
  const [openMenu, setOpenMenu] = useState<'shapes' | 'frames' | null>(null);
  // The collapsed shape button shows the last shape tool used.
  const [lastShape, setLastShape] = useState<VectorTool>('rect');
  const activeShape = SHAPE_TOOLS.find((s) => s.id === tool);
  const shownShape = activeShape ?? SHAPE_TOOLS.find((s) => s.id === lastShape) ?? SHAPE_TOOLS[0];

  const pickShape = (id: VectorTool) => {
    setLastShape(id);
    setTool(id);
    setOpenMenu(null);
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-xl border border-border bg-card/90 px-1.5 py-1 shadow-2xl backdrop-blur-md">
        <IconButton title="Sélection (V)" active={tool === 'select'} onClick={() => setTool('select')}>
          <MousePointer2 size={15} />
        </IconButton>

        {/* Frame tool + presets flyout */}
        <div className="relative">
          <IconButton
            title="Frame (F) — cliquez à nouveau pour les tailles prédéfinies"
            active={tool === 'frame'}
            onClick={() => {
              if (tool === 'frame') setOpenMenu(openMenu === 'frames' ? null : 'frames');
              else setTool('frame');
            }}
          >
            <Frame size={15} />
          </IconButton>
          {openMenu === 'frames' && (
            <Flyout onClose={() => setOpenMenu(null)}>
              <div className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Tailles prédéfinies
              </div>
              <div className="flex w-48 flex-col">
                {FRAME_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => {
                      onInsertFramePreset(preset.label, preset.width, preset.height);
                      setOpenMenu(null);
                    }}
                    className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-[11px] text-foreground hover:bg-accent"
                  >
                    <span>{preset.label}</span>
                    <span className="tabular-nums text-[10px] text-muted-foreground">
                      {preset.width}×{preset.height}
                    </span>
                  </button>
                ))}
              </div>
            </Flyout>
          )}
        </div>

        {/* Shape tools flyout */}
        <div className="relative">
          <div
            className={cn(
              'flex h-8 items-center rounded-lg transition-colors',
              activeShape
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            <button
              onClick={() => pickShape(shownShape.id)}
              title={`${shownShape.label} (${shownShape.key})`}
              className="flex h-8 w-7 items-center justify-center rounded-l-lg pl-1"
            >
              {shownShape.icon}
            </button>
            <button
              onClick={() => setOpenMenu(openMenu === 'shapes' ? null : 'shapes')}
              title="Outils de forme"
              className="flex h-8 w-4 items-center justify-center rounded-r-lg pr-0.5"
            >
              <ChevronUp size={10} />
            </button>
          </div>
          {openMenu === 'shapes' && (
            <Flyout onClose={() => setOpenMenu(null)}>
              <div className="flex w-40 flex-col">
                {SHAPE_TOOLS.map((shape) => (
                  <button
                    key={shape.id}
                    onClick={() => pickShape(shape.id)}
                    className={cn(
                      'flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] hover:bg-accent',
                      tool === shape.id ? 'text-primary-text' : 'text-foreground'
                    )}
                  >
                    {shape.icon}
                    <span className="flex-1">{shape.label}</span>
                    <span className="text-[10px] text-muted-foreground">{shape.key}</span>
                  </button>
                ))}
              </div>
            </Flyout>
          )}
        </div>

        <IconButton title="Plume (P)" active={tool === 'pen'} onClick={() => setTool('pen')}>
          <PenTool size={15} />
        </IconButton>
        <IconButton title="Crayon — tracé libre (⇧P)" active={tool === 'pencil'} onClick={() => setTool('pencil')}>
          <Pencil size={15} />
        </IconButton>
        <IconButton title="Texte (T)" active={tool === 'text'} onClick={() => setTool('text')}>
          <Type size={15} />
        </IconButton>
        <IconButton title="Déplacer la vue (H)" active={tool === 'pan'} onClick={() => setTool('pan')}>
          <Hand size={15} />
        </IconButton>

        <div className="mx-1 h-5 w-px bg-border" />

        <IconButton title="Annuler (⌘Z)" disabled={!canUndo} onClick={onUndo}>
          <Undo2 size={15} />
        </IconButton>
        <IconButton title="Rétablir (⇧⌘Z)" disabled={!canRedo} onClick={onRedo}>
          <Redo2 size={15} />
        </IconButton>

        <div className="mx-1 h-5 w-px bg-border" />

        <button
          onClick={onToggleAudit}
          title="Audit du design — lint, contraste, palette, typographie & tokens"
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium transition-colors',
            auditOpen
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <ScanSearch size={14} />
          Audit
        </button>
        <button
          onClick={onToggleDevMode}
          title="Dev Mode — code React, Tailwind, CSS & SVG"
          className={cn(
            'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium transition-colors',
            devMode
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <Code2 size={14} />
          Dev
        </button>
        <IconButton title={copied ? 'Copié !' : 'Copier le SVG (sélection ou document)'} onClick={onCopySvg}>
          <Copy size={15} className={copied ? 'text-primary' : undefined} />
        </IconButton>
        <IconButton title="Exporter le document en .svg" onClick={onExportSvg}>
          <Download size={15} />
        </IconButton>
        {onExportPen && (
          <IconButton title="Exporter au format OpenPencil (.pen)" onClick={onExportPen}>
            <FileCode size={15} />
          </IconButton>
        )}
      </div>
    </div>
  );
}
