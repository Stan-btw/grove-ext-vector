import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DESIGN_TOKENS,
  resolveTokenValue,
  findMatchingToken,
} from '../../src/renderer/src/views/vector/designTokens';

describe('Vector Studio Design Tokens (OpenPencil inspired)', () => {
  it('resolves color token references cleanly', () => {
    expect(resolveTokenValue('$zinc-900')).toBe('#18181b');
    expect(resolveTokenValue('$zinc-50')).toBe('#fafafa');
    expect(resolveTokenValue('$primary')).toBe('#6366f1');
  });

  it('resolves spacing and radius tokens', () => {
    expect(resolveTokenValue('$space-4')).toBe(16);
    expect(resolveTokenValue('$space-6')).toBe(24);
    expect(resolveTokenValue('$radius-lg')).toBe(8);
    expect(resolveTokenValue('$radius-full')).toBe(9999);
  });

  it('returns raw value when reference is not a token', () => {
    expect(resolveTokenValue('#ff0000')).toBe('#ff0000');
    expect(resolveTokenValue('custom-string')).toBe('custom-string');
  });

  it('performs reverse token lookup', () => {
    expect(findMatchingToken('#18181b', 'color')).toBe('$zinc-900');
    expect(findMatchingToken(16, 'spacing')).toBe('$space-4');
    expect(findMatchingToken(8, 'radius')).toBe('$radius-lg');
  });
});
