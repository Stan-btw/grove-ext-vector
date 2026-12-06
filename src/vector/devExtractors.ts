import { shapeBBox } from './geometry';
import { dashArray, shapeChildren, type VectorShape } from './types';
import { formatNumber } from './geometry';

export interface DevRow {
  name: string;
  value: string;
  isDefault?: boolean;
}

export interface DevSection {
  title: string;
  rows: DevRow[];
}

export function extractLayout(shape: VectorShape): DevSection | null {
  const bbox = shapeBBox(shape);
  const rows: DevRow[] = [
    { name: 'position', value: 'absolute', isDefault: true },
    { name: 'left', value: `${formatNumber(bbox.x)}px` },
    { name: 'top', value: `${formatNumber(bbox.y)}px` },
    { name: 'width', value: `${formatNumber(bbox.width)}px` },
    { name: 'height', value: `${formatNumber(bbox.height)}px` },
  ];
  if (shape.rotation && shape.rotation !== 0) {
    rows.push({
      name: 'transform',
      value: `rotate(${formatNumber(shape.rotation)}deg)`,
      isDefault: false,
    });
  }
  return { title: 'Mise en page', rows };
}

export function extractBox(shape: VectorShape): DevSection | null {
  const rows: DevRow[] = [];
  if ('rx' in shape && typeof shape.rx === 'number' && shape.rx > 0) {
    rows.push({
      name: 'border-radius',
      value: `${formatNumber(shape.rx)}px`,
      isDefault: false,
    });
  }
  if (shape.type === 'frame') {
    rows.push({ name: 'box-sizing', value: 'border-box', isDefault: true });
    if (shape.clip) {
      rows.push({
        name: 'overflow',
        value: 'hidden',
        isDefault: false,
      });
    }
  }
  return rows.length > 0 ? { title: 'Boîte', rows } : null;
}

export function extractAppearance(shape: VectorShape): DevSection | null {
  const rows: DevRow[] = [];
  if (shape.opacity !== undefined && shape.opacity !== 1) {
    rows.push({
      name: 'opacity',
      value: `${formatNumber(shape.opacity)}`,
      isDefault: false,
    });
  }
  if (!shape.visible) {
    rows.push({
      name: 'visibility',
      value: 'hidden',
      isDefault: false,
    });
  }
  if (shape.locked) {
    rows.push({
      name: 'pointer-events',
      value: 'none',
      isDefault: false,
    });
  }
  return rows.length > 0 ? { title: 'Apparence', rows } : null;
}

export function extractFill(shape: VectorShape): DevSection | null {
  if (shape.type === 'text') return null;
  const rows: DevRow[] = [];

  if (shape.gradient) {
    const { type, angle, stops } = shape.gradient;
    const stopStr = stops
      .map((s) => `${s.color} ${formatNumber(s.offset * 100)}%`)
      .join(', ');
    const value =
      type === 'linear'
        ? `linear-gradient(${angle}deg, ${stopStr})`
        : `radial-gradient(circle, ${stopStr})`;
    rows.push({ name: 'background', value, isDefault: false });
  } else if (shape.fill && shape.fill !== 'none') {
    rows.push({
      name: 'background',
      value: shape.fill,
      isDefault: shape.fill === '#6366f1',
    });
  }
  return rows.length > 0 ? { title: 'Remplissage', rows } : null;
}

export function extractStroke(shape: VectorShape): DevSection | null {
  if (!shape.stroke || shape.stroke === 'none') return null;
  const rows: DevRow[] = [];
  const dashStyle =
    shape.dash === 'dashed' ? 'dashed' : shape.dash === 'dotted' ? 'dotted' : 'solid';

  if (shape.type === 'rect' || shape.type === 'frame') {
    rows.push({
      name: 'border',
      value: `${formatNumber(shape.strokeWidth)}px ${dashStyle} ${shape.stroke}`,
      isDefault: false,
    });
  } else {
    rows.push({ name: 'stroke', value: shape.stroke, isDefault: false });
    rows.push({
      name: 'stroke-width',
      value: `${formatNumber(shape.strokeWidth)}px`,
      isDefault: false,
    });
    if (shape.dash) {
      const array = dashArray(shape.dash, shape.strokeWidth);
      if (array) {
        rows.push({ name: 'stroke-dasharray', value: array, isDefault: false });
      }
    }
    if (shape.type === 'line' && shape.arrow) {
      rows.push({
        name: 'marker-end',
        value: 'url(#arrow)',
        isDefault: false,
      });
    }
  }
  return rows.length > 0 ? { title: 'Contour', rows } : null;
}

