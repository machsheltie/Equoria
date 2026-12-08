/**
 * fearfulGentleCareSwitchOff.test.mjs (Equoria-04snf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): "Gentle or Patient
 * grooms can deactivate it before 3." Before age 3, a groomed day on which the groom who did
 * the care is Gentle or Patient is Fearful-deactivation evidence. From the third such day on,
 * each such day rolls the central 25% once: a win moves a revealed, active Fearful to dormant
 * (revealed and carried, never hidden or deleted). Grooming by a Strict or Energetic groom no
 * longer switches Fearful off. Nothing changes at or after age 3. Every other negative trait
 * keeps the general rule (any grooming switches it off, q116/q118).
 *
 * Pure tests of applyTraitDay and the shipped setting. The live path (real GroomInteraction
 * rows, real grooms, the guarded per-horse pass) is in
 * backend/__tests__/fearfulGentleCareSwitchOff.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { applyTraitDay, groomCareSwitchOffDay } from '../services/traitRevealEngine.mjs';
import { traitRevealSettings as settings } from '../config/traitRevealSettings.mjs';
import { groomPersonalityValues } from '../../../constants/schema.mjs';

const empty = () => ({ positive: [], negative: [], hidden: [], dormant: [] });
const activeFearful = () => ({ ...empty(), negative: ['fearful'] });
const rule = settings.groomCareSwitchOff.fearful;
const lastDayBefore3 = settings.lastDayOfLife;

/** A groomed day of life by a groom of `personality`; `careDays` counts qualifying days so far. */
const careDay = (personality, careDays, { dayOfLife = 10, groomedDays = 10 } = {}) => ({
  groomed: true,
  groomedDays,
  neglectedDays: 0,
  dayOfLife,
  activities: [],
  groomPersonalities: personality === null ? [] : [personality],
  careDays: { fearful: careDays },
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
  it('Fearful switches off only with Gentle or Patient grooms, before age 3', () => {
    // Equoria-r9t0h. OLD CONTRACT: Fearful was the only trait with a groom-care rule.
    // NEW RULING (Q-DESK-513 A, 2026-12-07): Insecure has the same Gentle/Patient rule
    // (insecureSwitchOff.test.mjs); Fearful's own rule is unchanged.
    // Equoria-y1tql. OLD CONTRACT: Fearful and Insecure were the only traits with a groom-care
    // rule. NEW RULING (Q-DESK-513 A, 2026-12-07): Skittish has one too, Patient only
    // (skittishPatientCareSwitchOff.test.mjs); Fearful's own rule is unchanged.
    expect(Object.keys(settings.groomCareSwitchOff)).toEqual(['fearful', 'insecure', 'skittish']);
    expect([...rule.groomPersonalities].sort()).toEqual(['gentle', 'patient']);
    for (const personality of rule.groomPersonalities) {
      expect(groomPersonalityValues).toContain(personality);
    }
    // Before age 3: the end of the reveal window, day 21 (the integration test checks it is
    // also the care schedule's last foal day).
    expect(rule.lastDayOfLife).toBe(settings.lastDayOfLife);
    expect(rule.lastDayOfLife).toBe(21);
    // Fearful is Common: its switch-off gate is three qualifying days, at the central 25%.
    expect(settings.traitRarity.fearful).toBe('common');
    expect(settings.switchOffDays.negative.common).toBe(3);
    expect(settings.dailyChance.common).toBe(0.25);
  });
});

describe('groomCareSwitchOffDay', () => {
  it('is a groomed day before age 3 whose groom is Gentle or Patient', () => {
    for (const personality of ['gentle', 'patient']) {
      expect(groomCareSwitchOffDay(rule, careDay(personality, 1))).toBe(true);
    }
    for (const personality of ['strict', 'energetic', null]) {
      expect(groomCareSwitchOffDay(rule, careDay(personality, 1))).toBe(false);
    }
  });

  it('never on a neglected day, after the last foal day, or on an unknown day of life', () => {
    expect(groomCareSwitchOffDay(rule, { ...careDay('gentle', 1), groomed: false })).toBe(false);
    expect(groomCareSwitchOffDay(rule, careDay('gentle', 1, { dayOfLife: lastDayBefore3 }))).toBe(true);
    expect(groomCareSwitchOffDay(rule, careDay('gentle', 1, { dayOfLife: lastDayBefore3 + 1 }))).toBe(false);
    expect(groomCareSwitchOffDay(rule, { ...careDay('gentle', 1), dayOfLife: undefined })).toBe(false);
    expect(groomCareSwitchOffDay(rule, { ...careDay('gentle', 1), groomPersonalities: undefined })).toBe(false);
  });

  it('a day with more than one groom row qualifies when any of them is Gentle or Patient', () => {
    expect(groomCareSwitchOffDay(rule, { ...careDay('strict', 1), groomPersonalities: ['strict', 'patient'] })).toBe(
      true,
    );
  });
});

