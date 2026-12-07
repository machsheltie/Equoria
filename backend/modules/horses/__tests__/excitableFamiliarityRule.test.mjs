/**
 * Equoria-p0jtz: Excitable in the shared horse–staff familiarity rules (owner ruling
 * 2026-12-07, Q-DESK-444): an active Excitable horse finds an Energetic groom
 * incompatible, -1 a day; every other groom personality, and every rider and trainer,
 * gets nothing from it. Hidden or dormant Excitable is inert.
 *
 * The -1 is an incompatible staff pairing, so the owner's existing order applies to it
 * as to any personality clash (Q-DESK-445): Adaptable cancels one point of it and Aloof
 * neutralizes every staff-personality modifier. Resilient cancels only Strict grooms.
 *
 * Pure rules; the real-database path is excitableGroomFamiliarity.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  excitableFamiliarityRule,
  excitableGroomPoints,
} from '../services/staffFamiliarityRules.mjs';
import { getTemperamentGroomSynergy } from '../services/temperamentService.mjs';
import { groomPersonalityValues, horseTemperamentValues } from '../../../constants/schema.mjs';

const traits = (...names) => new Set(names);
const gain = input =>
  dailyFamiliarityGain({ dayNumber: 30, horseTemperament: 'Independent', activeTraits: traits(), ...input });
const keys = result => result.breakdown.map(line => line.key);
const pointsTotal = result => result.breakdown.reduce((sum, line) => sum + line.points, 0);

describe('the rule is the owner number, on a canonical groom personality', () => {
  it('is -1 for Excitable with Energetic', () => {
    expect(excitableFamiliarityRule).toEqual({ trait: 'excitable', groomPersonality: 'energetic', points: -1 });
    expect(groomPersonalityValues).toContain(excitableFamiliarityRule.groomPersonality);
  });
});

describe('an active Excitable horse and an Energetic groom', () => {
  it('gains 1 (base 2, Excitable -1) where the temperament is neutral', () => {
    const result = gain({ kind: 'groom', staffPersonality: 'energetic', activeTraits: traits('excitable') });
    expect(result.gain).toBe(1);
    expect(result.breakdown).toEqual([
      { key: 'timeTogether', label: 'Time together', points: 2 },
      { key: 'excitable', label: 'Excitable', points: -1 },
    ]);
    expect(pointsTotal(result)).toBe(result.gain);
  });

  it('reads the stored personality case-insensitively, as the groom matrix does', () => {
    const result = gain({ kind: 'groom', staffPersonality: ' Energetic ', activeTraits: traits('excitable') });
    expect(result.gain).toBe(1);
  });

  it('offsets a good temperament fit: a Spirited horse gains 2, not 3', () => {
    const result = gain({
      kind: 'groom',
      staffPersonality: 'energetic',
      horseTemperament: 'Spirited',
      activeTraits: traits('excitable'),
    });
    expect(keys(result)).toEqual(['timeTogether', 'personalityMatch', 'excitable']);
    expect(result.gain).toBe(2);
  });

  it('applies once beside Affectionate: 2 - 1 + 2 = 3', () => {
    const result = gain({
      kind: 'groom',
      staffPersonality: 'energetic',
      activeTraits: traits('excitable', 'affectionate'),
    });
    expect(keys(result)).toEqual(['timeTogether', 'excitable', 'affectionate']);
    expect(result.gain).toBe(3);
  });

  it('Adaptable cancels one point of the clash; Aloof neutralizes it; Resilient does not (Strict only)', () => {
    const adaptable = gain({
      kind: 'groom',
      staffPersonality: 'energetic',
      activeTraits: traits('excitable', 'adaptable'),
    });
    expect(keys(adaptable)).toEqual(['timeTogether', 'excitable', 'adaptable']);
    expect(adaptable.gain).toBe(2);
    const aloof = gain({ kind: 'groom', staffPersonality: 'energetic', activeTraits: traits('excitable', 'aloof') });
    expect(keys(aloof)).toEqual(['timeTogether', 'excitable', 'aloof']);
    expect(aloof.gain).toBe(2);
    const resilient = gain({
      kind: 'groom',
      staffPersonality: 'energetic',
      activeTraits: traits('excitable', 'resilient'),
    });
    expect(keys(resilient)).toEqual(['timeTogether', 'excitable']);
    expect(resilient.gain).toBe(1);
  });

  it('with Insecure in its first week the day is clamped at 0, never negative', () => {
    const result = dailyFamiliarityGain({
      kind: 'groom',
      staffPersonality: 'energetic',
      horseTemperament: 'Independent',
      activeTraits: traits('excitable', 'insecure'),
      dayNumber: 1,
    });
    // 2 - 1 (Insecure first days) - 1 (Excitable) = 0
    expect(result.gain).toBe(0);
    expect(keys(result)).toEqual(['timeTogether', 'insecureFirstDays', 'excitable']);
  });
});

describe('nothing from Excitable anywhere else', () => {
  it('Gentle, Patient and Strict grooms: the same day as a horse without Excitable', () => {
    for (const personality of ['gentle', 'patient', 'strict']) {
      for (const temperament of ['Independent', 'Nervous', 'Calm']) {
        const lively = gain({
          kind: 'groom',
          staffPersonality: personality,
          horseTemperament: temperament,
          activeTraits: traits('excitable'),
        });
        const plain = gain({ kind: 'groom', staffPersonality: personality, horseTemperament: temperament });
        expect(lively).toEqual(plain);
        expect(
          excitableGroomPoints({ kind: 'groom', staffPersonality: personality, activeTraits: traits('excitable') }),
        ).toBe(0);
      }
    }
  });

  it('riders and trainers, whatever their personality, are never touched by Excitable', () => {
    for (const kind of ['rider', 'trainer']) {
      for (const personality of ['energetic', 'daring', 'competitive', 'methodical', 'intuitive', 'patient']) {
        expect(excitableGroomPoints({ kind, staffPersonality: personality, activeTraits: traits('excitable') })).toBe(
          0,
        );
        const lively = gain({ kind, staffPersonality: personality, activeTraits: traits('excitable') });
        const plain = gain({ kind, staffPersonality: personality });
        expect(lively).toEqual(plain);
      }
    }
  });

  it('a hidden or dormant Excitable never reaches the rule', () => {
    for (const modifiers of [
      { positive: [], negative: [], hidden: ['excitable'] },
      { positive: [], negative: [], dormant: ['excitable'] },
      { positive: [], negative: ['excitable'], hidden: ['excitable'] },
    ]) {
      const activeTraits = activeTraitSet(modifiers);
      expect(activeTraits.has('excitable')).toBe(false);
      expect(gain({ kind: 'groom', staffPersonality: 'energetic', activeTraits }).gain).toBe(2);
    }
  });
});

/**
 * Equoria-40uae.3: Adaptable and Aloof beside Excitable with an Energetic groom, as built
 * (owner rulings 2026-12-07):
 *   - Q-DESK-506 A: Adaptable helps only when the day's personality points actually end as
 *     a clash. Excitable's -1 is added to the temperament fit first, so on the six
 *     temperaments that suit an Energetic groom (+1) the points net 0 and Adaptable adds
 *     nothing (the day is 2, not 3). On the six neutral temperaments the -1 is a clash and
 *     Adaptable cancels it (the day is 2, not 1).
 *   - Q-DESK-507 A: Aloof also cancels Excitable's -1 with an Energetic groom, so that
 *     horse gains 2 a day, whatever its temperament.
 */
