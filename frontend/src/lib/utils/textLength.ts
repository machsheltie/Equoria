/**
 * Counting a player's text the way the server counts it, and holding a box to that count
 * (Equoria-usyx5). A box's own maxLength counts an emoji as two and the server as one, so it cut
 * text the server would take.
 */

type Count = (text: string) => number;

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

/** Stable names: the server composes the letters first, then counts code points. */
export const stableNameCount: Count = (text) => codePointCount(text.normalize('NFC'));

/**
 * What a limited box should hold after a change from `previous` to `next`, with the cursor at
 * `caret`. As a box's own maxLength does, it keeps only as much of what was typed or pasted as
 * fits, and never cuts the text already there.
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
  const before = Array.from(previous.slice(0, previous.length - after.length));
  const upToCaret = Array.from(next.slice(0, caret));
  let same = 0;
  while (same < before.length && before[same] === upToCaret[same]) same += 1;

  const kept = upToCaret.slice(0, same).join('');
  const added = upToCaret.slice(same);
  const withAdded = (howMany: number) => kept + added.slice(0, howMany).join('');
  let fits = 0;
  let tooMany = added.length + 1;
  while (tooMany - fits > 1) {
    const half = Math.floor((fits + tooMany) / 2);
    if (count(withAdded(half) + after) <= max) fits = half;
    else tooMany = half;
  }
  const front = withAdded(fits);
  return { value: front + after, caret: front.length };
}

/**
 * For a box's onChange: the value it may now hold. When something had to be left out, the box and
 * its cursor are set here, so the cursor does not jump to the end.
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
