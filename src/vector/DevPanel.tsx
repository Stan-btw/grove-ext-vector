import React, { useState, useMemo } from 'react';
import { X, Copy, ChevronDown, ChevronRight } from 'lucide-react';
import type { VectorDocument, VectorShape } from './types';
import type { CodeSync } from './useCodeSync';
import { findComponentMaster } from './components';
import {
  extractLayout,
  extractBox,
  extractAppearance,
  extractFill,
  extractStroke,
  extractEffects,
  extractText,
  extractFrame,
  extractColors,
  type DevSection,
} from './devExtractors';
import { shapeToCss, shapesToCss } from './css';
import { emitReactComponent } from './codeEmission';
import { exportDocToPen } from './penFormat';
import { CodePanel } from './CodePanel';
import { cn } from '@grove/ui';

interface DevPanelProps {
  doc: VectorDocument;
  selectedShapes: VectorShape[];
  codeSync: CodeSync;
  onClose: () => void;
}

export function DevPanel({ doc, selectedShapes, codeSync, onClose }: DevPanelProps) {
  const [view, setView] = useState<'list' | 'code'>('list');
  const [lang, setLang] = useState<'css' | 'svg' | 'react' | 'pen'>('css');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const single = selectedShapes.length === 1 ? selectedShapes[0] : null;

  const toggleCollapse = (title: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(label);
    setTimeout(() => {
      setCopiedText((curr) => (curr === label ? null : curr));
    }, 1500);
  };

  // Generate CSS output based on selection
  const cssCode = useMemo(() => {
    if (selectedShapes.length === 0) {
      return shapesToCss(doc.shapes);
    }
    if (selectedShapes.length === 1) {
      return shapeToCss(selectedShapes[0]);
    }
    return shapesToCss(selectedShapes);
  }, [doc.shapes, selectedShapes]);

  // Generate React + Tailwind JSX output
  const reactCode = useMemo(() => {
    const targets = selectedShapes.length > 0 ? selectedShapes : doc.shapes;
    return emitReactComponent(targets, single?.name || 'DesignComponent');
  }, [doc.shapes, selectedShapes, single]);

  // Generate OpenPencil .pen JSON output
  const penCode = useMemo(() => {
    return exportDocToPen(doc, single?.name || 'Design');
  }, [doc, single]);

  // Extract structured sections for List view (only applicable to single selection)
  const sections = useMemo<DevSection[]>(() => {
    if (!single || single.type === 'instance') return [];
    return [
      extractLayout(single),
      extractBox(single),
      extractAppearance(single),
      extractFill(single),
      extractStroke(single),
      extractEffects(single),
      extractText(single),
      extractFrame(single),
      extractColors([single]),
    ].filter((s): s is DevSection => s !== null);
  }, [single]);

  return (
    <div className="relative flex h-full flex-col bg-card select-none">
      {/* 1. Structured Header */}
      <div className="flex h-9 items-center justify-between border-b border-border px-3 bg-muted/5 flex-shrink-0">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-[11px] text-foreground truncate">
              {single ? single.name : selectedShapes.length > 1 ? 'Sélection multiple' : 'Dev Mode'}
            </span>
            {single && (
              <span className="rounded bg-accent px-1.5 py-px text-[9px] font-medium text-muted-foreground uppercase">
                {single.type}
              </span>
            )}
          </div>
          {single?.type === 'instance' && (() => {
            const master = findComponentMaster(doc.shapes, single.componentId);
            return (
              <span className="text-[9px] text-muted-foreground leading-none mt-0.5 truncate">
                instance de « {master ? master.name : 'Composant'} »
              </span>
            );
          })()}
        </div>
        <button
          onClick={onClose}
          title="Fermer le Dev Mode"
          className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
        >
          <X size={13} />
        </button>
      </div>

      {/* 2. Box Model (only for single frame selection in CSS mode) */}
      {single && single.type === 'frame' && lang === 'css' && (
        <BoxModelDiagram shape={single} />
      )}

      {/* 3. View Toggle and Language Picker */}
      <div className="flex h-9 items-center justify-between border-b border-border px-3 py-1 bg-muted/10 flex-shrink-0">
        <div className="flex rounded-md bg-accent/40 p-0.5">
          <button
            onClick={() => setView('list')}
            disabled={lang !== 'css'}
            className={cn(
              'rounded-sm px-2.5 py-1 text-[10px] font-medium transition-all',
              view === 'list' && lang === 'css'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground disabled:opacity-40'
            )}
          >
            Liste
          </button>
          <button
            onClick={() => setView('code')}
            className={cn(
              'rounded-sm px-2.5 py-1 text-[10px] font-medium transition-all',
              view === 'code' || lang !== 'css'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Code
          </button>
        </div>

        <div className="relative flex items-center">
          <select
            value={lang}
            onChange={(e) => {
              const nextLang = e.target.value as 'css' | 'svg' | 'react' | 'pen';
              setLang(nextLang);
              if (nextLang !== 'css') {
                setView('code');
              }
            }}
            className="appearance-none rounded-md border border-border bg-background py-1 pl-2.5 pr-6 text-[10px] font-medium text-foreground outline-none hover:bg-accent/50 cursor-pointer transition-colors"
          >
            <option value="css">CSS</option>
            <option value="react">React (Tailwind)</option>
            <option value="pen">.pen (OpenPencil)</option>
            <option value="svg">SVG</option>
          </select>
          <ChevronDown
            size={10}
            className="absolute right-2 pointer-events-none text-muted-foreground"
          />
        </div>
      </div>

      {/* 4. Body Content */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {lang === 'svg' ? (
          /* SVG Code Mode: delegate back to CodePanel while keeping layout consistent */
          <CodePanel
            value={codeSync.value}
            dirty={codeSync.dirty}
            errors={codeSync.errors}
            scopeLabel={codeSync.scopeLabel}
            onChange={codeSync.onChange}
            onApply={codeSync.apply}
            onReset={codeSync.reset}
          />
        ) : lang === 'react' ? (
          /* React + Tailwind Mode (OpenPencil inspired) */
          <div className="relative h-full flex flex-col bg-background/30">
            <div className="absolute right-2 top-2 z-10">
              <button
                onClick={() => handleCopy(reactCode, 'react')}
                title="Copier le code React + Tailwind"
                className="flex items-center gap-1 rounded border border-border bg-background/80 px-2 py-1 text-[9px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-all shadow-sm"
              >
                <Copy size={10} />
                {copiedText === 'react' ? 'Copié !' : 'Copier JSX'}
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-foreground select-all whitespace-pre">
              {reactCode}
            </pre>
          </div>
        ) : lang === 'pen' ? (
          /* OpenPencil .pen JSON Format */
          <div className="relative h-full flex flex-col bg-background/30">
            <div className="absolute right-2 top-2 z-10">
              <button
                onClick={() => handleCopy(penCode, 'pen')}
                title="Copier le format OpenPencil .pen"
                className="flex items-center gap-1 rounded border border-border bg-background/80 px-2 py-1 text-[9px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-all shadow-sm"
              >
                <Copy size={10} />
                {copiedText === 'pen' ? 'Copié !' : 'Copier .pen'}
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-foreground select-all whitespace-pre">
              {penCode}
            </pre>
          </div>
        ) : view === 'code' ? (
          /* CSS Code Mode */
          <div className="relative h-full flex flex-col bg-background/30">
            <div className="absolute right-2 top-2 z-10">
              <button
                onClick={() => handleCopy(cssCode, 'css')}
                title="Copier tout le CSS"
                className="flex items-center gap-1 rounded border border-border bg-background/80 px-2 py-1 text-[9px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-all shadow-sm"
              >
                <Copy size={10} />
                {copiedText === 'css' ? 'Copié !' : 'Copier'}
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-foreground select-all whitespace-pre">
              {cssCode}
            </pre>
          </div>
        ) : (
          /* CSS List Mode */
          <div className="flex flex-col">
            {selectedShapes.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11px] text-muted-foreground leading-relaxed">
                Sélectionnez un élément sur le canvas pour inspecter ses propriétés.
              </div>
            ) : selectedShapes.length > 1 ? (
              <div className="px-3 py-6 text-center text-[11px] text-muted-foreground leading-relaxed">
                Sélection multiple : sélectionnez un seul élément pour lister ses propriétés.
              </div>
            ) : single?.type === 'instance' ? (
              <div className="px-3 py-6 text-center text-[11px] text-muted-foreground leading-relaxed">
                Les instances de composants n'ont pas de sections de propriétés directes.
              </div>
            ) : (
              sections.map((section) => (
                <DevSectionComponent
                  key={section.title}
                  section={section}
                  isCollapsed={collapsed.has(section.title)}
                  onToggle={() => toggleCollapse(section.title)}
                  onCopy={handleCopy}
                />
              ))
            )}
          </div>
        )}
      </div>

      {/* 5. Custom premium Copy Toast Alert */}
      {copiedText && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-primary/95 px-3 py-1 text-[9px] font-medium text-primary-foreground shadow-lg border border-primary/20 backdrop-blur-sm animate-in fade-in slide-in-from-bottom-2 duration-200">
          Copié {copiedText === 'css' ? 'CSS' : `"${copiedText}"`} !
        </div>
      )}
    </div>
  );
}