describe('three qualifying days unlock the 25% daily roll', () => {
  it('the first and second qualifying days never roll', () => {
    for (const careDays of [1, 2]) {
      const rng = fixed(0);
      const result = applyTraitDay(activeFearful(), careDay('gentle', careDays), settings, rng);
      expect(result.changes).toEqual([]);
      expect(result.traits).toEqual(activeFearful());
      expect(rng.calls).toBe(0);
    }
  });

  it('the third qualifying day rolls once: a win moves Fearful to revealed + dormant', () => {
    for (const personality of ['gentle', 'patient']) {
      const rng = fixed(0.1);
      const result = applyTraitDay(activeFearful(), careDay(personality, 3), settings, rng);
      expect(rng.calls).toBe(1);
      expect(result.traits).toEqual({ ...empty(), dormant: ['fearful'] });
      expect(result.changes).toEqual([{ trait: 'fearful', change: 'switchedOff', polarity: 'negative' }]);
    }
  });

  it('the roll is the central 25%: just under wins, exactly 25% loses', () => {
    expect(applyTraitDay(activeFearful(), careDay('gentle', 3), settings, fixed(0.2499)).traits.dormant).toEqual([
      'fearful',
    ]);
    const lost = applyTraitDay(activeFearful(), careDay('gentle', 3), settings, fixed(0.25));
    expect(lost.changes).toEqual([]);
    expect(lost.traits).toEqual(activeFearful());
  });

  it('every later qualifying day rolls again', () => {
    for (const careDays of [4, 7, 15]) {
      expect(applyTraitDay(activeFearful(), careDay('patient', careDays), settings, fixed(0)).traits.dormant).toEqual([
        'fearful',
      ]);
    }
  });
});

describe('only Gentle or Patient grooming counts', () => {
  it('a Strict or Energetic groom never switches Fearful off, however many groomed days', () => {
    for (const personality of ['strict', 'energetic']) {
      // Even with three earlier Gentle days counted: today is not a qualifying day, so no roll.
      for (const careDays of [0, 3, 10]) {
        const rng = fixed(0);
        const result = applyTraitDay(
          activeFearful(),
          careDay(personality, careDays, { groomedDays: 20 }),
          settings,
          rng,
        );
        expect(result.changes).toEqual([]);
        expect(rng.calls).toBe(0);
      }
    }
  });

  it('a plain groomed day with no groom recorded does not switch Fearful off either', () => {
    const plain = { groomed: true, groomedDays: 12, neglectedDays: 0, dayOfLife: 12 };
    expect(applyTraitDay(activeFearful(), plain, settings, fixed(0)).changes).toEqual([]);
  });

  it('the general rule is unchanged for the other negative traits: any grooming switches them off', () => {
    // Equoria-r9t0h. OLD CONTRACT: Insecure was one of these, switched off by any grooming.
    // NEW RULING (Q-DESK-513 A, 2026-12-07): only Gentle or Patient grooming switches Insecure
    // off (insecureSwitchOff.test.mjs), so it leaves this list of general-rule traits.
    // Equoria-y1tql. OLD CONTRACT: Skittish was one of these too. NEW RULING (Q-DESK-513 A,
    // 2026-12-07): only Patient grooming switches Skittish off (skittishPatientCareSwitchOff
    // .test.mjs), so it leaves this list; Excitable still proves the general rule.
    for (const trait of ['excitable']) {
      const traits = { ...empty(), negative: [trait, 'fearful'] };
      const result = applyTraitDay(traits, careDay('strict', 0, { groomedDays: 3 }), settings, fixed(0));
      expect(result.changes).toEqual([{ trait, change: 'switchedOff', polarity: 'negative' }]);
      expect(result.traits.negative).toEqual(['fearful']);
    }
  });
});

describe('the age lock and the inert states', () => {
  it('no Fearful change after the last day before age 3', () => {
    const late = careDay('gentle', 10, { dayOfLife: lastDayBefore3 + 1 });
    expect(applyTraitDay(activeFearful(), late, settings, fixed(0)).changes).toEqual([]);
  });

  it('a hidden Fearful is never switched off or revealed by Gentle care: it stays hidden', () => {
    const traits = { ...empty(), hidden: ['fearful'] };
    const result = applyTraitDay(traits, careDay('gentle', 10), settings, fixed(0));
    expect(result.changes).toEqual([]);
    expect(result.traits).toEqual(traits);
  });

  it('a dormant Fearful stays dormant on a Gentle day: never hidden, never removed', () => {
    const traits = { ...empty(), dormant: ['fearful'] };
    const result = applyTraitDay(traits, careDay('gentle', 10), settings, fixed(0));
    expect(result.changes).toEqual([]);
    expect(result.traits).toEqual(traits);
  });

  it('a switched-off Fearful keeps the one carried copy and can come back by neglect (q116)', () => {
    const off = applyTraitDay(activeFearful(), careDay('gentle', 3), settings, fixed(0)).traits;
    expect(off).toEqual({ ...empty(), dormant: ['fearful'] });
    const neglected = { groomed: false, groomedDays: 0, neglectedDays: 3, dayOfLife: 12 };
    expect(applyTraitDay(off, neglected, settings, fixed(0)).traits).toEqual(activeFearful());
  });
});
