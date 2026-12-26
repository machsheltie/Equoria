/**
 * Counting a player's text the way the server counts it, and holding a box to that count
 * (Equoria-usyx5).
 */
import { describe, it, expect } from 'vitest';
import { characterCount, codePointCount, limitedText } from '../textLength';

const horse = '🐎';

describe('characterCount: posts, messages, statements and bios', () => {
  it.each([
    ['plain letters', 'mare', 4],
    ['an emoji of two units', horse, 1],
    ['a sign with its emoji-style mark', '❤️', 1],
    ['an emoji of two units with that mark', '🏷️', 1],
    ['two people joined into one picture', '👩‍👧', 3],
  ])('counts %s as the server does', (_what, text, count) => {
    expect(characterCount(text)).toBe(count);
  });
});

describe('codePointCount: barn and stable names', () => {
  it('counts an emoji as one and its style mark as one more', () => {
    expect(codePointCount(horse.repeat(40))).toBe(40);
    expect(codePointCount('🏷️')).toBe(2);
  });
});

describe('limitedText', () => {
  const at = (previous: string, next: string, caret: number, max: number) =>
    limitedText(previous, next, caret, max, characterCount);

  it('takes a change that fits', () => {
    expect(at('ab', 'abc', 3, 3)).toEqual({ value: 'abc', caret: 3 });
  });

  it('keeps only as much of a paste as fits, in whole emoji', () => {
    expect(at('', horse.repeat(6), 12, 5)).toEqual({ value: horse.repeat(5), caret: 10 });
  });

  it('never cuts the text after the cursor: typing in the middle of a full box does nothing', () => {
    expect(at('abcde', 'abXcde', 3, 5)).toEqual({ value: 'abcde', caret: 2 });
    expect(at(horse.repeat(2), `${horse}🐴${horse}`, 4, 2)).toEqual({
      value: horse.repeat(2),
      caret: 2,
    });
  });

  it('cuts only what was pasted in the middle', () => {
    expect(at('abde', 'abXYZde', 5, 5)).toEqual({ value: 'abXde', caret: 3 });
  });

  it('cuts a paste over a selection, not the text around it', () => {
    expect(at('a-old-z', 'a-newer-z', 7, 7)).toEqual({ value: 'a-new-z', caret: 5 });
  });

  it('lets a text that is already too long be shortened', () => {
    expect(at('abcdefgh', 'abcdefg', 7, 5)).toEqual({ value: 'abcdefg', caret: 7 });
  });
});