export function extractEffects(shape: VectorShape): DevSection | null {
  const rows: DevRow[] = [];
  if (shape.shadow) {
    const { x, y, blur, color } = shape.shadow;
    const val = `${formatNumber(x)}px ${formatNumber(y)}px ${formatNumber(blur)}px ${color}`;
    if (shape.type === 'rect' || shape.type === 'frame') {
      rows.push({ name: 'box-shadow', value: val, isDefault: false });
    } else {
      rows.push({ name: 'filter', value: `drop-shadow(${val})`, isDefault: false });
    }
  }
  if (shape.blur && shape.blur > 0) {
    rows.push({
      name: 'filter',
      value: `blur(${formatNumber(shape.blur)}px)`,
      isDefault: false,
    });
  }
  return rows.length > 0 ? { title: 'Effets', rows } : null;
}

export function extractText(shape: VectorShape): DevSection | null {
  if (shape.type !== 'text') return null;
  const rows: DevRow[] = [
    { name: 'font-family', value: shape.fontFamily || 'sans-serif' },
    { name: 'font-size', value: `${formatNumber(shape.fontSize)}px` },
    { name: 'font-weight', value: String(shape.fontWeight || 400) },
  ];
  if (shape.lineHeight && shape.lineHeight !== 1.2) {
    rows.push({
      name: 'line-height',
      value: String(formatNumber(shape.lineHeight)),
      isDefault: false,
    });
  }
  if (shape.letterSpacing && shape.letterSpacing !== 0) {
    rows.push({
      name: 'letter-spacing',
      value: `${formatNumber(shape.letterSpacing)}px`,
      isDefault: false,
    });
  }
  if (shape.textAlign && shape.textAlign !== 'left') {
    rows.push({ name: 'text-align', value: shape.textAlign, isDefault: false });
  }
  if (shape.fill && shape.fill !== 'none') {
    rows.push({ name: 'color', value: shape.fill, isDefault: shape.fill === '#e2e8f0' });
  }
  if (shape.text && shape.text.includes('\n')) {
    rows.push({ name: 'white-space', value: 'pre-wrap', isDefault: false });
  }
  return { title: 'Texte', rows };
}

export function extractFrame(shape: VectorShape): DevSection | null {
  if (shape.type !== 'frame' || !shape.autoLayout) return null;
  const layout = shape.autoLayout;
  const rows: DevRow[] = [
    { name: 'display', value: 'flex', isDefault: false },
    { name: 'flex-direction', value: layout.direction, isDefault: false },
    { name: 'gap', value: `${formatNumber(layout.gap)}px`, isDefault: false },
    { name: 'padding', value: `${formatNumber(layout.padding)}px`, isDefault: false },
    {
      name: 'align-items',
      value:
        layout.align === 'start'
          ? 'flex-start'
          : layout.align === 'end'
            ? 'flex-end'
            : 'center',
      isDefault: false,
    },
  ];
  return { title: 'Mise en page automatique', rows };
}

export function extractColors(shapes: VectorShape[]): DevSection {
  const colorMap = new Map<string, string>();

  const walk = (shape: VectorShape) => {
    let label = 'Couleur';
    if (shape.type === 'text') {
      label = 'Texte';
    } else if (shape.type === 'frame') {
      label = 'Fond de Frame';
    } else if (shape.type === 'rect') {
      label = 'Remplissage';
    } else {
      label = shape.type;
    }

    if (shape.gradient) {
      shape.gradient.stops.forEach((stop, i) => {
        const c = stop.color.toLowerCase();
        if (c && c !== 'none') {
          colorMap.set(c, `Stop ${i + 1} (${label})`);
        }
      });
    } else if (shape.fill && shape.fill !== 'none') {
      colorMap.set(shape.fill.toLowerCase(), label);
    }

    if (shape.stroke && shape.stroke !== 'none') {
      colorMap.set(shape.stroke.toLowerCase(), `Contour (${label})`);
    }

    const children = shapeChildren(shape);
    if (children) {
      children.forEach(walk);
    }
  };

  shapes.forEach(walk);

  const rows: DevRow[] = Array.from(colorMap.entries()).map(([color, label]) => ({
    name: color,
    value: label,
  }));

  return { title: 'Couleurs', rows };
}
