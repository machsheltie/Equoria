/**
 * "Dark Bay", "Light Red Roan": a horse's visible coat color with its shade
 * written as one color name, shade first (owner ruling Q-DESK-814, 2026-12-16;
 * this replaces the earlier "Bay — Dark" order of q214). The shade is the
 * stored phenotype word, title-cased. The plain "standard" shade is not
 * shown: "Standard Smoky Black" reads just "Smoky Black" (q239, still holds).
 * Bay-family color names already carry their shade ("Dark Seal Brown"), so the
 * shade is never written twice and a leading "Standard" is dropped. A
 * multi-word shade that the color name contains or overlaps ("light blanket" +
 * "Blanket") is merged, never doubled.
 * Unknown color reads "not recorded", never "Unknown".
 *
 * On the horse page a white pattern that shows comes last, "Dark Chestnut Sabino"
 * (owner ruling Q-DESK-1088 A). It is the server's word; lists leave it out.
 */
export function colorWithShade(
  colorName: string | null | undefined,
  shade: unknown,
  whitePattern?: string | null
): string {
  const color = shadedColor(colorName, shade);
  const pattern = whitePattern?.trim();
  return color && pattern ? `${color} ${pattern}` : color || 'not recorded';
}

/** Shade and color as one name; empty when the color is unknown. */
function shadedColor(colorName: string | null | undefined, shade: unknown): string {
  const color = (colorName ?? '').trim().replace(/^standard\s+/i, '');
  if (!color) return '';
  const shadeText = typeof shade === 'string' ? shade.trim() : '';
  if (!shadeText || shadeText.toLowerCase() === 'standard') return color;
  const colorWords = color.split(/\s+/);
  const shadeWords = shadeText.split(/\s+/);
  const lower = (words: string[]) => words.map((word) => word.toLowerCase());
  const colorLower = lower(colorWords);
  const shadeLower = lower(shadeWords);
  // The whole shade phrase is already a word run inside the color name.
  for (let start = 0; start + shadeLower.length <= colorLower.length; start += 1) {
    if (shadeLower.every((word, i) => colorLower[start + i] === word)) return color;
  }
  // The shade's last words are the color name's first words: merge them once.
  let overlap = 0;
  for (let n = Math.min(shadeLower.length, colorLower.length); n > 0; n -= 1) {
    if (shadeLower.slice(-n).every((word, i) => word === colorLower[i])) {
      overlap = n;
      break;
    }
  }
  const lead = shadeWords
    .slice(0, shadeWords.length - overlap)
    .join(' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return lead ? `${lead} ${color}` : color;
}
