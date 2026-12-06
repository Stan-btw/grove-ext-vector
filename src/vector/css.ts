import {
  extractLayout,
  extractBox,
  extractAppearance,
  extractFill,
  extractStroke,
  extractEffects,
  extractText,
  extractFrame,
} from './devExtractors';
import type { VectorShape } from './types';

function slugify(name: string): string {
  return (name || 'shape')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function shapeToCss(shape: VectorShape): string {
  const sections = [
    extractLayout(shape),
    extractBox(shape),
    extractAppearance(shape),
    extractFill(shape),
    extractStroke(shape),
    extractEffects(shape),
    extractText(shape),
    extractFrame(shape),
  ].filter((s): s is NonNullable<typeof s> => s !== null);

  const lines: string[] = [];
  lines.push(`/* ${shape.name || shape.type} */`);
  if (shape.type === 'path') {
    lines.push(`/* path non exportable: d="${shape.d}" */`);
  }

  for (const sec of sections) {
    for (const row of sec.rows) {
      lines.push(`${row.name}: ${row.value};`);
    }
  }

  return lines.join('\n');
}

export function shapesToCss(shapes: VectorShape[]): string {
  return shapes
    .map((shape) => {
      const sections = [
        extractLayout(shape),
        extractBox(shape),
        extractAppearance(shape),
        extractFill(shape),
        extractStroke(shape),
        extractEffects(shape),
        extractText(shape),
        extractFrame(shape),
      ].filter((s): s is NonNullable<typeof s> => s !== null);

      const lines: string[] = [];
      if (shape.type === 'path') {
        lines.push(`  /* path non exportable: d="${shape.d}" */`);
      }

      for (const sec of sections) {
        for (const row of sec.rows) {
          lines.push(`  ${row.name}: ${row.value};`);
        }
      }

      const selector = `.${slugify(shape.name) || `shape-${shape.id.slice(0, 5)}`}`;
      return `${selector} {\n${lines.join('\n')}\n}`;
    })
    .join('\n\n');
}
