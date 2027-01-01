/** The start of a text whose first visible character alone is over the limit (Equoria-55eo6). */

import { describe, it, expect } from '@jest/globals';
import { startOfText } from '../rules/textStart.mjs';

describe('startOfText', () => {
  it('shows the first letter of a character too long to show whole, not nothing', () => {
    // One visible character: a letter with 200 accent marks.
    expect(startOfText(`e${'\u0301'.repeat(200)} and more`, 120)).toBe('e');
    // The same on an emoji: both halves of it are kept.
    expect(startOfText(`\u{1F40E}${'\u0301'.repeat(200)}`, 120)).toBe('\u{1F40E}');
  });
});
