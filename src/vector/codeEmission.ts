/**
 * Vector Studio — Code Emission (React + Tailwind CSS).
 * Inspired by OpenPencil (@open-pencil/dom-css & @open-pencil/emit).
 *
 * Converts Scene Graph shapes and AutoLayout containers into semantic,
 * modern React components styled with Tailwind CSS utility classes.
 */

import {
  type VectorShape,
  type FrameShape,
  type RectShape,
  type EllipseShape,
  type TextShape,
  type GroupShape,
} from './types';

/** Convert px value to Tailwind spacing class when standard, or arbitrary value. */
export function pxToSpacing(px: number, prefix: string): string {
  if (px === 0) return `${prefix}-0`;
  const tailwindSpacingMap: Record<number, string> = {
    4: '1',
    8: '2',
    12: '3',
    16: '4',
    20: '5',
    24: '6',
    32: '8',
    40: '10',
    48: '12',
    64: '16',
  };
  const standard = tailwindSpacingMap[px];
  return standard ? `${prefix}-${standard}` : `${prefix}-[${px}px]`;
}

/** Convert hex or rgb color to Tailwind color token if recognized, or arbitrary color class. */
export function colorToTailwind(color: string, prefix: 'bg' | 'text' | 'border'): string {
  if (!color || color === 'none' || color === 'transparent') {
    return prefix === 'bg' ? 'bg-transparent' : 'border-transparent';
  }

  const normalized = color.toLowerCase().trim();
  const palette: Record<string, string> = {
    '#ffffff': 'white',
    '#000000': 'black',
    '#18181b': 'zinc-900',
    '#27272a': 'zinc-800',
    '#3f3f46': 'zinc-700',
    '#52525b': 'zinc-600',
    '#71717a': 'zinc-500',
    '#a1a1aa': 'zinc-400',
    '#d4d4d8': 'zinc-300',
    '#e4e4e7': 'zinc-200',
    '#f4f4f5': 'zinc-100',
    '#fafafa': 'zinc-50',
    '#6366f1': 'indigo-500',
    '#0ea5e9': 'sky-500',
    '#10b981': 'emerald-500',
    '#ef4444': 'red-500',
  };

  if (palette[normalized]) {
    return `${prefix}-${palette[normalized]}`;
  }

  return `${prefix}-[${color}]`;
}

/** Convert corner radius to Tailwind rounded class. */
export function rxToRounded(rx: number): string {
  if (rx <= 0) return '';
  if (rx <= 2) return 'rounded-sm';
  if (rx <= 4) return 'rounded';
  if (rx <= 6) return 'rounded-md';
  if (rx <= 8) return 'rounded-lg';
  if (rx <= 12) return 'rounded-xl';
  if (rx <= 16) return 'rounded-2xl';
  if (rx >= 999) return 'rounded-full';
  return `rounded-[${rx}px]`;
}

/** Generate Tailwind classes for a shape. */
export function shapeToTailwindClasses(shape: VectorShape): string[] {
  const classes: string[] = [];

  // Fills
  if (shape.fill && shape.fill !== 'none') {
    classes.push(colorToTailwind(shape.fill, 'bg'));
  }

  // Stroke / Border
  if (shape.stroke && shape.stroke !== 'none' && shape.strokeWidth > 0) {
    if (shape.strokeWidth === 1) classes.push('border');
    else if (shape.strokeWidth === 2) classes.push('border-2');
    else classes.push(`border-[${shape.strokeWidth}px]`);
    classes.push(colorToTailwind(shape.stroke, 'border'));
  }

  // Opacity
  if (shape.opacity !== undefined && shape.opacity < 1) {
    const pct = Math.round(shape.opacity * 100);
    classes.push(`opacity-${pct}`);
  }

  // Shadow
  if (shape.shadow) {
    classes.push('shadow-md');
  }

  // Type specific
  if (shape.type === 'rect') {
    const r = shape as RectShape;
    const rounded = rxToRounded(r.rx);
    if (rounded) classes.push(rounded);
  } else if (shape.type === 'ellipse') {
    classes.push('rounded-full');
  } else if (shape.type === 'frame') {
    const f = shape as FrameShape;
    const rounded = rxToRounded(f.rx);
    if (rounded) classes.push(rounded);
    if (f.clip) classes.push('overflow-hidden');

    // AutoLayout flexbox mapping
    if (f.autoLayout) {
      classes.push('flex');
      classes.push(f.autoLayout.direction === 'row' ? 'flex-row' : 'flex-col');
      if (f.autoLayout.gap > 0) {
        classes.push(pxToSpacing(f.autoLayout.gap, 'gap'));
      }
      if (f.autoLayout.padding > 0) {
        classes.push(pxToSpacing(f.autoLayout.padding, 'p'));
      }
      if (f.autoLayout.align === 'center') classes.push('items-center');
      else if (f.autoLayout.align === 'end') classes.push('items-end');
      else classes.push('items-start');
    } else {
      classes.push('relative');
    }
  }

  return classes;
}

