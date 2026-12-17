/**
 * Well-kept mare birth bonus uses the bible numbers (owner ruling 2026-10-28, q175;
 * Equoria-q4uem.17, Equoria-j0254).
 *
 * Bible 08 (prenatal table): "Mare stress <30 + good feed: ~10% chance of
 * Resilient / High Immunity-style positive flag". Equoria has no stress and High
 * Immunity is not on the trait roster, so a well-kept mare gives her foal a 10%
 * chance of Resilient and nothing else.
 *
 * Owner ruling q367 (Desk 2026-11-23; Equoria-y1jo2): a mare is well kept when her
 * health at foaling (mareHealthGrade) is Excellent or Very Good, whatever she was
 * fed. Old contract (q175 era): well kept meant pregnancy feedQuality >= 80, so a
 * Basic-fed Very Good mare never rolled and a Fair mare fed premium feed did.
 *
 * Old behaviour (unruled): 75% Resilient plus 60% People Trusting.
 *
 * Pure function, injected rng; no mocks.
 */

import { describe, expect, it } from '@jest/globals';
import { applyEpigeneticTraitsAtBirth } from '../services/applyEpigeneticTraitsAtBirth.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const mare = { id: 1, name: 'Well Kept Mare', bondScore: 50 };
const carried = r => [...r.positive, ...r.negative, ...r.hidden];
const born = (mareHealthGrade, roll, extra = {}) =>
  carried(applyEpigeneticTraitsAtBirth({ mare, lineage: [], mareHealthGrade, rng: () => roll, ...extra }));

describe('well-kept mare birth bonus (bible 08, q175)', () => {
  it('a roll under 10% gives Resilient, and never People Trusting', () => {
    expect(born('veryGood', 0.05)).toEqual(['resilient']);
    expect(born('excellent', 0.05)).toEqual(['resilient']);
  });

  it('a roll at or over 10% gives nothing (the old 75% / 60% bonus is gone)', () => {
    expect(born('veryGood', 0.1)).toEqual([]);
    expect(born('excellent', 0.5)).toEqual([]);
  });

  it('a mare below Very Good health gives nothing, whatever the roll', () => {
    for (const grade of ['good', 'fair', 'bad', undefined]) {
      expect(born(grade, 0)).toEqual([]);
    }
  });

  it('pregnancy feed does not decide it: premium feed cannot make a Good mare well kept (q367)', () => {
    expect(born('good', 0, { feedQuality: 100 })).toEqual([]);
    expect(born('veryGood', 0.05, { feedQuality: 0 })).toEqual(['resilient']);
  });

  it('over many births about one in ten foals of a well-kept mare is Resilient', () => {
    const rng = seededRng(12345);
    const births = 1000;
    let resilient = 0;
    for (let i = 0; i < births; i++) {
      const traits = carried(applyEpigeneticTraitsAtBirth({ mare, lineage: [], mareHealthGrade: 'excellent', rng }));
      expect(traits).not.toContain('peopleTrusting');
      if (traits.includes('resilient')) {
        resilient += 1;
      }
    }
    expect(resilient / births).toBeGreaterThan(0.07);
    expect(resilient / births).toBeLessThan(0.13);
  });
});