describe('Adaptable and Aloof beside Excitable with an Energetic groom (Equoria-40uae.3; Q-DESK-506 A, Q-DESK-507 A)', () => {
  const suitsEnergetic = ['Spirited', 'Calm', 'Bold', 'Steady', 'Driven', 'Lazy'];
  const neutralWithEnergetic = ['Nervous', 'Willing', 'Independent', 'Reactive', 'Stubborn', 'Aggressive'];
  const energeticDay = (horseTemperament, ...names) =>
    gain({ kind: 'groom', staffPersonality: 'energetic', horseTemperament, activeTraits: traits(...names) });

  it('the groom matrix splits the 12 temperaments into six that suit an Energetic groom and six neutral, none clashing', () => {
    expect([...suitsEnergetic, ...neutralWithEnergetic].sort()).toEqual([...horseTemperamentValues].sort());
    for (const temperament of suitsEnergetic) {
      expect(getTemperamentGroomSynergy(temperament, 'energetic')).toBeGreaterThan(0);
    }
    for (const temperament of neutralWithEnergetic) {
      expect(getTemperamentGroomSynergy(temperament, 'energetic')).toBe(0);
    }
  });

  it('control: Excitable alone gains 2 on a suiting temperament (2 + 1 - 1) and 1 on a neutral one (2 - 1)', () => {
    for (const temperament of suitsEnergetic) {
      const result = energeticDay(temperament, 'excitable');
      expect(keys(result)).toEqual(['timeTogether', 'personalityMatch', 'excitable']);
      expect(result.gain).toBe(2);
    }
    for (const temperament of neutralWithEnergetic) {
      const result = energeticDay(temperament, 'excitable');
      expect(keys(result)).toEqual(['timeTogether', 'excitable']);
      expect(result.gain).toBe(1);
    }
  });

  it('Q-DESK-506 A: on a temperament that suits an Energetic groom the day is no clash, so Adaptable adds nothing (2, not 3)', () => {
    for (const temperament of suitsEnergetic) {
      const result = energeticDay(temperament, 'excitable', 'adaptable');
      expect(result.breakdown).toEqual([
        { key: 'timeTogether', label: 'Time together', points: 2 },
        { key: 'personalityMatch', label: 'Personalities suit each other', points: 1 },
        { key: 'excitable', label: 'Excitable', points: -1 },
      ]);
      expect(result.gain).toBe(2);
      expect(result).toEqual(energeticDay(temperament, 'excitable'));
    }
  });

  it('Q-DESK-506 A: on a neutral temperament the -1 is a clash, and Adaptable cancels it (2, not 1)', () => {
    for (const temperament of neutralWithEnergetic) {
      const result = energeticDay(temperament, 'excitable', 'adaptable');
      expect(result.breakdown).toEqual([
        { key: 'timeTogether', label: 'Time together', points: 2 },
        { key: 'excitable', label: 'Excitable', points: -1 },
        { key: 'adaptable', label: 'Adaptable', points: 1 },
      ]);
      expect(result.gain).toBe(2);
      expect(pointsTotal(result)).toBe(result.gain);
    }
  });

  it('Q-DESK-507 A: Aloof cancels the Excitable -1, so the horse gains 2 a day on every temperament', () => {
    for (const temperament of neutralWithEnergetic) {
      const result = energeticDay(temperament, 'excitable', 'aloof');
      expect(result.breakdown).toEqual([
        { key: 'timeTogether', label: 'Time together', points: 2 },
        { key: 'excitable', label: 'Excitable', points: -1 },
        { key: 'aloof', label: 'Aloof', points: 1 },
      ]);
      expect(result.gain).toBe(2);
    }
    // A suiting temperament's +1 already offsets the -1: Aloof has nothing left to cancel.
    for (const temperament of suitsEnergetic) {
      const result = energeticDay(temperament, 'excitable', 'aloof');
      expect(keys(result)).toEqual(['timeTogether', 'personalityMatch', 'excitable']);
      expect(result.gain).toBe(2);
    }
  });
});
