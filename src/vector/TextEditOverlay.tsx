/**
 * Vector Studio — inline text editing overlay. An HTML textarea positioned
 * over the canvas text shape, scaled with the zoom; the SVG text is hidden
 * while editing. Enter inserts a new line (Figma-style), Escape/blur commits.
 */

import React, { useEffect, useRef } from 'react';
import { measureTextBBox } from './geometry';
import type { Point } from './interactions';
import type { TextShape } from './types';

interface TextEditOverlayProps {
  shape: TextShape;
  zoom: number;
  pan: Point;
  onChange: (text: string) => void;
  onClose: () => void;
}

export function TextEditOverlay({ shape, zoom, pan, onChange, onClose }: TextEditOverlayProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, []);

  // <text> is baseline-anchored; align the textarea with the glyph box.
  const box = measureTextBBox(shape.text || 'M', shape.fontSize, shape.fontFamily, shape.fontWeight, {
    textAlign: shape.textAlign,
    lineHeight: shape.lineHeight,
    letterSpacing: shape.letterSpacing,
  });
  const lineHeight = shape.lineHeight ?? 1.2;
  const lineCount = shape.text.split('\n').length;
  // The measured box is anchor-relative, so box.x already accounts for
  // center/right alignment (negative offsets).
  const left = pan.x + (shape.x + Math.min(0, box.x)) * zoom;
  const top = pan.y + (shape.y + box.y) * zoom;

  return (
    <textarea
      ref={inputRef}
      value={shape.text}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      spellCheck={false}
      rows={lineCount}
      className="absolute z-10 resize-none overflow-hidden border border-dashed border-primary bg-transparent p-0 outline-none"
      style={{
        left,
        top,
        minWidth: 24,
        width: `${Math.max(24, (box.width + shape.fontSize) * zoom)}px`,
        height: `${Math.max(1, lineCount) * lineHeight * shape.fontSize * zoom + 4}px`,
        fontSize: shape.fontSize * zoom,
        fontFamily: shape.fontFamily,
        fontWeight: shape.fontWeight,
        letterSpacing: shape.letterSpacing ? `${shape.letterSpacing * zoom}px` : undefined,
        textAlign: shape.textAlign ?? 'left',
        lineHeight,
        color: shape.fill === 'none' ? 'var(--foreground)' : shape.fill,
      }}
    />
  );
}
