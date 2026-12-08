/**
 * insecureSwitchOff.test.mjs (Equoria-r9t0h)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): "Gentle or Patient
 * grooms can deactivate it before 3; Confident on the same horse can switch it off before 3."
 * The bead's design: before age 3, three days with a Gentle or Patient groom unlock the
 * standard 25% once-daily deactivation roll; if Confident is active on the horse before age 3,
 * conflict resolution makes Insecure revealed + dormant (never deleted, never hidden). At and
 * after age 3 nothing changes. A hidden or dormant Insecure is inert, and so is a hidden or
 * dormant Confident.
 *
 * Pure tests of applyTraitDay and the shipped settings. The live path (real GroomInteraction
 * rows, real grooms, the guarded per-horse pass) is in
 * backend/__tests__/insecureSwitchOff.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { applyTraitDay, groomCareSwitchOffDay } from '../services/traitRevealEngine.mjs';
import { traitRevealSettings as settings } from '../config/traitRevealSettings.mjs';
import { groomPersonalityValues } from '../../../constants/schema.mjs';

const empty = () => ({ positive: [], negative: [], hidden: [], dormant: [] });
const activeInsecure = () => ({ ...empty(), negative: ['insecure'] });
const lastDayBefore3 = settings.lastDayOfLife;

/** A groomed day of life by a groom of `personality`; `careDays` counts qualifying days so far. */
const careDay = (personality, careDays, { dayOfLife = 10, groomedDays = 10 } = {}) => ({
  groomed: true,
  groomedDays,
  neglectedDays: 0,
  dayOfLife,
  activities: [],
  groomPersonalities: personality === null ? [] : [personality],
  careDays: { insecure: careDays },
});