function BoxModelDiagram({ shape }: { shape: VectorShape }) {
  if (shape.type !== 'frame') return null;
  const padding = shape.autoLayout?.padding ?? 0;
  const gap = shape.autoLayout?.gap ?? 0;
  const width = Math.round(shape.width);
  const height = Math.round(shape.height);
  const contentW = Math.max(0, width - padding * 2);
  const contentH = Math.max(0, height - padding * 2);

  return (
    <div className="flex flex-col items-center justify-center border-b border-border bg-muted/20 px-3 py-4 select-none">
      {/* Outer Frame Box */}
      <div
        className="relative flex items-center justify-center rounded border border-orange-500/25 bg-orange-500/5 p-6 text-[10px] transition-all"
        style={{ minWidth: '190px', minHeight: '90px' }}
      >
        {/* Label of outer frame */}
        <div className="absolute left-2 top-1.5 font-mono text-[9px] text-orange-400 font-semibold uppercase tracking-wider">
          frame ({width} × {height})
        </div>

        {/* Padding value labels */}
        {padding > 0 && (
          <>
            <div className="absolute top-1 text-center font-mono text-[9px] text-orange-400/80">
              {padding}
            </div>
            <div className="absolute bottom-1 text-center font-mono text-[9px] text-orange-400/80">
              {padding}
            </div>
            <div className="absolute left-2 text-center font-mono text-[9px] text-orange-400/80">
              {padding}
            </div>
            <div className="absolute right-2 text-center font-mono text-[9px] text-orange-400/80">
              {padding}
            </div>
          </>
        )}

        {/* Inner Content Box */}
        <div className="relative flex flex-col items-center justify-center rounded border border-blue-500/25 bg-blue-500/5 px-6 py-2">
          <span className="font-mono text-[10px] font-semibold text-blue-400">
            {contentW} × {contentH}
          </span>
          {shape.autoLayout && gap > 0 && (
            <span className="text-[8px] text-blue-400/60 mt-0.5">
              gap: {gap}px
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

interface DevSectionComponentProps {
  section: DevSection;
  isCollapsed: boolean;
  onToggle: () => void;
  onCopy: (text: string, label: string) => void;
}

function DevSectionComponent({
  section,
  isCollapsed,
  onToggle,
  onCopy,
}: DevSectionComponentProps) {
  return (
    <div className="border-b border-border">
      <button
        onClick={onToggle}
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-wider text-muted-foreground hover:bg-accent/30 transition-colors"
      >
        {isCollapsed ? <ChevronRight size={10} /> : <ChevronDown size={10} />}
        <span>{section.title}</span>
      </button>

      {!isCollapsed && (
        <div className="flex flex-col pb-2">
          {section.title === 'Couleurs' ? (
            section.rows.map((row) => (
              <div
                key={row.name}
                onClick={() => onCopy(row.name, row.name)}
                className="group flex items-center gap-2 px-6 py-1 hover:bg-accent/40 cursor-pointer transition-colors"
              >
                <div
                  className="h-3 w-3 rounded-sm border border-border flex-shrink-0 shadow-sm"
                  style={{ backgroundColor: row.name }}
                />
                <span className="font-mono text-[11px] text-foreground select-all">
                  {row.name}
                </span>
                <span className="text-[10px] text-muted-foreground ml-auto truncate pr-2 group-hover:text-foreground transition-colors">
                  {row.value}
                </span>
              </div>
            ))
          ) : (
            section.rows.map((row) => (
              <div
                key={row.name}
                onClick={() => onCopy(`${row.name}: ${row.value};`, row.name)}
                className="group flex items-center justify-between px-6 py-1 hover:bg-accent/40 cursor-pointer font-mono text-[11px] transition-colors"
              >
                <span
                  className={cn(
                    'text-muted-foreground truncate mr-2',
                    row.isDefault === false && 'text-primary-text/90 font-semibold'
                  )}
                >
                  {row.name}:
                </span>
                <span
                  className={cn(
                    'text-foreground text-right truncate select-all group-hover:underline',
                    row.isDefault === false && 'text-primary-text font-medium'
                  )}
                >
                  {row.value};
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
