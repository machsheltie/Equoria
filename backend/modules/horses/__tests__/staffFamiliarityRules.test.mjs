/**
 * Equoria-40uae: the horse–staff familiarity rules (owner ruling 2026-12-02).
 *
 * Daily gain while actively assigned, in the documented order:
 *   1. base +2;
 *   2. Insecure, during the first seven active assignment days: base +1;
 *   3. staff compatibility: positive +1, neutral 0, negative -1;
 *   4. Affectionate +2;
 *   5. Adaptable cancels one point of an incompatible staff penalty;
 *   6. Resilient cancels personality penalties from Strict grooms and
 *      Competitive riders/trainers;
 *   7. Aloof forces every staff-personality modifier to 0;
 *   8. the day's gain is clamped to 0..5.
 * Compatibility: grooms use the sign of temperamentGroomSynergy, trainers the
 * sign of trainerCompatibility (both the canonical matrices, not copies), riders
 * only the explicit trait rule (Fearful/Insecure vs Daring/Competitive).
 * Starting score: 0; 5 with People Trusting; 10 for a new rider with Adaptable
 * after a prior rider pair of 80 or more; max, never a sum.
 *
 * Pure rules, so no database here; the persistence and the paths that call these
 * rules are covered by the integration tests beside this file.
 */

import { describe, it, expect } from '@jest/globals';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  familiarityRules,
  staffPersonalityCompatibility,
  startingFamiliarityScore,
} from '../services/staffFamiliarityRules.mjs';
import { temperamentGroomSynergy } from '../services/temperamentService.mjs';
import { trainerCompatibility } from '../../../constants/trainerCompatibility.mjs';

const traits = (...names) => new Set(names);
const gain = input => dailyFamiliarityGain({ dayNumber: 30, horseTemperament: null, activeTraits: traits(), ...input });
const keys = result => result.breakdown.map(line => line.key);
const pointsTotal = result => result.breakdown.reduce((sum, line) => sum + line.points, 0);

describe('activeTraitSet: only revealed, switched-on traits count', () => {
  it('takes positive and negative traits and drops hidden and dormant ones', () => {
    const set = activeTraitSet({
      positive: ['affectionate', 'adaptable'],
      negative: ['insecure', 'aloof'],
      hidden: ['adaptable'],
      dormant: ['aloof'],
    });
    expect([...set].sort()).toEqual(['affectionate', 'insecure']);
  });

  it('reads a missing or malformed column as no traits', () => {
    expect(activeTraitSet(null).size).toBe(0);
    expect(activeTraitSet([]).size).toBe(0);
    expect(activeTraitSet({ positive: 'affectionate' }).size).toBe(0);
  });
});

