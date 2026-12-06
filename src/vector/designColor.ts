/**
 * Vector Studio — color parsing & contrast helpers used by the design audit.
 *
 * Kept dependency-free and pure so lint/analysis can run in the renderer and
 * in Node tests without a DOM. Supports hex, rgb()/rgba() and the handful of
 * CSS named colors Grove designs actually use.
 */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  transparent: 'transparent',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  orange: '#ffa500',
  purple: '#800080',
  gray: '#808080',
  grey: '#808080',
  silver: '#c0c0c0',
  navy: '#000080',
  teal: '#008080',
};

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseChannel(raw: string): number {
  const value = raw.trim();
  if (value.endsWith('%')) return (parseFloat(value) / 100) * 255;
  return parseFloat(value);
}

function parseAlpha(raw: string | undefined): number {
  if (raw === undefined || raw === '') return 1;
  const value = raw.trim();
  const parsed = value.endsWith('%') ? parseFloat(value) / 100 : parseFloat(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(1, parsed)) : 1;
}

/** Parse a CSS paint into RGBA. Returns null for `none`, transparent or garbage. */
export function parseColor(input: string | null | undefined): Rgba | null {
  if (!input) return null;
  let value = input.trim().toLowerCase();
  if (!value || value === 'none' || value === 'transparent') return null;
  if (NAMED_COLORS[value]) value = NAMED_COLORS[value];

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const channels = hex.split('').map((c) => parseInt(c + c, 16));
      if (channels.some((c) => Number.isNaN(c))) return null;
      return {
        r: channels[0],
        g: channels[1],
        b: channels[2],
        a: channels.length === 4 ? channels[3] / 255 : 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      const channels: number[] = [];
      for (let i = 0; i < hex.length; i += 2) {
        const channel = parseInt(hex.slice(i, i + 2), 16);
        if (Number.isNaN(channel)) return null;
        channels.push(channel);
      }
      return {
        r: channels[0],
        g: channels[1],
        b: channels[2],
        a: channels.length === 4 ? channels[3] / 255 : 1,
      };
    }
    return null;
  }

  const match = /^rgba?\(([^)]+)\)$/.exec(value);
  if (!match) return null;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const r = parseChannel(parts[0]);
  const g = parseChannel(parts[1]);
  const b = parseChannel(parts[2]);
  if (![r, g, b].every(Number.isFinite)) return null;
  return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a: parseAlpha(parts[3]) };
}

/** Stable canonical representation used to group colors in analysis results. */
export function formatColor(color: Rgba): string {
  const r = clampByte(color.r);
  const g = clampByte(color.g);
  const b = clampByte(color.b);
  if (color.a >= 0.999) {
    return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  }
  const alpha = Math.round(color.a * 1000) / 1000;
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Canonical form of a CSS paint, or null when it is not a solid color. */
export function canonicalColor(input: string | null | undefined): string | null {
  const parsed = parseColor(input);
  return parsed ? formatColor(parsed) : null;
}

export function isOpaquePaint(input: string | null | undefined): boolean {
  const parsed = parseColor(input);
  return !!parsed && parsed.a >= 0.95;
}

/** Alpha-composite `fg` over `bg`. */
export function compositeColor(fg: Rgba, bg: Rgba): Rgba {
  if (fg.a >= 1) return fg;
  const a = fg.a + bg.a * (1 - fg.a);
  if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
    g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
    b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
    a,
  };
}

/** WCAG relative luminance (alpha ignored). */
export function relativeLuminance(color: Rgba): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

/** WCAG contrast ratio between two opaque colors. */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Contrast of `text` over `backdrop`. Semi-transparent text is composited over
 * the backdrop first, which is what the eye actually perceives.
 */
export function contrastRatioForPaint(text: string, backdrop: string): number | null {
  const fg = parseColor(text);
  const bg = parseColor(backdrop);
  if (!fg || !bg || bg.a <= 0) return null;
  const composited = compositeColor(fg, bg);
  return contrastRatio(composited, bg);
}

/** HSL-ish saturation in 0..1, used to name generated color tokens. */
export function colorSaturation(color: Rgba): number {
  const max = Math.max(color.r, color.g, color.b) / 255;
  const min = Math.min(color.r, color.g, color.b) / 255;
  const lightness = (max + min) / 2;
  if (max === min) return 0;
  const delta = max - min;
  return lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
}

/** True for near-black / near-white / gray paints (Graphite & Zinc palette). */
export function isNeutralColor(color: Rgba): boolean {
  return colorSaturation(color) < 0.12;
}

/** Euclidean RGB distance in 0–441, matching OpenPencil's `colorDistance`. */
export function colorDistance(a: Rgba, b: Rgba): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/** First color composited over the second, with an explicit alpha override. */
export function mixColor(top: Rgba, bottom: Rgba, alpha = top.a): Rgba {
  const a = Math.max(0, Math.min(1, alpha));
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

