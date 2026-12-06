/**
 * Vector Studio — right sidebar, Figma-style "Design" panel.
 *
 * Sections: Position (alignment, X/Y, rotation, flips) · Mise en page (W/H) ·
 * Apparence (opacity, corner radius) · Remplissage · Contour · Texte ·
 * Exporter. With no selection it shows the page settings instead.
 */

import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowRight,
  Component as ComponentIcon,
  Copy,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  Minus,
  Plus,
  Unlink,
  X,
} from 'lucide-react';
import { defaultAutoLayout, guessDirection } from './autoLayout';
import { collectOverridableLeaves, findComponentMaster } from './components';
import { shapeBBox, unionBBox } from './geometry';
import {
  defaultGradient,
  defaultShadow,
  type AutoLayout,
  type GradientFill,
  type ShapeOverride,
  type StrokeDash,
  type TextAlign,
  type VectorDocument,
  type VectorShape,
} from './types';

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

interface InspectorProps {
  doc: VectorDocument;
  selectedShapes: VectorShape[];
  onShapesChange: (updater: (shape: VectorShape) => VectorShape) => void;
  onMoveSelectionTo: (x: number, y: number) => void;
  onResizeSelectionTo: (width: number, height: number) => void;
  onDocChange: (patch: Partial<Pick<VectorDocument, 'width' | 'height' | 'background'>>) => void;
  onAlign: (mode: AlignMode) => void;
  onFlip: (axis: 'h' | 'v') => void;
  onDetachInstance: () => void;
  onOverrideChange: (instanceId: string, path: string, patch: ShapeOverride) => void;
  copied: boolean;
  onCopySvg: () => void;
  onExportSvg: () => void;
  onExportPng: (scale: number) => void;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="w-4 flex-shrink-0 text-[10px] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function NumberInput({
  value,
  onCommit,
  min,
  max,
  step = 1,
}: {
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  const [draft, setDraft] = React.useState(String(Math.round(value * 100) / 100));
  React.useEffect(() => {
    setDraft(String(Math.round(value * 100) / 100));
  }, [value]);
  const commit = () => {
    let parsed = parseFloat(draft);
    if (Number.isFinite(parsed)) {
      if (min !== undefined) parsed = Math.max(min, parsed);
      if (max !== undefined) parsed = Math.min(max, parsed);
      onCommit(parsed);
    } else setDraft(String(Math.round(value * 100) / 100));
  };
  return (
    <input
      type="number"
      step={step}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        e.stopPropagation();
      }}
      className="h-6 w-full min-w-0 rounded border border-border bg-background px-1.5 text-[11px] tabular-nums text-foreground outline-none [appearance:textfield] focus:border-primary [&::-webkit-inner-spin-button]:appearance-none"
    />
  );
}

