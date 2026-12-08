/**
 * fearfulFamiliarityRule.test.mjs (Equoria-04snf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): with an active
 * Fearful horse, "clashing-groom familiarity capped at +1 a day". Any groom pairing that is
 * classified negative caps that day's final gain at +1; positive and neutral grooming is not
 * capped, and riders and trainers are not grooms. The clash is the pair's staff-personality
 * points as the day ends: a clash that Confident, Adaptable, Resilient or Aloof has already
 * taken back is no longer a clash (the reading of Q-DESK-506 A: "only when the day actually
 * ends as a clash"). Hidden or dormant Fearful is inert.
 *
 * The pure rule. The live path (the real "groom horse" press and the owner's read) is covered
 * against the real database in backend/__tests__/fearfulStaffFamiliarity.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  familiarityRules,
  fearfulFamiliarityRule,
} from '../services/staffFamiliarityRules.mjs';

const day = (kind, staffPersonality, horseTemperament, traits, extra = {}) =>
  dailyFamiliarityGain({
    kind,
    staffPersonality,
    horseTemperament,
    activeTraits: traits instanceof Set ? traits : new Set(traits),
    dayNumber: 10,
    ...extra,
  });
const keys = result => result.breakdown.map(line => line.key);
const total = result => result.breakdown.reduce((sum, line) => sum + line.points, 0);
const fearfulLine = points => ({ key: 'fearful', label: 'Fearful', points });

describe('the rule', () => {
  it('is a +1 daily cap, for grooms, on the fearful trait', () => {
    expect(fearfulFamiliarityRule).toEqual({ trait: 'fearful', kind: 'groom', maxDailyGain: 1 });
  });
});

describe('a clashing groom caps the day at +1', () => {
  it('Nervous with a Strict groom alone is already 2 - 1 = 1: no Fearful line is needed', () => {
    const result = day('groom', 'strict', 'Nervous', ['fearful']);
    expect(result.gain).toBe(1);
    expect(keys(result)).toEqual(['timeTogether', 'personalityClash']);
  });

  it('with Affectionate, 2 - 1 + 2 = 3 becomes 1, on its own Fearful line', () => {
    expect(day('groom', 'strict', 'Nervous', ['affectionate']).gain).toBe(3);
    expect(day('groom', 'strict', 'Nervous', ['fearful', 'affectionate'])).toEqual({
      gain: 1,
      breakdown: [
        { key: 'timeTogether', label: 'Time together', points: 2 },
        { key: 'personalityClash', label: 'Personalities clash', points: -1 },
        { key: 'affectionate', label: 'Affectionate', points: 2 },
        fearfulLine(-2),
      ],
    });
  });

  it('an Excitable horse with an Energetic groom is a clash too: 2 - 1 + 2 = 3 becomes 1', () => {
    expect(day('groom', 'energetic', 'Independent', ['excitable', 'affectionate']).gain).toBe(3);
    const result = day('groom', 'energetic', 'Independent', ['fearful', 'excitable', 'affectionate']);
    expect(result.gain).toBe(1);
    expect(keys(result)).toEqual(['timeTogether', 'excitable', 'affectionate', 'fearful']);
  });

  it("a Playful foal's enrichment day with a clashing groom: 2 - 1 + 1 = 2 becomes 1", () => {
    const enrichment = { foalEnrichment: true };
    expect(day('groom', 'strict', 'Nervous', ['playful'], enrichment).gain).toBe(2);
    const result = day('groom', 'strict', 'Nervous', ['fearful', 'playful'], enrichment);
    expect(result.gain).toBe(1);
    expect(result.breakdown.at(-1)).toEqual(fearfulLine(-1));
  });

  it("Insecure's first week stays below the cap: 1 - 1 + 2 = 2 becomes 1", () => {
    const result = dailyFamiliarityGain({
      kind: 'groom',
      staffPersonality: 'strict',
      horseTemperament: 'Nervous',
      activeTraits: new Set(['fearful', 'insecure', 'affectionate']),
      dayNumber: 1,
    });
    expect(result.gain).toBe(1);
    expect(total(result)).toBe(1);
  });

  it('never lifts a day that is already below +1', () => {
    const result = dailyFamiliarityGain({
      kind: 'groom',
      staffPersonality: 'strict',
      horseTemperament: 'Nervous',
      activeTraits: new Set(['fearful', 'insecure']),
      dayNumber: 1,
    });
    expect(result.gain).toBe(0);
    expect(keys(result)).not.toContain('fearful');
  });
});

describe('positive and neutral grooming is not capped', () => {
  it('a suiting groom (Nervous with Patient or Gentle): 2 + 1 + 2 = 5', () => {
    for (const personality of ['patient', 'gentle']) {
      const result = day('groom', personality, 'Nervous', ['fearful', 'affectionate']);
      expect(result.gain).toBe(5);
      expect(keys(result)).not.toContain('fearful');
    }
  });

  it('a neutral groom (Independent with Strict): 2 + 2 = 4', () => {
    const result = day('groom', 'strict', 'Independent', ['fearful', 'affectionate']);
    expect(result.gain).toBe(4);
    expect(keys(result)).not.toContain('fearful');
  });
});

describe('riders and trainers are not grooms', () => {
  it('a Daring or Competitive rider still clashes (-1) but is not capped: 2 - 1 + 2 = 3', () => {
    for (const personality of ['daring', 'competitive']) {
      const result = day('rider', personality, 'Nervous', ['fearful', 'affectionate']);
      expect(result.gain).toBe(3);
      expect(keys(result)).toEqual(['timeTogether', 'personalityClash', 'affectionate']);
    }
  });

  it('a clashing trainer (Competitive with Nervous) is not capped: 3', () => {
    const result = day('trainer', 'competitive', 'Nervous', ['fearful', 'affectionate']);
    expect(result.gain).toBe(3);
    expect(keys(result)).not.toContain('fearful');
  });
});

describe('a clash already taken back is no longer a clash', () => {
  it.each([
    ['Confident', ['confident'], 4],
    ['Adaptable', ['adaptable'], 4],
    ['Resilient (Strict groom)', ['resilient'], 4],
    ['Aloof', ['aloof'], 4],
  ])('%s: the day ends without a clash, so no cap', (_name, extra, expected) => {
    const result = day('groom', 'strict', 'Nervous', ['fearful', 'affectionate', ...extra]);
    expect(result.gain).toBe(expected);
    expect(keys(result)).not.toContain('fearful');
  });
});

describe('hidden or dormant Fearful is inert', () => {
  it.each([
    ['hidden', { positive: ['affectionate'], negative: [], hidden: ['fearful'], dormant: [] }],
    ['dormant', { positive: ['affectionate'], negative: [], hidden: [], dormant: ['fearful'] }],
    [
      'hidden and negative (corrupt row)',
      { positive: ['affectionate'], negative: ['fearful'], hidden: ['fearful'], dormant: [] },
    ],
    [
      'dormant and negative (corrupt row)',
      { positive: ['affectionate'], negative: ['fearful'], hidden: [], dormant: ['fearful'] },
    ],
  ])('%s Fearful: 2 - 1 + 2 = 3, uncapped', (_name, modifiers) => {
    const result = day('groom', 'strict', 'Nervous', activeTraitSet(modifiers));
    expect(result.gain).toBe(3);
    expect(keys(result)).not.toContain('fearful');
  });
});

describe('every combination stays within the day and adds up', () => {
  it('a still-clashing groom day of an active Fearful horse never exceeds +1', () => {
    const optional = [
      'insecure',
      'affectionate',
      'adaptable',
      'resilient',
      'aloof',
      'confident',
      'brave',
      'excitable',
      'playful',
    ];
    const grooms = [
      ['strict', 'Nervous'],
      ['energetic', 'Independent'],
      ['patient', 'Nervous'],
      ['gentle', 'Calm'],
      ['strict', 'Independent'],
    ];
    for (let mask = 0; mask < 2 ** optional.length; mask += 1) {
      const traits = new Set(['fearful', ...optional.filter((_, i) => mask & (1 << i))]);
      for (const [personality, temperament] of grooms) {
        for (const foalEnrichment of [false, true]) {
          for (const dayNumber of [1, 10]) {
            const result = dailyFamiliarityGain({
              kind: 'groom',
              staffPersonality: personality,
              horseTemperament: temperament,
              activeTraits: traits,
              dayNumber,
              foalEnrichment,
            });
            const without = dailyFamiliarityGain({
              kind: 'groom',
              staffPersonality: personality,
              horseTemperament: temperament,
              activeTraits: new Set([...traits].filter(t => t !== 'fearful')),
              dayNumber,
              foalEnrichment,
            });
            expect(total(result)).toBe(result.gain);
            expect(result.gain).toBeGreaterThanOrEqual(familiarityRules.dailyGainMin);
            expect(result.gain).toBeLessThanOrEqual(familiarityRules.dailyGainMax);
            // Fearful only ever lowers the day, and only to +1.
            expect(result.gain).toBeLessThanOrEqual(without.gain);
            expect(result.gain === without.gain || result.gain === 1).toBe(true);
            const capped = keys(result).includes('fearful');
            if (capped) {
              expect(result.gain).toBe(1);
              expect(without.gain).toBeGreaterThan(1);
            }
          }
        }
      }
    }
  });
});
