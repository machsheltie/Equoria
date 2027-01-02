/**
 * The page counts and refuses a stable name as the server does (Equoria-vpa4b). The server's own
 * cleaner is imported, so both sides answer the same examples.
 */
import { describe, it, expect } from 'vitest';
import {
  normalizeStableName,
  stableNameLength,
  stableNameMaxLength,
  stableNameMinLength,
  stableNameRawMaxLength,
} from '../../../../../backend/modules/auth/validators/stableName.mjs';
import { stableNameSchema } from '../../validation-schemas';
import { stableNameCount } from '../textLength';

const examples: [string, string][] = [
  ['an ordinary name', 'Moonlit Meadow'],
  ['doubled spaces at the limit', `${'a'.repeat(20)}    ${'b'.repeat(19)}`],
  ['spaces around a full name', `  ${'a'.repeat(40)}  `],
  ['doubled spaces that hide a short name', 'a    '],
  ['a tab and a line break between words', `${'a'.repeat(20)}\t\r\n${'b'.repeat(19)}`],
  ['removable marks in a full name', `\u200B\u200E${'a'.repeat(40)}\uFEFF\u0000`],
  ['only removable marks around two letters', 'a\u200B\u200B\u202Eb'],
  ['letters typed in two parts', 'e\u0301'.repeat(40)],
  ['a removed mark between a letter and its accent', `Cafe\u200B\u0301${'a'.repeat(36)}`],
  ['forty emoji', '\u{1F40E}'.repeat(40)],
  ['forty-one letters', 'a'.repeat(41)],
  ['half of an emoji', 'Moon\uD83Dlight'],
  ['a very long run of spaces', `ab${' '.repeat(300)}cd`],
  ['two hundred typed characters', `ab${' '.repeat(196)}cd`],
  ['two hundred and one typed characters', `ab${' '.repeat(197)}cd`],
];

const serverTakes = (typed: string) => {
  if (typed.length > stableNameRawMaxLength) return false;
  const length = stableNameLength(normalizeStableName(typed));
  return length >= stableNameMinLength && length <= stableNameMaxLength;
};

describe('a stable name on the page and on the server', () => {
  it.each(examples)('counts %s the same', (_what, typed) => {
    expect(stableNameCount(typed)).toBe(stableNameLength(normalizeStableName(typed)));
  });

  it.each(examples)('takes or refuses %s the same', (_what, typed) => {
    // The page sends what its check hands back.
    const checked = stableNameSchema.safeParse(typed);
    expect(checked.success).toBe(serverTakes(checked.success ? checked.data : typed.trim()));
  });

  it('takes 200 typed characters and refuses 201, however short the cleaned name', () => {
    const typed = (length: number) => `ab${' '.repeat(length - 4)}cd`;

    expect(stableNameSchema.safeParse(typed(stableNameRawMaxLength)).success).toBe(true);
    expect(stableNameSchema.safeParse(typed(stableNameRawMaxLength + 1)).success).toBe(false);
  });
});
