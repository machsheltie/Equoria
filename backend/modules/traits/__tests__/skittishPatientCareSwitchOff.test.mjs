/**
 * skittishPatientCareSwitchOff.test.mjs (Equoria-y1tql)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): "Patient grooms can
 * deactivate it before 3." The same shape as Fearful's groom-care rule (Equoria-04snf), with
 * Patient as the only qualifying personality: before age 3, a groomed day on which the groom
 * who did the care is Patient is Skittish-deactivation evidence. From the third such day on,
 * each such day rolls the central 25% once: a win moves a revealed, active Skittish to dormant
 * (revealed and carried, never hidden or deleted). Gentle, Strict or Energetic grooming no
 * longer switches Skittish off. Nothing changes at or after age 3. No stress anywhere.
 *
 * Pure tests of applyTraitDay and the shipped setting. The live path (real GroomInteraction
 * rows, real grooms, the guarded per-horse pass) is in
 * backend/__tests__/skittishPatientCareSwitchOff.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { applyTraitDay, groomCareSwitchOffDay } from '../services/traitRevealEngine.mjs';
import { traitRevealSettings as settings } from '../config/traitRevealSettings.mjs';
import { groomPersonalityValues } from '../../../constants/schema.mjs';

const empty = () => ({ positive: [], negative: [], hidden: [], dormant: [] });
const activeSkittish = () => ({ ...empty(), negative: ['skittish'] });
const rule = settings.groomCareSwitchOff.skittish;
const lastDayBefore3 = settings.lastDayOfLife;

/** A groomed day of life by a groom of `personality`; `careDays` counts qualifying days so far. */
const careDay = (personality, careDays, { dayOfLife = 10, groomedDays = 10 } = {}) => ({
  groomed: true,
  groomedDays,
  neglectedDays: 0,
  dayOfLife,
  activities: [],
  groomPersonalities: personality === null ? [] : [personality],
  careDays: { skittish: careDays },
});

/** An rng that records how often it is called and always returns `value`. */
const fixed = value => {
  const rng = () => {
    rng.calls += 1;
    return value;
  };
  rng.calls = 0;
  return rng;
};

describe('the shipped setting', () => {
  it('Skittish switches off only with Patient grooms, before age 3, as a Common trait', () => {
    expect(rule).toBeDefined();
    expect([...rule.groomPersonalities]).toEqual(['patient']);
    for (const personality of rule.groomPersonalities) {
      expect(groomPersonalityValues).toContain(personality);
    }
    expect(rule.lastDayOfLife).toBe(settings.lastDayOfLife);
    expect(settings.traitRarity.skittish).toBe('common');
    expect(settings.traitPolarity.skittish).toBe('negative');
    expect(settings.switchOffDays.negative.common).toBe(3);
    expect(settings.dailyChance.common).toBe(0.25);
  });
});

describe('groomCareSwitchOffDay', () => {
  it('is a groomed day before age 3 whose groom is Patient, and no other personality', () => {
    expect(groomCareSwitchOffDay(rule, careDay('patient', 1))).toBe(true);
    for (const personality of ['gentle', 'strict', 'energetic', null]) {
      expect(groomCareSwitchOffDay(rule, careDay(personality, 1))).toBe(false);
    }
  });

  it('never on a neglected day or after the last day before age 3', () => {
    expect(groomCareSwitchOffDay(rule, { ...careDay('patient', 1), groomed: false })).toBe(false);
    expect(groomCareSwitchOffDay(rule, careDay('patient', 1, { dayOfLife: lastDayBefore3 }))).toBe(true);
    expect(groomCareSwitchOffDay(rule, careDay('patient', 1, { dayOfLife: lastDayBefore3 + 1 }))).toBe(false);
  });
});

describe('three Patient days unlock the 25% daily roll', () => {
  it('the first and second Patient days never roll', () => {
    for (const careDays of [1, 2]) {
      const rng = fixed(0);
      const result = applyTraitDay(activeSkittish(), careDay('patient', careDays), settings, rng);
      expect(result.changes).toEqual([]);
      expect(rng.calls).toBe(0);
    }
  });

  it('the third Patient day rolls once: just under 25% moves Skittish to revealed + dormant', () => {
    const rng = fixed(0.2499);
    const result = applyTraitDay(activeSkittish(), careDay('patient', 3), settings, rng);
    expect(rng.calls).toBe(1);
    expect(result.traits).toEqual({ ...empty(), dormant: ['skittish'] });
    expect(result.changes).toEqual([{ trait: 'skittish', change: 'switchedOff', polarity: 'negative' }]);
  });

  it('exactly 25% loses; a later Patient day rolls again', () => {
    const lost = applyTraitDay(activeSkittish(), careDay('patient', 3), settings, fixed(0.25));
    expect(lost.changes).toEqual([]);
    expect(lost.traits).toEqual(activeSkittish());
    expect(applyTraitDay(activeSkittish(), careDay('patient', 4), settings, fixed(0)).traits.dormant).toEqual([
      'skittish',
    ]);
  });
});

describe('only Patient grooming counts', () => {
  it('a Gentle, Strict or Energetic groom never switches Skittish off', () => {
    for (const personality of ['gentle', 'strict', 'energetic']) {
      for (const careDays of [0, 3, 10]) {
        const rng = fixed(0);
        const result = applyTraitDay(
          activeSkittish(),
          careDay(personality, careDays, { groomedDays: 20 }),
          settings,
          rng,
        );
        expect(result.changes).toEqual([]);
        expect(rng.calls).toBe(0);
      }
    }
  });

  it('Gentle care still switches Fearful off on the same day, but not Skittish', () => {
    const traits = { ...empty(), negative: ['fearful', 'skittish'] };
    const day = { ...careDay('gentle', 3), careDays: { fearful: 3, skittish: 0 } };
    const result = applyTraitDay(traits, day, settings, fixed(0));
    expect(result.changes).toEqual([{ trait: 'fearful', change: 'switchedOff', polarity: 'negative' }]);
    expect(result.traits).toEqual({ ...empty(), negative: ['skittish'], dormant: ['fearful'] });
  });
});

describe('the age lock and the inert states', () => {
  it('no Skittish change after the last day before age 3', () => {
    const late = careDay('patient', 10, { dayOfLife: lastDayBefore3 + 1 });
    expect(applyTraitDay(activeSkittish(), late, settings, fixed(0)).changes).toEqual([]);
  });

  it('a hidden Skittish stays hidden on a Patient day', () => {
    const traits = { ...empty(), hidden: ['skittish'] };
    const result = applyTraitDay(traits, careDay('patient', 10), settings, fixed(0));
    expect(result.changes).toEqual([]);
    expect(result.traits).toEqual(traits);
  });

  it('a dormant Skittish stays dormant: never hidden, never removed', () => {
    const traits = { ...empty(), dormant: ['skittish'] };
    const result = applyTraitDay(traits, careDay('patient', 10), settings, fixed(0));
    expect(result.changes).toEqual([]);
    expect(result.traits).toEqual(traits);
  });

  it('a switched-off Skittish keeps the one carried copy and can come back by neglect (q116)', () => {
    const off = applyTraitDay(activeSkittish(), careDay('patient', 3), settings, fixed(0)).traits;
    expect(off).toEqual({ ...empty(), dormant: ['skittish'] });
    const neglected = { groomed: false, groomedDays: 0, neglectedDays: 3, dayOfLife: 12 };
    expect(applyTraitDay(off, neglected, settings, fixed(0)).traits).toEqual(activeSkittish());
  });
});
