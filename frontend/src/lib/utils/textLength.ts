/// <reference lib="es2022.intl" />
/**
 * Counting a player's text the way the server counts it, and holding a box to that count
 * (Equoria-usyx5). A box's own maxLength counts an emoji as two and the server as one, so it cut
 * text the server would take.
 */

export type Count = (text: string) => number;

/**
 * Posts, messages, statements and bios, as the server's length check (express-validator isLength)
 * counts them: an emoji is one, and the mark that only asks for emoji style counts nothing.
 */
export function characterCount(text: string): number {
  const styleMarks = text.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)?.length ?? 0;
  const pairs = text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0;
  return text.length - styleMarks - pairs;
}

/** Barn names, as the server counts them: code points. */
export const codePointCount: Count = (text) => Array.from(text).length;

// What the server's cleaner (modules/auth/validators/stableName.mjs) takes out of a stable name.
const notInStableNames =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/**
 * Stable names: the server cleans the name, then counts code points. Doubled spaces count once,
 * and a name holding half an emoji counts as no name at all.
 */
export const stableNameCount: Count = (text) => {
  if (/\p{Surrogate}/u.test(text)) return 0;
  const cleaned = text
    .replace(notInStableNames, '')
    .replace(/[\t\n\r]/g, ' ')
    .normalize('NFC')
    .replace(/ {2,}/g, ' ')
    .trim();
  return codePointCount(cleaned);
};

const visibleCharacters = (text: string) =>
  new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text);

/** How much of the start of `before` is also the start of `next`, in whole visible characters. */
function sameStart(before: string, next: string): number {
  let same = 0;
  while (same < before.length && before[same] === next[same]) same += 1;
  if (same === before.length) return same;
  return visibleCharacters(before).containing(same)?.index ?? 0;
}

/**
 * What a limited box should hold after a change from `previous` to `next`, with the cursor at
 * `caret`. As a box's own maxLength does, it keeps only as much of what was typed or pasted as
 * fits, and never cuts the text already there. A family, a flag or an accented letter goes in
 * whole or not at all.
 */
export function limitedText(
  previous: string,
  next: string,
  caret: number,
  max: number,
  count: Count
): { value: string; caret: number } {
  if (count(next) <= max || count(next) <= count(previous)) return { value: next, caret };

  const after = next.slice(caret);
  if (!previous.endsWith(after)) return { value: previous, caret: previous.length };
  const upToCaret = next.slice(0, caret);
  // Where the added text may be cut: within its first `max` + 1 visible characters. Most count at
  // least one. A doubled space or a removed mark in a stable name counts nothing, so an over-long
  // paste holding them may keep less than would fit.
  const cuts = [sameStart(previous.slice(0, previous.length - after.length), upToCaret)];
  for (const { index, segment } of visibleCharacters(upToCaret)) {
    if (cuts.length > max + 1) break;
    if (index + segment.length > cuts[0]) cuts.push(index + segment.length);
  }
  let fits = 0;
  let tooMany = cuts.length;
  while (tooMany - fits > 1) {
    const half = Math.floor((fits + tooMany) / 2);
    if (count(upToCaret.slice(0, cuts[half]) + after) <= max) fits = half;
    else tooMany = half;
  }
  const front = upToCaret.slice(0, cuts[fits]);
  return { value: front + after, caret: front.length };
}

/**
 * The value a box may hold after a change (used by useLimitedText). When something had to be left
 * out, the box and its cursor are set here, so the cursor does not jump to the end.
 */
export function limitTextInput(
  field: HTMLInputElement | HTMLTextAreaElement,
  previous: string,
  max: number,
  count: Count = characterCount
): string {
  const next = field.value;
  const limited = limitedText(previous, next, field.selectionStart ?? next.length, max, count);
  if (limited.value !== next) {
    field.value = limited.value;
    field.setSelectionRange(limited.caret, limited.caret);
  }
  return limited.value;
}
