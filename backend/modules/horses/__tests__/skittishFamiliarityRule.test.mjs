/**
 * skittishFamiliarityRule.test.mjs (Equoria-y1tql)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): with an active
 * Skittish horse, Energetic grooms and Daring riders are -1 familiarity a day and Patient
 * handling (a Patient groom) is +1; no trainer modifier. The term is a staff-personality term
 * on its own "Skittish" line, so it joins the personality points: Confident takes a point off
 * its clash, Adaptable cancels a point of it, and an active Aloof cancels it either way
 * (Q-DESK-513: staff personalities never raise or lower an Aloof horse's familiarity).
 * Hidden or dormant Skittish is inert.
 *
 * The pure rule. The live path (the real "groom horse" press and the rider accrual) is covered
 * against the real database in backend/__tests__/skittishStaffFamiliarity.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { groomPersonalityValues } from '../../../constants/schema.mjs';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  skittishFamiliarityRule,
  skittishStaffPoints,
} from '../services/staffFamiliarityRules.mjs';

// Stubborn: neutral with Energetic, Patient and Gentle grooms (only Strict suits it).
const neutralTemperament = 'Stubborn';
const day = (kind, staffPersonality, traits, { temperament = neutralTemperament } = {}) =>
  dailyFamiliarityGain({
    kind,
    staffPersonality,
    horseTemperament: temperament,
    activeTraits: traits instanceof Set ? traits : new Set(traits),
    dayNumber: 10,
  });
const keys = result => result.breakdown.map(line => line.key);
const skittishLine = points => ({ key: 'skittish', label: 'Skittish', points });

describe('the rule names exactly the owner numbers', () => {
  it('Energetic groom -1, Patient groom +1, Daring rider -1, and nothing for trainers', () => {
    expect(skittishFamiliarityRule).toEqual({
      trait: 'skittish',
      points: { groom: { energetic: -1, patient: 1 }, rider: { daring: -1 } },
    });
    expect(Object.hasOwn(skittishFamiliarityRule.points, 'trainer')).toBe(false);
  });

  it('names only canonical groom personalities', () => {
    for (const personality of Object.keys(skittishFamiliarityRule.points.groom)) {
      expect(groomPersonalityValues).toContain(personality);
    }
  });
});

describe('skittishStaffPoints, every kind and personality', () => {
  const active = new Set(['skittish']);
  const cases = [
    ['groom', 'energetic', -1],
    ['groom', 'patient', 1],
    ['groom', 'gentle', 0],
    ['groom', 'strict', 0],
    ['rider', 'daring', -1],
    ['rider', 'competitive', 0],
    ['rider', 'methodical', 0],
    ['rider', 'intuitive', 0],
    ['rider', 'patient', 0],
    ['rider', 'energetic', 0],
    ['trainer', 'patient', 0],
    ['trainer', 'energetic', 0],
    ['trainer', 'daring', 0],
    ['trainer', 'competitive', 0],
  ];
  it.each(cases)('%s %s: %p', (kind, personality, points) => {
    expect(skittishStaffPoints({ kind, staffPersonality: personality, activeTraits: active })).toBe(points);
  });

  it('reads the stored personality case- and space-insensitively, like the other rules', () => {
    expect(skittishStaffPoints({ kind: 'groom', staffPersonality: ' Energetic ', activeTraits: active })).toBe(-1);
    expect(skittishStaffPoints({ kind: 'groom', staffPersonality: null, activeTraits: active })).toBe(0);
  });

  it('gives nothing without an active Skittish', () => {
    for (const [kind, personality] of cases) {
      expect(skittishStaffPoints({ kind, staffPersonality: personality, activeTraits: new Set() })).toBe(0);
    }
  });
});

describe('one day, on its own Skittish line', () => {
  it('an Energetic groom: 2 - 1 = 1', () => {
    expect(day('groom', 'energetic', ['skittish'])).toEqual({
      gain: 1,
      breakdown: [{ key: 'timeTogether', label: 'Time together', points: 2 }, skittishLine(-1)],
    });
  });

  it('a Patient groom: 2 + 1 = 3', () => {
    expect(day('groom', 'patient', ['skittish'])).toEqual({
      gain: 3,
      breakdown: [{ key: 'timeTogether', label: 'Time together', points: 2 }, skittishLine(1)],
    });
  });

  it("a Daring rider: 2 - 1 = 1; a Competitive rider is not Skittish's concern", () => {
    expect(day('rider', 'daring', ['skittish']).gain).toBe(1);
    expect(keys(day('rider', 'daring', ['skittish']))).toEqual(['timeTogether', 'skittish']);
    expect(day('rider', 'competitive', ['skittish'])).toEqual(day('rider', 'competitive', []));
  });

  it('a trainer of any personality: no Skittish line', () => {
    for (const personality of ['patient', 'energetic', 'daring', 'competitive', 'focused']) {
      expect(day('trainer', personality, ['skittish'])).toEqual(day('trainer', personality, []));
    }
  });

  it('it adds to the temperament compatibility: an Independent horse already suits a Patient groom', () => {
    const result = day('groom', 'patient', ['skittish'], { temperament: 'Independent' });
    expect(keys(result)).toEqual(['timeTogether', 'personalityMatch', 'skittish']);
    expect(result.gain).toBe(4);
  });

  it('beside Excitable, an Energetic groom is -1 for each trait', () => {
    const result = day('groom', 'energetic', ['skittish', 'excitable']);
    expect(keys(result)).toEqual(['timeTogether', 'excitable', 'skittish']);
    expect(result.gain).toBe(0);
  });

  it('beside Brave, an Energetic groom or a Daring rider nets 0', () => {
    for (const [kind, personality] of [
      ['groom', 'energetic'],
      ['rider', 'daring'],
    ]) {
      const result = day(kind, personality, ['skittish', 'brave']);
      expect(keys(result)).toEqual(['timeTogether', 'brave', 'skittish']);
      expect(result.gain).toBe(2);
    }
  });
});

describe('the other traits act on it as a staff-personality term', () => {
  it('Confident takes one point off its clash', () => {
    const result = day('groom', 'energetic', ['skittish', 'confident']);
    expect(keys(result)).toEqual(['timeTogether', 'skittish', 'confident']);
    expect(result.gain).toBe(2);
  });

  it('Adaptable cancels one point of its clash, never its favor', () => {
    expect(day('rider', 'daring', ['skittish', 'adaptable']).gain).toBe(2);
    expect(keys(day('groom', 'patient', ['skittish', 'adaptable']))).toEqual(['timeTogether', 'skittish']);
  });

  it('Aloof cancels it both ways', () => {
    for (const personality of ['energetic', 'patient']) {
      const result = day('groom', personality, ['skittish', 'aloof']);
      expect(keys(result)).toEqual(['timeTogether', 'skittish', 'aloof']);
      expect(result.gain).toBe(2);
    }
  });

  it('Resilient does not cancel it: its rule names only Strict grooms and Competitive riders', () => {
    expect(day('groom', 'energetic', ['skittish', 'resilient']).gain).toBe(1);
  });

  it('Fearful caps a still-clashing groom day that Skittish made a clash', () => {
    const result = day('groom', 'energetic', ['skittish', 'fearful', 'affectionate']);
    expect(keys(result)).toEqual(['timeTogether', 'skittish', 'affectionate', 'fearful']);
    expect(result.gain).toBe(1);
  });
});

describe('hidden or dormant Skittish is inert', () => {
  for (const [name, modifiers] of Object.entries({
    hidden: { positive: [], negative: [], hidden: ['skittish'], dormant: [] },
    dormant: { positive: [], negative: [], hidden: [], dormant: ['skittish'] },
    'listed negative and dormant (corrupt row)': {
      positive: [],
      negative: ['skittish'],
      hidden: [],
      dormant: ['skittish'],
    },
  })) {
    it(`${name}: no Skittish line with an Energetic or Patient groom or a Daring rider`, () => {
      const traits = activeTraitSet(modifiers);
      for (const [kind, personality] of [
        ['groom', 'energetic'],
        ['groom', 'patient'],
        ['rider', 'daring'],
      ]) {
        expect(day(kind, personality, traits)).toEqual(day(kind, personality, []));
      }
    });
  }
});
