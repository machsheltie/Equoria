/**
 * "Dark Bay", "Light Red Roan": a horse's visible coat color with its shade
 * written as one color name, shade first (owner ruling Q-DESK-814, 2026-12-16;
 * this replaces the earlier "Bay — Dark" order of q214). The shade is the
 * stored phenotype word, title-cased. The plain "standard" shade is not
 * shown: "Standard Smoky Black" reads just "Smoky Black" (q239, still holds).
 * Bay-family color names already carry their shade ("Dark Seal Brown"), so the
 * shade is never written twice and a leading "Standard" is dropped.
 * Unknown color reads "not recorded", never "Unknown".
 */
export function colorWithShade(colorName: string | null | undefined, shade: unknown): string {
  const color = (colorName ?? '').trim().replace(/^standard\s+/i, '');
  if (!color) return 'not recorded';
  const shadeText = typeof shade === 'string' ? shade.trim() : '';
  if (!shadeText || shadeText.toLowerCase() === 'standard') return color;
  const alreadyNamed = color.toLowerCase().split(/\s+/).includes(shadeText.toLowerCase());
  if (alreadyNamed) return color;
  return `${shadeText.replace(/\b\w/g, (letter) => letter.toUpperCase())} ${color}`;
}