describe('staff compatibility reuses the canonical matrices', () => {
  it('a groom uses the sign of temperamentGroomSynergy', () => {
    expect(temperamentGroomSynergy.Nervous.patient).toBeGreaterThan(0);
    expect(temperamentGroomSynergy.Nervous.strict).toBeLessThan(0);
    const groom = (temperament, personality) =>
      staffPersonalityCompatibility({
        kind: 'groom',
        staffPersonality: personality,
        horseTemperament: temperament,
        activeTraits: traits(),
      });
    expect(groom('Nervous', 'patient')).toBe(1);
    expect(groom('Nervous', 'strict')).toBe(-1);
    expect(groom('Nervous', 'energetic')).toBe(0);
    // Calm suits every canonical groom (the matrix's _any cell).
    expect(groom('Calm', 'strict')).toBe(1);
    expect(groom(null, 'patient')).toBe(0);
    expect(groom('Nervous', 'notAPersonality')).toBe(0);
  });

  it('every groom matrix cell maps to its sign', () => {
    for (const [temperament, row] of Object.entries(temperamentGroomSynergy)) {
      for (const personality of ['gentle', 'energetic', 'patient', 'strict']) {
        const cell = '_any' in row ? row._any : (row[personality] ?? 0);
        expect(
          staffPersonalityCompatibility({
            kind: 'groom',
            staffPersonality: personality,
            horseTemperament: temperament,
            activeTraits: traits(),
          }),
        ).toBe(Math.sign(cell));
      }
    }
  });

  it('a trainer uses the sign of the one trainerCompatibility matrix', () => {
    for (const [personality, row] of Object.entries(trainerCompatibility)) {
      for (const temperament of ['Nervous', 'Bold', 'Calm', 'Reactive', 'Lazy', 'Stubborn']) {
        expect(
          staffPersonalityCompatibility({
            kind: 'trainer',
            staffPersonality: personality,
            horseTemperament: temperament,
            activeTraits: traits(),
          }),
        ).toBe(Math.sign(row[temperament] ?? 0));
      }
    }
  });

  it('a trainer lookup never reads an inherited property', () => {
    expect(
      staffPersonalityCompatibility({
        kind: 'trainer',
        staffPersonality: 'constructor',
        horseTemperament: 'Nervous',
        activeTraits: traits(),
      }),
    ).toBe(0);
    expect(
      staffPersonalityCompatibility({
        kind: 'trainer',
        staffPersonality: 'competitive',
        horseTemperament: 'toString',
        activeTraits: traits(),
      }),
    ).toBe(0);
  });

  it('a rider has no general table: only Fearful or Insecure make Daring and Competitive clash', () => {
    const rider = (personality, active, temperament = 'Nervous') =>
      staffPersonalityCompatibility({
        kind: 'rider',
        staffPersonality: personality,
        horseTemperament: temperament,
        activeTraits: active,
      });
    for (const personality of ['daring', 'methodical', 'intuitive', 'competitive']) {
      for (const temperament of ['Nervous', 'Bold', 'Calm', 'Spirited']) {
        expect(rider(personality, traits(), temperament)).toBe(0);
      }
    }
    expect(rider('daring', traits('fearful'))).toBe(-1);
    expect(rider('competitive', traits('fearful'))).toBe(-1);
    expect(rider('daring', traits('insecure'))).toBe(-1);
    expect(rider('competitive', traits('insecure'))).toBe(-1);
    expect(rider('methodical', traits('fearful', 'insecure'))).toBe(0);
    expect(rider('intuitive', traits('insecure'))).toBe(0);
    // Never a positive rider match: nothing approved one.
    expect(rider('Daring', traits('fearful'))).toBe(-1);
  });
});