const neglectedDay = (neglectedDays, dayOfLife = 10) => ({
  groomed: false,
  groomedDays: 0,
  neglectedDays,
  dayOfLife,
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

describe('the shipped settings', () => {
  it('Insecure is canonical, Common and negative', () => {
    expect(settings.traitRarity.insecure).toBe('common');
    expect(settings.traitPolarity.insecure).toBe('negative');
    expect(settings.switchOffDays.negative.common).toBe(3);
    expect(settings.dailyChance.common).toBe(0.25);
  });

  it('Insecure switches off with care only by Gentle or Patient grooms, before age 3', () => {
    const rule = settings.groomCareSwitchOff.insecure;
    expect([...rule.groomPersonalities].sort()).toEqual(['gentle', 'patient']);
    for (const personality of rule.groomPersonalities) {
      expect(groomPersonalityValues).toContain(personality);
    }
    expect(rule.lastDayOfLife).toBe(settings.lastDayOfLife);
    expect(rule.lastDayOfLife).toBe(21);
  });

  it('an active Confident on the same horse switches Insecure off, before age 3', () => {
    expect(settings.activeTraitSwitchOff).toEqual({
      insecure: { byTrait: 'confident', lastDayOfLife: 21 },
    });
  });
});

describe('Gentle or Patient care: three qualifying days unlock the 25% daily roll', () => {
  const rule = settings.groomCareSwitchOff.insecure;

  it('a qualifying day is a groomed day before age 3 whose groom is Gentle or Patient', () => {
    for (const personality of ['gentle', 'patient']) {
      expect(groomCareSwitchOffDay(rule, careDay(personality, 1))).toBe(true);
    }
    for (const personality of ['strict', 'energetic', null]) {
      expect(groomCareSwitchOffDay(rule, careDay(personality, 1))).toBe(false);
    }
    expect(groomCareSwitchOffDay(rule, careDay('gentle', 1, { dayOfLife: lastDayBefore3 + 1 }))).toBe(false);
  });

  it('the first and second qualifying days never roll', () => {
    for (const careDays of [1, 2]) {
      const rng = fixed(0);
      const result = applyTraitDay(activeInsecure(), careDay('gentle', careDays), settings, rng);
      expect(result.changes).toEqual([]);
      expect(result.traits).toEqual(activeInsecure());
      expect(rng.calls).toBe(0);
    }
  });

  it('the third qualifying day rolls once: a win moves Insecure to revealed + dormant', () => {
    for (const personality of ['gentle', 'patient']) {
      const rng = fixed(0.1);
      const result = applyTraitDay(activeInsecure(), careDay(personality, 3), settings, rng);
      expect(rng.calls).toBe(1);
      expect(result.traits).toEqual({ ...empty(), dormant: ['insecure'] });
      expect(result.changes).toEqual([{ trait: 'insecure', change: 'switchedOff', polarity: 'negative' }]);
    }
  });

  it('the roll is the central 25%: just under wins, exactly 25% loses', () => {
    expect(applyTraitDay(activeInsecure(), careDay('gentle', 3), settings, fixed(0.2499)).traits.dormant).toEqual([
      'insecure',
    ]);
    const lost = applyTraitDay(activeInsecure(), careDay('gentle', 3), settings, fixed(0.25));
    expect(lost.changes).toEqual([]);
    expect(lost.traits).toEqual(activeInsecure());
  });

  it('a Strict or Energetic groom never switches Insecure off, however many groomed days', () => {
    for (const personality of ['strict', 'energetic']) {
      for (const careDays of [0, 3, 10]) {
        const rng = fixed(0);
        const result = applyTraitDay(
          activeInsecure(),
          careDay(personality, careDays, { groomedDays: 20 }),
          settings,
          rng,
        );
        expect(result.changes).toEqual([]);
        expect(rng.calls).toBe(0);
      }
    }
  });

  it('no Insecure change from care after the last day before age 3', () => {
    const late = careDay('gentle', 10, { dayOfLife: lastDayBefore3 + 1 });
    expect(applyTraitDay(activeInsecure(), late, settings, fixed(0)).changes).toEqual([]);
  });
});

describe('an active Confident switches an active Insecure off before age 3', () => {
  const both = () => ({ ...empty(), positive: ['confident'], negative: ['insecure'] });

  it('on any day of life up to the last day before 3, groomed or neglected, with no roll of its own', () => {
    for (const day of [
      careDay('strict', 0, { dayOfLife: 1, groomedDays: 1 }),
      careDay('energetic', 0, { dayOfLife: lastDayBefore3, groomedDays: 2 }),
      neglectedDay(1, 1),
      neglectedDay(2, 15),
    ]) {
      const rng = fixed(0.99);
      const result = applyTraitDay(both(), day, settings, rng);
      expect(result.traits).toEqual({ ...empty(), positive: ['confident'], dormant: ['insecure'] });
      expect(result.changes).toEqual([{ trait: 'insecure', change: 'switchedOff', polarity: 'negative' }]);
      expect(rng.calls).toBe(0);
    }
  });

  it('a Confident revealed today switches Insecure off the same day', () => {
    const traits = { ...empty(), hidden: ['confident'], negative: ['insecure'] };
    // Third Strict-groomed day: Confident (Common) reveals; Strict care is no Insecure evidence.
    const result = applyTraitDay(traits, careDay('strict', 0, { groomedDays: 3 }), settings, fixed(0));
    expect(result.traits).toEqual({ ...empty(), positive: ['confident'], dormant: ['insecure'] });
    expect(result.changes).toEqual([
      { trait: 'confident', change: 'revealed', polarity: 'positive' },
      { trait: 'insecure', change: 'switchedOff', polarity: 'negative' },
    ]);
  });

  it('a dormant Insecure cannot turn back on while Confident is active before 3', () => {
    const traits = { ...empty(), positive: ['confident'], dormant: ['insecure'] };
    // The third neglected day rolls twice: first to turn the dormant Insecure back on, then to
    // switch the active Confident off (both Common, gate 3). When every roll wins, Confident
    // ends the day switched off, so nothing holds Insecure back.
    const rng = () => 0; // every roll wins
    const result = applyTraitDay(traits, neglectedDay(3, 12), settings, rng);
    // Confident switched off on this neglected day, so nothing held Insecure back.
    expect(result.traits.dormant).toEqual(['confident']);
    expect(result.traits.negative).toEqual(['insecure']);

    // With Confident still active at the end of the day, Insecure stays dormant: the
    // reactivation is undone and no change is reported for it.
    let call = 0;
    const insecureWinsConfidentLoses = () => (call++ === 0 ? 0 : 0.99);
    const held = applyTraitDay(traits, neglectedDay(3, 12), settings, insecureWinsConfidentLoses);
    expect(held.traits).toEqual({ ...empty(), positive: ['confident'], dormant: ['insecure'] });
    expect(held.changes).toEqual([]);
  });

  it('a hidden Insecure revealed by neglect while Confident is active becomes revealed + dormant', () => {
    const traits = { ...empty(), positive: ['confident'], hidden: ['insecure'] };
    let call = 0;
    const insecureWinsConfidentLoses = () => (call++ === 0 ? 0 : 0.99);
    const result = applyTraitDay(traits, neglectedDay(3, 12), settings, insecureWinsConfidentLoses);
    expect(result.traits).toEqual({ ...empty(), positive: ['confident'], dormant: ['insecure'] });
    expect(result.changes).toEqual([
      { trait: 'insecure', change: 'revealed', polarity: 'negative' },
      { trait: 'insecure', change: 'switchedOff', polarity: 'negative' },
    ]);
  });

  it('a hidden or dormant Confident switches nothing off', () => {
    for (const traits of [
      { ...empty(), hidden: ['confident'], negative: ['insecure'] },
      { ...empty(), dormant: ['confident'], negative: ['insecure'] },
    ]) {
      const result = applyTraitDay(traits, careDay('strict', 0, { groomedDays: 1 }), settings, fixed(0.99));
      expect(result.changes).toEqual([]);
      expect(result.traits).toEqual(traits);
    }
  });

  it('a hidden Insecure stays hidden and a dormant one stays dormant beside an active Confident', () => {
    for (const traits of [
      { ...empty(), positive: ['confident'], hidden: ['insecure'] },
      { ...empty(), positive: ['confident'], dormant: ['insecure'] },
    ]) {
      const result = applyTraitDay(traits, careDay('gentle', 5, { groomedDays: 5 }), settings, fixed(0.99));
      expect(result.changes).toEqual([]);
      expect(result.traits).toEqual(traits);
    }
  });

  it('the age lock: after the last day before 3 both stay active', () => {
    const late = careDay('strict', 0, { dayOfLife: lastDayBefore3 + 1, groomedDays: 1 });
    const result = applyTraitDay(both(), late, settings, fixed(0.99));
    expect(result.changes).toEqual([]);
    expect(result.traits).toEqual(both());
    // An unknown day of life is not "before 3" either.
    const unknown = { groomed: true, groomedDays: 1, neglectedDays: 0 };
    expect(applyTraitDay(both(), unknown, settings, fixed(0.99)).changes).toEqual([]);
  });

  it('it only ever moves Insecure: Confident and every other trait are untouched', () => {
    const traits = { ...empty(), positive: ['confident', 'brave'], negative: ['insecure', 'fearful'] };
    const result = applyTraitDay(traits, careDay('strict', 0, { groomedDays: 1 }), settings, fixed(0.99));
    expect(result.traits).toEqual({
      ...empty(),
      positive: ['confident', 'brave'],
      negative: ['fearful'],
      dormant: ['insecure'],
    });
  });
});
