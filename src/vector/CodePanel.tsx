import React from 'react';
import { CircleAlert, RotateCcw } from 'lucide-react';
import { cn } from '@grove/ui';

interface CodePanelProps {
  value: string;
  dirty: boolean;
  errors: string[];
  scopeLabel: string;
  onChange: (value: string) => void;
  onApply: () => void;
  onReset: () => void;
}

/**
 * Dev Mode panel — the selection (or the whole document) as live-editable
 * SVG markup. Apply with the button or ⌘↵.
 */
export function CodePanel({
  value,
  dirty,
  errors,
  scopeLabel,
  onChange,
  onApply,
  onReset,
}: CodePanelProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-8 flex-shrink-0 items-center gap-2 border-b border-border px-3">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Code · {scopeLabel}
        </span>
        {dirty && (
          <span className="rounded bg-amber-500/15 px-1.5 py-px text-[9px] font-medium text-amber-400">
            modifié
          </span>
        )}
        <div className="flex-1" />
        {dirty && (
          <button
            onClick={onReset}
            title="Annuler les modifications du code"
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>

      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            onApply();
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart, selectionEnd } = el;
            onChange(`${value.slice(0, selectionStart)}  ${value.slice(selectionEnd)}`);
            requestAnimationFrame(() => {
              el.selectionStart = el.selectionEnd = selectionStart + 2;
            });
          }
        }}
        spellCheck={false}
        placeholder={'<rect x="40" y="40" width="200" height="120" rx="12" fill="#6366f1" />'}
        className={cn(
          'min-h-0 flex-1 resize-none bg-background/60 p-3 font-mono text-[11px] leading-relaxed',
          'text-foreground outline-none placeholder:text-muted-foreground/50'
        )}
      />

      {errors.length > 0 && (
        <div className="flex-shrink-0 border-t border-border bg-destructive/10 px-3 py-2">
          {errors.map((error, i) => (
            <div key={i} className="flex items-start gap-1.5 text-[10px] text-red-400">
              <CircleAlert size={11} className="mt-px flex-shrink-0" />
              <span>{error}</span>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-shrink-0 items-center gap-2 border-t border-border px-3 py-2">
        <button
          onClick={onApply}
          disabled={!dirty}
          className={cn(
            'h-6 rounded-md px-2.5 text-[11px] font-medium transition-colors',
            dirty
              ? 'bg-primary text-primary-foreground hover:bg-primary-hover'
              : 'cursor-default bg-muted text-muted-foreground'
          )}
        >
          Appliquer
        </button>
        <span className="text-[10px] text-muted-foreground">⌘↵</span>
        <div className="flex-1" />
        <span className="text-[9px] text-muted-foreground">
          rect · ellipse · circle · line · path · text
        </span>
      </div>
    </div>
  );
}