function ColorInput({
  value,
  onCommit,
  allowNone,
}: {
  value: string;
  onCommit: (v: string) => void;
  allowNone?: boolean;
}) {
  const isNone = value === 'none' || value === '';
  const swatchValue = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#888888';
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <input
        type="color"
        value={swatchValue}
        onChange={(e) => onCommit(e.target.value)}
        className="h-6 w-7 flex-shrink-0 cursor-pointer rounded border border-border bg-transparent p-0.5"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => onCommit(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        spellCheck={false}
        className="h-6 w-full min-w-0 rounded border border-border bg-background px-1.5 font-mono text-[10px] text-foreground outline-none focus:border-primary"
      />
      {allowNone && (
        <button
          onClick={() => onCommit(isNone ? '#6366f1' : 'none')}
          title={isNone ? 'Activer' : 'Aucun'}
          className="h-6 flex-shrink-0 rounded border border-border px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
        >
          {isNone ? '+' : '∅'}
        </button>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border px-3 py-2.5">
      <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function MiniButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="flex h-6 flex-1 items-center justify-center rounded border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      {children}
    </button>
  );
}

function ExportSection({
  copied,
  onCopySvg,
  onExportSvg,
  onExportPng,
}: Pick<InspectorProps, 'copied' | 'onCopySvg' | 'onExportSvg' | 'onExportPng'>) {
  const buttonClass =
    'flex h-7 flex-1 items-center justify-center gap-1.5 rounded border border-border text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground';
  return (
    <Section title="Exporter">
      <div className="flex gap-1.5">
        <button onClick={onCopySvg} className={buttonClass}>
          <Copy size={12} />
          {copied ? 'Copié !' : 'Copier SVG'}
        </button>
        <button onClick={onExportSvg} className={buttonClass}>
          <Download size={12} />
          .svg
        </button>
      </div>
      <div className="flex gap-1.5">
        <button onClick={() => onExportPng(1)} className={buttonClass}>
          <Download size={12} />
          .png 1x
        </button>
        <button onClick={() => onExportPng(2)} className={buttonClass}>
          <Download size={12} />
          .png 2x
        </button>
      </div>
    </Section>
  );
}

// ─── Fill (solid / gradient) ────────────────────────────────────────────────────

function FillSection({
  shape,
  onShapesChange,
}: {
  shape: VectorShape;
  onShapesChange: InspectorProps['onShapesChange'];
}) {
  const gradient = shape.gradient;
  const mode: 'solid' | 'linear' | 'radial' = gradient ? gradient.type : 'solid';
  const setMode = (next: 'solid' | 'linear' | 'radial') => {
    onShapesChange((s) => {
      if (next === 'solid') return { ...s, gradient: undefined };
      if (s.gradient) return { ...s, gradient: { ...s.gradient, type: next } };
      return { ...s, gradient: defaultGradient(next, s.fill) };
    });
  };
  const patchGradient = (fn: (g: GradientFill) => GradientFill) =>
    onShapesChange((s) => (s.gradient ? { ...s, gradient: fn(s.gradient) } : s));

  return (
    <Section title="Remplissage">
      <div className="flex gap-1">
        {(
          [
            ['solid', 'Uni'],
            ['linear', 'Linéaire'],
            ['radial', 'Radial'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setMode(value)}
            className={`h-6 flex-1 rounded border text-[10px] transition-colors ${
              mode === value
                ? 'border-primary text-primary-text'
                : 'border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {!gradient && (
        <ColorInput
          value={shape.fill}
          allowNone
          onCommit={(v) => onShapesChange((s) => ({ ...s, fill: v }))}
        />
      )}
      {gradient && (
        <>
          {gradient.type === 'linear' && (
            <Field label="∠">
              <NumberInput
                value={gradient.angle}
                step={15}
                onCommit={(v) => patchGradient((g) => ({ ...g, angle: v }))}
              />
            </Field>
          )}
          <div
            className="h-4 rounded border border-border"
            style={{
              background: `linear-gradient(90deg, ${gradient.stops
                .map((s) => `${s.color} ${Math.round(s.offset * 100)}%`)
                .join(', ')})`,
            }}
          />
          {gradient.stops.map((stop, i) => (
            <div key={i} className="flex items-center gap-1">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(stop.color) ? stop.color : '#888888'}
                onChange={(e) =>
                  patchGradient((g) => ({
                    ...g,
                    stops: g.stops.map((s, j) => (j === i ? { ...s, color: e.target.value } : s)),
                  }))
                }
                className="h-6 w-7 flex-shrink-0 cursor-pointer rounded border border-border bg-transparent p-0.5"
              />
              <NumberInput
                value={Math.round(stop.offset * 100)}
                min={0}
                max={100}
                step={5}
                onCommit={(v) =>
                  patchGradient((g) => ({
                    ...g,
                    stops: g.stops
                      .map((s, j) => (j === i ? { ...s, offset: v / 100 } : s))
                      .sort((a, b) => a.offset - b.offset),
                  }))
                }
              />
              <button
                onClick={() =>
                  patchGradient((g) =>
                    g.stops.length > 2 ? { ...g, stops: g.stops.filter((_, j) => j !== i) } : g
                  )
                }
                disabled={gradient.stops.length <= 2}
                title="Supprimer le stop"
                className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded border border-border text-muted-foreground hover:text-foreground disabled:opacity-30"
              >
                <X size={10} />
              </button>
            </div>
          ))}
          <button
            onClick={() =>
              patchGradient((g) => {
                const last = g.stops[g.stops.length - 1];
                return { ...g, stops: [...g.stops, { offset: 1, color: last.color }] };
              })
            }
            className="flex h-6 items-center justify-center gap-1 rounded border border-border text-[10px] text-muted-foreground hover:text-foreground"
          >
            <Plus size={10} />
            Ajouter un stop
          </button>
        </>
      )}
    </Section>
  );
}

// ─── Effects (drop shadow, layer blur) ──────────────────────────────────────────

function EffectsSection({
  shape,
  onShapesChange,
}: {
  shape: VectorShape;
  onShapesChange: InspectorProps['onShapesChange'];
}) {
  const shadow = shape.shadow;
  return (
    <Section title="Effets">
      {shadow ? (
        <>
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Ombre portée</span>
            <button
              onClick={() => onShapesChange((s) => ({ ...s, shadow: undefined }))}
              title="Retirer l'ombre"
              className="flex h-5 w-5 items-center justify-center rounded border border-border hover:text-foreground"
            >
              <X size={10} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Field label="X">
              <NumberInput
                value={shadow.x}
                onCommit={(v) =>
                  onShapesChange((s) => (s.shadow ? { ...s, shadow: { ...s.shadow, x: v } } : s))
                }
              />
            </Field>
            <Field label="Y">
              <NumberInput
                value={shadow.y}
                onCommit={(v) =>
                  onShapesChange((s) => (s.shadow ? { ...s, shadow: { ...s.shadow, y: v } } : s))
                }
              />
            </Field>
            <Field label="Fl">
              <NumberInput
                value={shadow.blur}
                min={0}
                onCommit={(v) =>
                  onShapesChange((s) => (s.shadow ? { ...s, shadow: { ...s.shadow, blur: v } } : s))
                }
              />
            </Field>
          </div>
          <ColorInput
            value={shadow.color}
            onCommit={(v) =>
              onShapesChange((s) => (s.shadow ? { ...s, shadow: { ...s.shadow, color: v } } : s))
            }
          />
        </>
      ) : (
        <button
          onClick={() => onShapesChange((s) => ({ ...s, shadow: defaultShadow() }))}
          className="flex h-6 items-center justify-center gap-1 rounded border border-border text-[10px] text-muted-foreground hover:text-foreground"
        >
          <Plus size={10} />
          Ajouter une ombre
        </button>
      )}
      <Field label="Flou">
        <NumberInput
          value={shape.blur ?? 0}
          min={0}
          onCommit={(v) => onShapesChange((s) => ({ ...s, blur: v > 0 ? v : undefined }))}
        />
      </Field>
    </Section>
  );
}

export function Inspector({
  doc,
  selectedShapes,
  onShapesChange,
  onMoveSelectionTo,
  onResizeSelectionTo,
  onDocChange,
  onAlign,
  onFlip,
  onDetachInstance,
  onOverrideChange,
  copied,
  onCopySvg,
  onExportSvg,
  onExportPng,
}: InspectorProps) {
  if (selectedShapes.length === 0) {
    const transparent =
      !doc.background || doc.background === 'transparent' || doc.background === 'none';
    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <Section title="Page">
          <div className="text-[11px] text-muted-foreground">
            {doc.shapes.length} élément{doc.shapes.length > 1 ? 's' : ''} sur le canvas.
          </div>
        </Section>
        <Section title="Fond d'export">
          <Field label="BG">
            <ColorInput
              value={transparent ? 'none' : doc.background}
              allowNone
              onCommit={(v) => onDocChange({ background: v === 'none' ? 'transparent' : v })}
            />
          </Field>
          <div className="text-[10px] text-muted-foreground">
            Transparent par défaut. La couleur n'est ajoutée qu'à l'export.
          </div>
        </Section>
        <ExportSection
          copied={copied}
          onCopySvg={onCopySvg}
          onExportSvg={onExportSvg}
          onExportPng={onExportPng}
        />
        <div className="px-3 py-3 text-[11px] leading-relaxed text-muted-foreground">
          Sélectionnez un élément pour modifier ses propriétés.
        </div>
      </div>
    );
  }

  const bbox = unionBBox(selectedShapes.map(shapeBBox));
  const single = selectedShapes.length === 1 ? selectedShapes[0] : null;
  const first = selectedShapes[0];

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] font-medium">
        <span className="min-w-0 flex-1 truncate">
          {single ? single.name : `${selectedShapes.length} éléments`}
        </span>
        {single?.isComponent && (
          <span className="flex flex-shrink-0 items-center gap-1 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-normal text-violet-400">
            <ComponentIcon size={10} />
            Composant
          </span>
        )}
      </div>

      <Section title="Position">
        <div className="flex gap-1">
          <MiniButton title="Aligner à gauche" onClick={() => onAlign('left')}>
            <AlignStartVertical size={12} />
          </MiniButton>
          <MiniButton title="Centrer horizontalement" onClick={() => onAlign('center')}>
            <AlignCenterVertical size={12} />
          </MiniButton>
          <MiniButton title="Aligner à droite" onClick={() => onAlign('right')}>
            <AlignEndVertical size={12} />
          </MiniButton>
          <MiniButton title="Aligner en haut" onClick={() => onAlign('top')}>
            <AlignStartHorizontal size={12} />
          </MiniButton>
          <MiniButton title="Centrer verticalement" onClick={() => onAlign('middle')}>
            <AlignCenterHorizontal size={12} />
          </MiniButton>
          <MiniButton title="Aligner en bas" onClick={() => onAlign('bottom')}>
            <AlignEndHorizontal size={12} />
          </MiniButton>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Field label="X">
            <NumberInput value={bbox.x} onCommit={(v) => onMoveSelectionTo(v, bbox.y)} />
          </Field>
          <Field label="Y">
            <NumberInput value={bbox.y} onCommit={(v) => onMoveSelectionTo(bbox.x, v)} />
          </Field>
        </div>
        <div className="flex items-center gap-1.5">
          <Field label="∠">
            <NumberInput
              value={single?.rotation ?? 0}
              onCommit={(v) => onShapesChange((s) => ({ ...s, rotation: v }))}
            />
          </Field>
          <MiniButton title="Retourner horizontalement" onClick={() => onFlip('h')}>
            <FlipHorizontal2 size={12} />
          </MiniButton>
          <MiniButton title="Retourner verticalement" onClick={() => onFlip('v')}>
            <FlipVertical2 size={12} />
          </MiniButton>
        </div>
      </Section>

      <Section title="Mise en page">
        <div className="grid grid-cols-2 gap-1.5">
          <Field label="L">
            <NumberInput
              value={bbox.width}
              min={1}
              onCommit={(v) => onResizeSelectionTo(v, bbox.height)}
            />
          </Field>
          <Field label="H">
            <NumberInput
              value={bbox.height}
              min={1}
              onCommit={(v) => onResizeSelectionTo(bbox.width, v)}
            />
          </Field>
        </div>
      </Section>

      <Section title="Apparence">
        <div className="grid grid-cols-2 gap-1.5">
          <Field label="Op">
            <NumberInput
              value={Math.round(first.opacity * 100)}
              min={0}
              max={100}
              step={5}
              onCommit={(v) => onShapesChange((s) => ({ ...s, opacity: v / 100 }))}
            />
          </Field>
          {(single?.type === 'rect' || single?.type === 'frame') && (
            <Field label="⌒">
              <NumberInput
                value={single.rx}
                min={0}
                onCommit={(v) =>
                  onShapesChange((s) =>
                    s.type === 'rect' || s.type === 'frame' ? { ...s, rx: v } : s
                  )
                }
              />
            </Field>
          )}
        </div>
      </Section>

      {single?.type === 'frame' && (
        <Section title="Auto layout">
          {single.autoLayout ? (
            (() => {
              const layout = single.autoLayout;
              const patch = (p: Partial<AutoLayout>) =>
                onShapesChange((s) =>
                  s.type === 'frame' && s.autoLayout
                    ? { ...s, autoLayout: { ...s.autoLayout, ...p } }
                    : s
                );
              return (
                <>
                  <div className="flex gap-1">
                    <MiniButton title="Direction : ligne" onClick={() => patch({ direction: 'row' })}>
                      <ArrowRight size={12} className={layout.direction === 'row' ? 'text-primary-text' : undefined} />
                    </MiniButton>
                    <MiniButton title="Direction : colonne" onClick={() => patch({ direction: 'column' })}>
                      <ArrowDown size={12} className={layout.direction === 'column' ? 'text-primary-text' : undefined} />
                    </MiniButton>
                    <MiniButton
                      title="Retirer l'auto layout"
                      onClick={() =>
                        onShapesChange((s) =>
                          s.type === 'frame' ? { ...s, autoLayout: undefined } : s
                        )
                      }
                    >
                      <Minus size={12} />
                    </MiniButton>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Field label="Gap">
                      <NumberInput value={layout.gap} min={0} onCommit={(v) => patch({ gap: v })} />
                    </Field>
                    <Field label="Pad">
                      <NumberInput value={layout.padding} min={0} onCommit={(v) => patch({ padding: v })} />
                    </Field>
                  </div>
                  <div className="flex gap-1">
                    {(['start', 'center', 'end'] as const).map((align) => (
                      <MiniButton
                        key={align}
                        title={
                          align === 'start' ? 'Aligner au début' : align === 'center' ? 'Centrer' : 'Aligner à la fin'
                        }
                        onClick={() => patch({ align })}
                      >
                        {align === 'start' ? (
                          <AlignStartHorizontal size={12} className={layout.align === 'start' ? 'text-primary-text' : undefined} />
                        ) : align === 'center' ? (
                          <AlignCenterHorizontal size={12} className={layout.align === 'center' ? 'text-primary-text' : undefined} />
                        ) : (
                          <AlignEndHorizontal size={12} className={layout.align === 'end' ? 'text-primary-text' : undefined} />
                        )}
                      </MiniButton>
                    ))}
                  </div>
                </>
              );
            })()
          ) : (
            <button
              onClick={() =>
                onShapesChange((s) =>
                  s.type === 'frame'
                    ? { ...s, autoLayout: defaultAutoLayout(guessDirection(s.children)) }
                    : s
                )
              }
              className="flex h-7 items-center justify-center gap-1.5 rounded border border-border text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <Plus size={12} />
              Ajouter l'auto layout (⇧A)
            </button>
          )}
        </Section>
      )}

      {first.type !== 'line' && first.type !== 'group' && first.type !== 'instance' && (
        <FillSection shape={first} onShapesChange={onShapesChange} />
      )}

      {first.type !== 'group' && first.type !== 'instance' && (
        <Section title="Contour">
          <ColorInput
            value={first.type === 'line' && first.stroke === 'none' ? first.fill : first.stroke}
            allowNone={first.type !== 'line'}
            onCommit={(v) => onShapesChange((s) => ({ ...s, stroke: v }))}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Ép">
              <NumberInput
                value={first.strokeWidth}
                min={0}
                step={0.5}
                onCommit={(v) => onShapesChange((s) => ({ ...s, strokeWidth: v }))}
              />
            </Field>
            <select
              value={first.dash ?? 'solid'}
              onChange={(e) =>
                onShapesChange((s) => ({
                  ...s,
                  dash: e.target.value === 'solid' ? undefined : (e.target.value as StrokeDash),
                }))
              }
              className="h-6 w-full min-w-0 rounded border border-border bg-background px-1 text-[11px] text-foreground outline-none focus:border-primary"
            >
              <option value="solid">Plein</option>
              <option value="dashed">Tirets</option>
              <option value="dotted">Pointillé</option>
            </select>
          </div>
        </Section>
      )}

      {first.type !== 'instance' && <EffectsSection shape={first} onShapesChange={onShapesChange} />}

      {single?.type === 'group' && (
        <Section title="Groupe">
          <div className="text-[10px] leading-relaxed text-muted-foreground">
            {single.children.length} élément{single.children.length > 1 ? 's' : ''} — ⇧⌘G pour
            dégrouper.
          </div>
        </Section>
      )}

      {single?.type === 'text' && (
        <Section title="Texte">
          <textarea
            value={single.text}
            onChange={(e) =>
              onShapesChange((s) => (s.type === 'text' ? { ...s, text: e.target.value } : s))
            }
            onKeyDown={(e) => e.stopPropagation()}
            rows={2}
            className="w-full resize-none rounded border border-border bg-background px-1.5 py-1 text-[11px] text-foreground outline-none focus:border-primary"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Tz">
              <NumberInput
                value={single.fontSize}
                min={1}
                onCommit={(v) =>
                  onShapesChange((s) => (s.type === 'text' ? { ...s, fontSize: v } : s))
                }
              />
            </Field>
            <Field label="Gr">
              <NumberInput
                value={single.fontWeight}
                min={100}
                step={100}
                onCommit={(v) =>
                  onShapesChange((s) =>
                    s.type === 'text' ? { ...s, fontWeight: Math.min(900, v) } : s
                  )
                }
              />
            </Field>
          </div>
          <div className="flex gap-1">
            {(
              [
                ['left', 'Aligner à gauche', AlignLeft],
                ['center', 'Centrer', AlignCenter],
                ['right', 'Aligner à droite', AlignRight],
              ] as const
            ).map(([align, title, Icon]) => (
              <MiniButton
                key={align}
                title={title}
                onClick={() =>
                  onShapesChange((s) =>
                    s.type === 'text'
                      ? { ...s, textAlign: align === 'left' ? undefined : (align as TextAlign) }
                      : s
                  )
                }
              >
                <Icon
                  size={12}
                  className={(single.textAlign ?? 'left') === align ? 'text-primary-text' : undefined}
                />
              </MiniButton>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Int">
              <NumberInput
                value={single.lineHeight ?? 1.2}
                min={0.5}
                max={4}
                step={0.1}
                onCommit={(v) =>
                  onShapesChange((s) => (s.type === 'text' ? { ...s, lineHeight: v } : s))
                }
              />
            </Field>
            <Field label="Esp">
              <NumberInput
                value={single.letterSpacing ?? 0}
                step={0.5}
                onCommit={(v) =>
                  onShapesChange((s) =>
                    s.type === 'text' ? { ...s, letterSpacing: v || undefined } : s
                  )
                }
              />
            </Field>
          </div>
        </Section>
      )}

      {single?.type === 'instance' && (
        <Section title="Composant">
          {(() => {
            const master = findComponentMaster(doc.shapes, single.componentId);
            if (!master) {
              return (
                <div className="text-[10px] leading-relaxed text-muted-foreground">
                  Composant introuvable (supprimé).
                </div>
              );
            }
            const leaves = collectOverridableLeaves(master);
            return (
              <>
                <div className="text-[10px] leading-relaxed text-muted-foreground">
                  Instance de « {master.name} ».
                </div>
                <button
                  onClick={onDetachInstance}
                  className="flex h-7 items-center justify-center gap-1.5 rounded border border-border text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <Unlink size={12} />
                  Détacher l’instance (⌥⌘B)
                </button>
                {leaves.map((leaf) => (
                  <Field key={leaf.path} label="Tx">
                    <input
                      value={single.overrides[leaf.path]?.text ?? leaf.text}
                      onChange={(e) => onOverrideChange(single.id, leaf.path, { text: e.target.value })}
                      onKeyDown={(e) => e.stopPropagation()}
                      title={leaf.name}
                      className="h-6 w-full min-w-0 rounded border border-border bg-background px-1.5 text-[11px] text-foreground outline-none focus:border-primary"
                    />
                  </Field>
                ))}
              </>
            );
          })()}
        </Section>
      )}

      {single?.type === 'path' && (
        <Section title="Tracé">
          <div className="break-all font-mono text-[10px] leading-relaxed text-muted-foreground">
            {single.d.length > 120 ? `${single.d.slice(0, 120)}…` : single.d}
          </div>
          {single.nodes ? (
            <div className="text-[10px] text-muted-foreground">
              {single.nodes.length} point{single.nodes.length > 1 ? 's' : ''} — double-cliquez le
              tracé pour éditer les ancres et poignées.
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground">
              Éditez le tracé complet en Dev Mode.
            </div>
          )}
        </Section>
      )}

      <ExportSection
        copied={copied}
        onCopySvg={onCopySvg}
        onExportSvg={onExportSvg}
        onExportPng={onExportPng}
      />
    </div>
  );
}
