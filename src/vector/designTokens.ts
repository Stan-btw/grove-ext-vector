/**
 * Vector Studio — Design Tokens & Variables System.
 * Inspired by OpenPencil (@open-pencil/scene-graph variables) and Figma Tokens.
 *
 * Provides typed design token collections (Colors, Spacings, Radii, Typography)
 * adhering to Grove's Graphite & Zinc monochrome design system.
 */

export interface ColorToken {
  id: string;
  name: string;
  value: string;
  category: 'background' | 'foreground' | 'border' | 'accent' | 'primary';
}

export interface SpacingToken {
  id: string;
  name: string;
  value: number; // in px
}

export interface RadiusToken {
  id: string;
  name: string;
  value: number; // in px
}

export interface FontSizeToken {
  id: string;
  name: string;
  value: number; // in px
}

export interface DesignTokens {
  colors: ColorToken[];
  spacings: SpacingToken[];
  radii: RadiusToken[];
  /** Optional typography scale; present when the document defines text tokens. */
  fontSizes?: FontSizeToken[];
}

/** Default Graphite & Zinc token collection for Grove. */
export const DEFAULT_DESIGN_TOKENS: DesignTokens = {
  colors: [
    { id: 'zinc-50', name: 'Zinc 50', value: '#fafafa', category: 'foreground' },
    { id: 'zinc-100', name: 'Zinc 100', value: '#f4f4f5', category: 'foreground' },
    { id: 'zinc-200', name: 'Zinc 200', value: '#e4e4e7', category: 'foreground' },
    { id: 'zinc-300', name: 'Zinc 300', value: '#d4d4d8', category: 'foreground' },
    { id: 'zinc-400', name: 'Zinc 400', value: '#a1a1aa', category: 'foreground' },
    { id: 'zinc-500', name: 'Zinc 500', value: '#71717a', category: 'accent' },
    { id: 'zinc-600', name: 'Zinc 600', value: '#52525b', category: 'accent' },
    { id: 'zinc-700', name: 'Zinc 700', value: '#3f3f46', category: 'border' },
    { id: 'zinc-800', name: 'Zinc 800', value: '#27272a', category: 'background' },
    { id: 'zinc-900', name: 'Zinc 900', value: '#18181b', category: 'background' },
    { id: 'zinc-950', name: 'Zinc 950', value: '#09090b', category: 'background' },
    { id: 'primary', name: 'Primary Purple/Indigo', value: '#6366f1', category: 'primary' },
  ],
  spacings: [
    { id: 'space-1', name: '4px', value: 4 },
    { id: 'space-2', name: '8px', value: 8 },
    { id: 'space-3', name: '12px', value: 12 },
    { id: 'space-4', name: '16px', value: 16 },
    { id: 'space-5', name: '20px', value: 20 },
    { id: 'space-6', name: '24px', value: 24 },
    { id: 'space-8', name: '32px', value: 32 },
    { id: 'space-12', name: '48px', value: 48 },
    { id: 'space-16', name: '64px', value: 64 },
  ],
  radii: [
    { id: 'radius-none', name: 'None (0px)', value: 0 },
    { id: 'radius-sm', name: 'Small (4px)', value: 4 },
    { id: 'radius-md', name: 'Medium (6px)', value: 6 },
    { id: 'radius-lg', name: 'Large (8px)', value: 8 },
    { id: 'radius-xl', name: 'Extra Large (12px)', value: 12 },
    { id: 'radius-2xl', name: '2XL (16px)', value: 16 },
    { id: 'radius-full', name: 'Full (9999px)', value: 9999 },
  ],
  fontSizes: [
    { id: 'text-11', name: 'Caption (11px)', value: 11 },
    { id: 'text-12', name: 'Small (12px)', value: 12 },
    { id: 'text-13', name: 'Label (13px)', value: 13 },
    { id: 'text-14', name: 'Body (14px)', value: 14 },
    { id: 'text-16', name: 'Body large (16px)', value: 16 },
    { id: 'text-18', name: 'Subtitle (18px)', value: 18 },
    { id: 'text-20', name: 'Title small (20px)', value: 20 },
    { id: 'text-24', name: 'Title (24px)', value: 24 },
    { id: 'text-32', name: 'Display (32px)', value: 32 },
    { id: 'text-40', name: 'Display large (40px)', value: 40 },
  ],
};

/**
 * Resolve a token binding syntax (e.g. "$zinc-900" or "$space-4") to its concrete value.
 */
export function resolveTokenValue(
  reference: string,
  tokens: DesignTokens = DEFAULT_DESIGN_TOKENS
): string | number | null {
  if (!reference || !reference.startsWith('$')) return reference;
  const tokenId = reference.slice(1);

  // Check colors
  const color = tokens.colors.find((c) => c.id === tokenId);
  if (color) return color.value;

  // Check spacings
  const spacing = tokens.spacings.find((s) => s.id === tokenId);
  if (spacing !== undefined) return spacing.value;

  // Check radii
  const radius = tokens.radii.find((r) => r.id === tokenId);
  if (radius !== undefined) return radius.value;

  // Check font sizes
  const fontSize = tokens.fontSizes?.find((f) => f.id === tokenId);
  if (fontSize !== undefined) return fontSize.value;

  return null;
}

/**
 * Reverse lookup: find if a concrete value matches a known token.
 */
export function findMatchingToken(
  value: string | number,
  type: 'color' | 'spacing' | 'radius',
  tokens: DesignTokens = DEFAULT_DESIGN_TOKENS
): string | null {
  if (type === 'color' && typeof value === 'string') {
    const valNorm = value.toLowerCase();
    const match = tokens.colors.find((c) => c.value.toLowerCase() === valNorm);
    return match ? `$${match.id}` : null;
  }

  if (type === 'spacing' && typeof value === 'number') {
    const match = tokens.spacings.find((s) => s.value === value);
    return match ? `$${match.id}` : null;
  }

  if (type === 'radius' && typeof value === 'number') {
    const match = tokens.radii.find((r) => r.value === value);
    return match ? `$${match.id}` : null;
  }

  return null;
}