/**
 * Emit JSX element string for a single shape (recursively for frames/groups).
 */
export function shapeToJsx(shape: VectorShape, indent = 2): string {
  const pad = ' '.repeat(indent);
  const classes = shapeToTailwindClasses(shape);
  const classAttr = classes.length > 0 ? ` className="${classes.join(' ')}"` : '';

  switch (shape.type) {
    case 'text': {
      const t = shape as TextShape;
      const textClasses: string[] = [];
      if (t.fontSize) textClasses.push(`text-[${t.fontSize}px]`);
      if (t.fontWeight >= 700) textClasses.push('font-bold');
      else if (t.fontWeight >= 600) textClasses.push('font-semibold');
      else if (t.fontWeight >= 500) textClasses.push('font-medium');
      if (t.fill && t.fill !== 'none') textClasses.push(colorToTailwind(t.fill, 'text'));
      if (t.textAlign === 'center') textClasses.push('text-center');
      else if (t.textAlign === 'right') textClasses.push('text-right');

      const tag = t.fontSize >= 28 ? 'h1' : t.fontSize >= 20 ? 'h2' : t.fontSize >= 16 ? 'p' : 'span';
      const c = textClasses.length > 0 ? ` className="${textClasses.join(' ')}"` : '';
      return `${pad}<${tag}${c}>${t.text}</${tag}>`;
    }

    case 'rect': {
      const r = shape as RectShape;
      return `${pad}<div style={{ width: ${r.width}, height: ${r.height} }}${classAttr} />`;
    }

    case 'ellipse': {
      const e = shape as EllipseShape;
      return `${pad}<div style={{ width: ${e.width}, height: ${e.height} }}${classAttr} />`;
    }

    case 'frame': {
      const f = shape as FrameShape;
      const children = f.children || [];
      const hasAutoLayout = !!f.autoLayout;
      const sizeStyle = hasAutoLayout
        ? `style={{ minWidth: ${f.width}, minHeight: ${f.height} }}`
        : `style={{ width: ${f.width}, height: ${f.height} }}`;

      if (children.length === 0) {
        return `${pad}<div ${sizeStyle}${classAttr} />`;
      }

      const childrenJsx = children
        .map((child) => shapeToJsx(child, indent + 2))
        .join('\n');

      return `${pad}<div ${sizeStyle}${classAttr}>\n${childrenJsx}\n${pad}</div>`;
    }

    case 'group': {
      const g = shape as GroupShape;
      const children = g.children || [];
      if (children.length === 0) return `${pad}<div${classAttr} />`;
      const childrenJsx = children
        .map((child) => shapeToJsx(child, indent + 2))
        .join('\n');
      return `${pad}<div${classAttr}>\n${childrenJsx}\n${pad}</div>`;
    }

    default:
      return `${pad}<div${classAttr} />`;
  }
}

/**
 * Emit a complete React Component code string with imports.
 */
export function emitReactComponent(
  shapes: VectorShape[],
  componentName = 'VectorComponent'
): string {
  const safeName = componentName.replace(/[^a-zA-Z0-9]/g, '') || 'VectorComponent';

  if (shapes.length === 0) {
    return `import React from 'react';

export function ${safeName}() {
  return <div className="p-4 text-zinc-400">Composant vide</div>;
}
`;
  }

  const bodyJsx =
    shapes.length === 1
      ? shapeToJsx(shapes[0], 4)
      : `    <div className="flex flex-col gap-4">\n${shapes
          .map((s) => shapeToJsx(s, 6))
          .join('\n')}\n    </div>`;

  return `import React from 'react';

export function ${safeName}() {
  return (
${bodyJsx}
  );
}
`;
}
