/// <reference lib="es2022.intl" />

/**
 * How much of `text` fits in `maxCharacters` visible characters and `maxLines` lines, as a length
 * (Equoria-55eo6). A family, a flag or an accented letter is in whole or not at all.
 */
export function lengthThatFits(text: string, maxCharacters: number, maxLines: number): number {
  let end = 0;
  let characters = 0;
  let lines = 1;
  const visible = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text);
  for (const { index, segment } of visible) {
    characters += 1;
    if (segment.includes('\n')) lines += 1;
    if (characters > maxCharacters || lines > maxLines) break;
    end = index + segment.length;
  }
  return end;
}

/** The same, ending between two words when there is a gap near the end. */
export function lengthOfStart(text: string, maxCharacters: number, maxLines: number): number {
  const fits = lengthThatFits(text, maxCharacters, maxLines);
  if (fits === text.length || /\s/.test(text[fits])) return fits;
  const lastWord = /\s+\S{0,40}$/.exec(text.slice(0, fits));
  return lastWord ? lastWord.index : fits;
}
