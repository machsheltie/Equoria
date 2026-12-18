/**
 * Parade prize shares (Equoria-3s28k; Q-DESK-525, Q-DESK-551, design P-24a, P-24b, P-25d).
 * Pure arithmetic: the whole pot is always paid, whatever the field.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateParadePrize } from '../rules/competitionRewards.mjs';

const paid = (pot, field) => Array.from({ length: field }, (_, i) => calculateParadePrize(pot, i + 1, field));

describe('calculateParadePrize', () => {
  it('a full podium pays 50/30/20 and nothing below third', () => {
    expect(paid(1000, 3)).toEqual([500, 300, 200]);
    expect(paid(1000, 5)).toEqual([500, 300, 200, 0, 0]);
  });

  it('two horses share the whole pot 62.5% and 37.5%', () => {
    expect(paid(1000, 2)).toEqual([625, 375]);
    expect(paid(200, 2)).toEqual([125, 75]);
  });

  it('one horse takes all of it', () => {
    expect(paid(1000, 1)).toEqual([1000]);
    expect(paid(7, 1)).toEqual([7]);
  });

  it('rounds each lower share down and gives the leftover coins to the winner, so the pot is always paid', () => {
    for (const pot of [0, 1, 2, 3, 7, 99, 101, 333, 1001, 12345]) {
      for (const field of [1, 2, 3, 4, 9]) {
        const shares = paid(pot, field);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(pot);
        expect(shares.every(s => Number.isInteger(s) && s >= 0)).toBe(true);
      }
    }
    expect(paid(101, 3)).toEqual([51, 30, 20]);
    expect(paid(101, 2)).toEqual([64, 37]);
  });

  it('pays nothing to a placing beyond the field or below first', () => {
    expect(calculateParadePrize(1000, 3, 2)).toBe(0);
    expect(calculateParadePrize(1000, 0, 3)).toBe(0);
  });
});