describe('daily familiarity gain, in the documented order', () => {
  it('base is +2 with no modifiers', () => {
    const result = gain({ kind: 'rider', staffPersonality: 'methodical' });
    expect(result.gain).toBe(2);
    expect(keys(result)).toEqual(['timeTogether']);
    expect(result.breakdown[0]).toEqual({ key: 'timeTogether', label: 'Time together', points: 2 });
  });

  it('Insecure makes the base +1 on active days 1-7 and +2 from day 8', () => {
    for (let day = 1; day <= 7; day += 1) {
      const early = gain({
        kind: 'trainer',
        staffPersonality: 'focused',
        activeTraits: traits('insecure'),
        dayNumber: day,
      });
      expect(early.gain).toBe(1);
      expect(keys(early)).toEqual(['timeTogether', 'insecureFirstDays']);
    }
    const dayEight = gain({
      kind: 'trainer',
      staffPersonality: 'focused',
      activeTraits: traits('insecure'),
      dayNumber: 8,
    });
    expect(dayEight.gain).toBe(2);
    expect(keys(dayEight)).toEqual(['timeTogether']);
  });

  it('personality adds +1 when it suits and -1 when it clashes', () => {
    const suits = gain({ kind: 'groom', staffPersonality: 'patient', horseTemperament: 'Nervous' });
    const clashes = gain({ kind: 'groom', staffPersonality: 'strict', horseTemperament: 'Nervous' });
    expect(suits.gain).toBe(3);
    expect(keys(suits)).toEqual(['timeTogether', 'personalityMatch']);
    expect(clashes.gain).toBe(1);
    expect(keys(clashes)).toEqual(['timeTogether', 'personalityClash']);
  });

  it('Affectionate adds +2', () => {
    const result = gain({
      kind: 'groom',
      staffPersonality: 'patient',
      horseTemperament: 'Nervous',
      activeTraits: traits('affectionate'),
    });
    expect(result.gain).toBe(5);
    expect(keys(result)).toEqual(['timeTogether', 'personalityMatch', 'affectionate']);
  });

  it('Adaptable cancels one point of a clash and never adds to a neutral or good match', () => {
    const clash = gain({
      kind: 'trainer',
      staffPersonality: 'competitive',
      horseTemperament: 'Nervous',
      activeTraits: traits('adaptable'),
    });
    expect(clash.gain).toBe(2);
    expect(keys(clash)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
    const match = gain({
      kind: 'trainer',
      staffPersonality: 'patient',
      horseTemperament: 'Nervous',
      activeTraits: traits('adaptable'),
    });
    expect(match.gain).toBe(3);
    expect(keys(match)).toEqual(['timeTogether', 'personalityMatch']);
    const neutral = gain({ kind: 'rider', staffPersonality: 'daring', activeTraits: traits('adaptable') });
    expect(neutral.gain).toBe(2);
  });

  it('Adaptable cancels the clash for each staff category', () => {
    const cases = [
      { kind: 'groom', staffPersonality: 'strict', horseTemperament: 'Nervous' },
      { kind: 'rider', staffPersonality: 'daring', extra: 'fearful' },
      { kind: 'trainer', staffPersonality: 'technical', horseTemperament: 'Reactive' },
    ];
    for (const { kind, staffPersonality, horseTemperament = null, extra } of cases) {
      const base = [extra].filter(Boolean);
      const without = gain({ kind, staffPersonality, horseTemperament, activeTraits: traits(...base) });
      const withAdaptable = gain({
        kind,
        staffPersonality,
        horseTemperament,
        activeTraits: traits(...base, 'adaptable'),
      });
      expect(withAdaptable.gain - without.gain).toBe(1);
    }
  });

  it('Resilient cancels clashes only from Strict grooms and Competitive riders or trainers', () => {
    const strictGroom = gain({
      kind: 'groom',
      staffPersonality: 'strict',
      horseTemperament: 'Nervous',
      activeTraits: traits('resilient'),
    });
    expect(strictGroom.gain).toBe(2);
    expect(keys(strictGroom)).toEqual(['timeTogether', 'personalityClash', 'resilient']);

    const competitiveRider = gain({
      kind: 'rider',
      staffPersonality: 'competitive',
      activeTraits: traits('fearful', 'resilient'),
    });
    expect(competitiveRider.gain).toBe(2);

    const competitiveTrainer = gain({
      kind: 'trainer',
      staffPersonality: 'competitive',
      horseTemperament: 'Nervous',
      activeTraits: traits('resilient'),
    });
    expect(competitiveTrainer.gain).toBe(2);

    // Not Strict / Competitive: the clash stands.
    const daringRider = gain({
      kind: 'rider',
      staffPersonality: 'daring',
      activeTraits: traits('fearful', 'resilient'),
    });
    expect(daringRider.gain).toBe(1);
    const technicalTrainer = gain({
      kind: 'trainer',
      staffPersonality: 'technical',
      horseTemperament: 'Reactive',
      activeTraits: traits('resilient'),
    });
    expect(technicalTrainer.gain).toBe(1);
  });

  it('Adaptable and Resilient together cancel a clash once, never into a bonus', () => {
    const result = gain({
      kind: 'groom',
      staffPersonality: 'strict',
      horseTemperament: 'Nervous',
      activeTraits: traits('adaptable', 'resilient'),
    });
    expect(result.gain).toBe(2);
    expect(keys(result)).toEqual(['timeTogether', 'personalityClash', 'adaptable']);
  });

  it('Aloof neutralizes good and bad personality fits but keeps the base and Affectionate', () => {
    const good = gain({
      kind: 'groom',
      staffPersonality: 'patient',
      horseTemperament: 'Nervous',
      activeTraits: traits('aloof'),
    });
    expect(good.gain).toBe(2);
    expect(keys(good)).toEqual(['timeTogether', 'personalityMatch', 'aloof']);
    const bad = gain({
      kind: 'groom',
      staffPersonality: 'strict',
      horseTemperament: 'Nervous',
      activeTraits: traits('aloof'),
    });
    expect(bad.gain).toBe(2);
    const neutral = gain({ kind: 'rider', staffPersonality: 'daring', activeTraits: traits('aloof') });
    expect(neutral.gain).toBe(2);
    expect(keys(neutral)).toEqual(['timeTogether']);
    const affectionate = gain({
      kind: 'groom',
      staffPersonality: 'patient',
      horseTemperament: 'Nervous',
      activeTraits: traits('aloof', 'affectionate'),
    });
    expect(affectionate.gain).toBe(4);
  });

  it('clamps the day to 0..5 and the breakdown always adds up to the gain', () => {
    // The highest the approved modifiers reach is 2 + 1 + 2 = 5 and the lowest is
    // 1 - 1 = 0, so the clamp is the documented backstop: prove it with every
    // combination and an out-of-range day number.
    const all = ['insecure', 'affectionate', 'adaptable', 'resilient', 'aloof', 'fearful'];
    const people = [
      { kind: 'groom', staffPersonality: 'patient', horseTemperament: 'Nervous' },
      { kind: 'groom', staffPersonality: 'strict', horseTemperament: 'Nervous' },
      { kind: 'rider', staffPersonality: 'competitive', horseTemperament: 'Bold' },
      { kind: 'trainer', staffPersonality: 'competitive', horseTemperament: 'Bold' },
      { kind: 'trainer', staffPersonality: 'competitive', horseTemperament: 'Nervous' },
    ];
    for (let mask = 0; mask < 2 ** all.length; mask += 1) {
      const active = traits(...all.filter((_, i) => mask & (1 << i)));
      for (const person of people) {
        for (const dayNumber of [1, 7, 8, 400]) {
          const result = gain({ ...person, activeTraits: active, dayNumber });
          expect(result.gain).toBeGreaterThanOrEqual(familiarityRules.dailyGainMin);
          expect(result.gain).toBeLessThanOrEqual(familiarityRules.dailyGainMax);
          expect(pointsTotal(result)).toBe(result.gain);
          expect(Number.isInteger(result.gain)).toBe(true);
        }
      }
    }
  });

  it('the breakdown names traits by their authored label, never the stored id', () => {
    const result = gain({
      kind: 'groom',
      staffPersonality: 'strict',
      horseTemperament: 'Nervous',
      activeTraits: traits('insecure', 'affectionate', 'adaptable'),
      dayNumber: 1,
    });
    for (const line of result.breakdown) {
      expect(typeof line.label).toBe('string');
      expect(line.label).not.toMatch(/^[a-z]+[A-Z]/);
    }
    expect(result.breakdown.find(line => line.key === 'affectionate').label).toBe('Affectionate');
    expect(result.breakdown.find(line => line.key === 'adaptable').label).toBe('Adaptable');
  });
});

describe('starting familiarity of a genuinely new pair', () => {
  it('is 0 by default', () => {
    expect(startingFamiliarityScore({ kind: 'groom', activeTraits: traits() })).toBe(0);
    expect(startingFamiliarityScore({ kind: 'rider', activeTraits: traits(), bestPriorRiderScore: 100 })).toBe(0);
  });

  it('is 5 with People Trusting, for every kind of staff', () => {
    for (const kind of ['groom', 'rider', 'trainer']) {
      expect(startingFamiliarityScore({ kind, activeTraits: traits('peopleTrusting') })).toBe(5);
    }
  });

  it('is 10 for a new rider with Adaptable after a prior rider pair of 80, not 79', () => {
    const adaptable = traits('adaptable');
    expect(startingFamiliarityScore({ kind: 'rider', activeTraits: adaptable, bestPriorRiderScore: 79 })).toBe(0);
    expect(startingFamiliarityScore({ kind: 'rider', activeTraits: adaptable, bestPriorRiderScore: 80 })).toBe(10);
    expect(startingFamiliarityScore({ kind: 'rider', activeTraits: adaptable })).toBe(0);
    // The Adaptable start is a rider rule only.
    for (const kind of ['groom', 'trainer']) {
      expect(startingFamiliarityScore({ kind, activeTraits: adaptable, bestPriorRiderScore: 100 })).toBe(0);
    }
  });

  it('People Trusting and Adaptable take the larger start, 10, never 15', () => {
    const both = traits('peopleTrusting', 'adaptable');
    expect(startingFamiliarityScore({ kind: 'rider', activeTraits: both, bestPriorRiderScore: 90 })).toBe(10);
    expect(startingFamiliarityScore({ kind: 'rider', activeTraits: both, bestPriorRiderScore: 10 })).toBe(5);
  });
});
