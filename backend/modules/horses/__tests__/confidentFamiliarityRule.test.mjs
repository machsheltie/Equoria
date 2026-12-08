/**
 * confidentFamiliarityRule.test.mjs (Equoria-dmuf0)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A): Confident "takes 1 point off any staff personality
 * clash". The pure rule: a negative personality total moves exactly one step toward 0 and
 * never past it; 0 and positive totals are untouched; only an active Confident counts. The
 * live paths (groom press, rider and trainer accrual, the owner's read) are covered against
 * the real database in backend/__tests__/confidentStaffFamiliarity.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import {
  activeTraitSet,
  confidentClashPoints,
  confidentFamiliarityRule,
  dailyFamiliarityGain,
} from '../services/staffFamiliarityRules.mjs';

const active = new Set(['confident']);

describe('confidentClashPoints', () => {
  it('is one point, on the confident trait', () => {
    expect(confidentFamiliarityRule).toEqual({ trait: 'confident', points: 1 });
  });

  it.each([
    [-1, 1],
    [-2, 1],
    [-3, 1],
    [0, 0],
    [1, 0],
    [2, 0],
  ])('personality points %i: Confident adds %i', (personalityPoints, expected) => {
    expect(confidentClashPoints({ personalityPoints, activeTraits: active })).toBe(expected);
  });

  it('a -2 clash moves to -1, not to 0 (one step, not a full cancel)', () => {
    expect(-2 + confidentClashPoints({ personalityPoints: -2, activeTraits: active })).toBe(-1);
  });

  it('without an active Confident it adds nothing', () => {
    expect(confidentClashPoints({ personalityPoints: -1, activeTraits: new Set() })).toBe(0);
    for (const modifiers of [
      { positive: [], negative: [], hidden: ['confident'], dormant: [] },
      { positive: [], negative: [], hidden: [], dormant: ['confident'] },
      { positive: ['confident'], negative: [], hidden: ['confident'], dormant: [] },
      { positive: ['confident'], negative: [], hidden: [], dormant: ['confident'] },
    ]) {
      expect(confidentClashPoints({ personalityPoints: -1, activeTraits: activeTraitSet(modifiers) })).toBe(0);
    }
  });
});

describe('dailyFamiliarityGain with Confident', () => {
  const day = (kind, staffPersonality, horseTemperament, traits) =>
    dailyFamiliarityGain({ kind, staffPersonality, horseTemperament, activeTraits: new Set(traits), dayNumber: 10 });

  it('a trainer clash (Competitive with Nervous) is taken back by one, on its own line', () => {
    expect(day('trainer', 'competitive', 'Nervous', [])).toMatchObject({ gain: 1 });
    expect(day('trainer', 'competitive', 'Nervous', ['confident'])).toEqual({
      gain: 2,
      breakdown: [
        { key: 'timeTogether', label: 'Time together', points: 2 },
        { key: 'personalityClash', label: 'Personalities clash', points: -1 },
        { key: 'confident', label: 'Confident', points: 1 },
      ],
    });
  });

  it('Confident with Adaptable, Resilient and Aloof together still takes the clash back once', () => {
    const { gain, breakdown } = day('groom', 'strict', 'Nervous', ['confident', 'adaptable', 'resilient', 'aloof']);
    expect(gain).toBe(2);
    expect(breakdown.map(l => l.key)).toEqual(['timeTogether', 'personalityClash', 'confident']);
  });

  it('a suiting pair gets no Confident line', () => {
    const { gain, breakdown } = day('groom', 'gentle', 'Nervous', ['confident']);
    expect(gain).toBe(3);
    expect(breakdown.map(l => l.key)).toEqual(['timeTogether', 'personalityMatch']);
  });
});
