const visibleCharacters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * The start of a player's text for a list (Equoria-55eo6): at most `maxLength` UTF-16 units, cut
 * between visible characters, so a horse, a family or a flag is in whole or not at all. The length
 * is in units and not in characters, so that a list of emoji stays as small as one of letters.
 */
export function startOfText(text, maxLength) {
  if (text.length <= maxLength) {
    return text;
  }
  let end = 0;
  for (const { index, segment } of visibleCharacters.segment(text)) {
    if (index + segment.length > maxLength) {
      break;
    }
    end = index + segment.length;
  }
  // One visible character longer than the whole start (a letter under a pile of accent marks):
  // its first letter, not nothing.
  return end > 0 ? text.slice(0, end) : String.fromCodePoint(text.codePointAt(0));
}
