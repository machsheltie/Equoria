/**
 * The inbreeding Fragile roll at birth (Equoria-jmxir).
 *
 * Owner rulings BF-13 / BF-13-FINAL (2026-12-04): bible 08's rule, +5% Fragile
 * chance per duplicate ancestor within three generations, factored with the
 * mare's health multiplier (Fair x1.25, Bad x1.5). Fragile comes strictly from
 * inbreeding, never from missed feeds.
 *
 * Old contract (unruled): any repeat gave a severity band, 25% (one horse twice),
 * 50% (three times) or 80% (four or more), whatever the number of duplicates.
 *
 * `lineage` lists the ancestor appearances in the three-generation window as
 * foalInbreeding.mjs walks them (nothing behind a repeat, Q-DESK-819 A); a
 * horse in three slots is two duplicates (each appearance beyond the first
 * counts once). Pure function, injected rng; no mocks. With no parent traits
 * and no well-kept-mare roll, the Fragile roll is the only draw.
 */

import { describe, expect, it } from '@jest/globals';
import { applyEpigeneticTraitsAtBirth } from '../services/applyEpigeneticTraitsAtBirth.mjs';

const mare = { id: 1, name: 'Fragile Roll Mare' };
const carried = r => [...r.positive, ...r.negative, ...r.hidden, ...r.dormant];
const appearances = ids => ids.map(id => ({ id }));

const born = (lineage, roll, extra = {}) =>
  carried(applyEpigeneticTraitsAtBirth({ mare, lineage, rng: () => roll, ...extra }));

describe('inbreeding Fragile roll: 5% per duplicate ancestor (BF-13)', () => {
  it('one duplicate ancestor is a 5% chance', () => {
    const lineage = appearances([10, 11, 10]);
    expect(born(lineage, 0.0499)).toEqual(['fragile']);
    expect(born(lineage, 0.05)).toEqual([]);
  });

  it('three duplicate ancestors is a 15% chance', () => {
    const lineage = appearances([10, 10, 20, 20, 30, 30, 40]);
    expect(born(lineage, 0.1499)).toEqual(['fragile']);
    expect(born(lineage, 0.15)).toEqual([]);
  });

  it('a horse in three slots counts as two duplicates (10%)', () => {
    const lineage = appearances([7, 7, 7]);
    expect(born(lineage, 0.0999)).toEqual(['fragile']);
    expect(born(lineage, 0.1)).toEqual([]);
  });

  it('a Bad mare (x1.5) turns two duplicates from 10% into 15%; a Fair mare (x1.25) into 12.5%', () => {
    const lineage = appearances([5, 5, 6, 6]);
    expect(born(lineage, 0.1499, { negativeRollMultiplier: 1.5 })).toEqual(['fragile']);
    // 0.1 x 1.5 is 0.15000000000000002 in floating point, so the edge is checked just past 15%.
    expect(born(lineage, 0.1501, { negativeRollMultiplier: 1.5 })).toEqual([]);
    expect(born(lineage, 0.1249, { negativeRollMultiplier: 1.25 })).toEqual(['fragile']);
    expect(born(lineage, 0.125, { negativeRollMultiplier: 1.25 })).toEqual([]);
  });

  it('twenty or more duplicates is certain', () => {
    const lineage = appearances(Array.from({ length: 21 }, () => 3));
    expect(born(lineage, 0.9999)).toEqual(['fragile']);
  });

  it('no duplicate ancestor never rolls Fragile, and draws no number', () => {
    let draws = 0;
    const rng = () => {
      draws += 1;
      return 0;
    };
    const result = applyEpigeneticTraitsAtBirth({ mare, lineage: appearances([1, 2, 3, 4]), rng });
    expect(carried(result)).toEqual([]);
    expect(draws).toBe(0);
  });

  it('unfed pregnancy (feedQuality 0) gives no Fragile without inbreeding', () => {
    expect(born([], 0, { feedQuality: 0 })).toEqual([]);
  });
});
