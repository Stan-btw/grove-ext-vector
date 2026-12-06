/** Vector Studio — bottom status bar: canvas info, shortcuts hint, zoom controls. */

import React from 'react';
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react';
import type { VectorDocument } from './types';

interface StatusBarProps {
  doc: VectorDocument;
  selectedCount: number;
  zoom: number;
  onZoomBy: (factor: number) => void;
  onFitView: () => void;
}

export function StatusBar({ doc, selectedCount, zoom, onZoomBy, onFitView }: StatusBarProps) {
  return (
    <div className="flex h-7 flex-shrink-0 items-center gap-3 border-t border-border bg-card/60 px-3 text-[10px] text-muted-foreground">
      <span className="tabular-nums">
        {doc.width} × {doc.height}
      </span>
      {selectedCount > 0 && (
        <span>
          {selectedCount} sélectionné{selectedCount > 1 ? 's' : ''}
        </span>
      )}
      <div className="flex-1" />
      <span className="hidden sm:inline">
        V F R O L P T H · ⌘G grouper · ⇧A auto layout · ⌥ survol distances · ⇧1 ajuster
      </span>
      <div className="flex items-center gap-0.5">
        <button
          onClick={() => onZoomBy(0.8)}
          title="Zoom arrière (⌘-)"
          className="rounded p-1 hover:bg-accent hover:text-foreground"
        >
          <ZoomOut size={12} />
        </button>
        <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => onZoomBy(1.25)}
          title="Zoom avant (⌘+)"
          className="rounded p-1 hover:bg-accent hover:text-foreground"
        >
          <ZoomIn size={12} />
        </button>
        <button
          onClick={onFitView}
          title="Ajuster à la fenêtre (⌘0)"
          className="rounded p-1 hover:bg-accent hover:text-foreground"
        >
          <Maximize size={12} />
        </button>
      </div>
    </div>
  );
}
