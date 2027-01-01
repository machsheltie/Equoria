/** A show that takes no entries now is refused in words in the show entry window (Equoria-z3xhx). */
import { describe, expect, it } from 'vitest';

import { actionMessageFor, enterShowRefusalCodes, enterShowRefused } from '../actionMessage';

describe('the refusals of a show that takes no entries now', () => {
  it.each([
    ['showNotOpenYet', 'This show is not open for entries yet.'],
    ['showUndated', 'This show has no closing date and is not taking entries.'],
  ])('%s', (code, text) => {
    const refusal = { status: 409, statusCode: 409, code, message: 'RAW-SERVER-TEXT' };
    expect(actionMessageFor(refusal, enterShowRefused, enterShowRefusalCodes)).toBe(text);
  });
});
