/**
 * Curious — an exploration day lifts one other reveal roll from 25% to 35%
 * (Equoria-1cyrl, owner ruling 2026-12-07, Q-DESK-444).
 *
 * The ruling: on a development day before age 3 when the horse completes
 * Environment Exploration or Showground Exposure, active Curious raises the
 * reveal (or reactivation) roll for ONE other eligible carried positive trait
 * from 25% to 35%. It cannot reveal itself, create a trait, bypass a rarity
 * gate, grant an extra roll, or act at or after age 3. Negative traits get
 * nothing. Hidden or dormant Curious is inert.
 *
 * Pure tests of applyTraitDay with the shipped settings. Rolls come from fixed
 * values, so every boundary is exact: 0.30 wins only at 35%, 0.25 loses at 25%,
 * 0.35 loses at 35%.
 */

import { describe, it, expect } from '@jest/globals';
import { applyTraitDay } from '../services/traitRevealEngine.mjs';
import { traitRevealSettings as settings } from '../config/traitRevealSettings.mjs';

const fixed = value => () => value;
const always = fixed(0);
const empty = () => ({ positive: [], negative: [], hidden: [], dormant: [] });
const day = ({ groomedDays = 3, dayOfLife = 5, activities = [] } = {}) => ({
  groomed: true,
  groomedDays,
  neglectedDays: dayOfLife - groomedDays,
  dayOfLife,
  activities,
});
const exploration = { activities: ['environmentExploration'] };
const showground = { activities: ['showgroundExposure'] };
const revealed = (traits, d, rng) => applyTraitDay(traits, d, settings, rng).changes.map(c => c.trait);

describe('Curious settings', () => {
  it('names the two approved activities, a 35% roll and the last day before age 3', () => {
    expect(settings.curiousBoost).toEqual({
      trait: 'curious',
      activities: ['environmentExploration', 'showgroundExposure'],
      chance: 0.35,
      lastDayOfLife: 21,
    });
  });
});

describe('Curious — an approved activity lifts one other positive roll to 35%', () => {
  const traits = { ...empty(), positive: ['curious'], hidden: ['brave'] };

  it('Environment Exploration: a 0.30 roll reveals the trait', () => {
    expect(revealed(traits, day(exploration), fixed(0.3))).toEqual(['brave']);
  });

  it('Showground Exposure: a 0.30 roll reveals the trait', () => {
    expect(revealed(traits, day(showground), fixed(0.3))).toEqual(['brave']);
  });

  it('the boosted roll wins below 0.35 and loses at 0.35', () => {
    expect(revealed(traits, day(exploration), fixed(0.3499))).toEqual(['brave']);
    expect(revealed(traits, day(exploration), fixed(0.35))).toEqual([]);
  });

  it('with no activity the roll stays 25%: 0.2499 wins, 0.25 and 0.30 lose', () => {
    expect(revealed(traits, day(), fixed(0.2499))).toEqual(['brave']);
    expect(revealed(traits, day(), fixed(0.25))).toEqual([]);
    expect(revealed(traits, day(), fixed(0.3))).toEqual([]);
  });

  it('an unapproved activity leaves the roll at 25%', () => {
    for (const activity of ['trustBuilding', 'confidenceWalk', 'groomHorse', 'EnvironmentExploration']) {
      expect(revealed(traits, day({ activities: [activity] }), fixed(0.3))).toEqual([]);
    }
  });

  it('a dormant positive trait reactivates at 35% too', () => {
    const dormant = { ...empty(), positive: ['curious'], dormant: ['brave'] };
    const { changes } = applyTraitDay(dormant, day(exploration), settings, fixed(0.3));
    expect(changes).toEqual([{ trait: 'brave', change: 'reactivated', polarity: 'positive' }]);
  });
});

describe('Curious — exactly one trait, chosen by the normal order', () => {
  it('lifts only the first eligible trait; the others keep 25%', () => {
    const traits = { ...empty(), positive: ['curious'], hidden: ['confident', 'brave', 'affectionate'] };
    expect(revealed(traits, day(exploration), fixed(0.3))).toEqual(['affectionate']);
  });

  it('never grants an extra roll: a boosted day draws as many rolls as a plain day', () => {
    const counting = () => {
      let calls = 0;
      const rng = () => {
        calls++;
        return 0.9;
      };
      return { rng, calls: () => calls };
    };
    const traits = { ...empty(), positive: ['curious'], hidden: ['brave', 'confident'], negative: ['fearful'] };
    const plain = counting();
    applyTraitDay(traits, day(), settings, plain.rng);
    const boosted = counting();
    applyTraitDay(traits, day(exploration), settings, boosted.rng);
    expect(boosted.calls()).toBe(plain.calls());
  });

  it('skips a trait whose rarity gate is still closed and lifts the next eligible one', () => {
    // adaptable is uncommon: its gate opens on the sixth groomed day.
    const traits = { ...empty(), positive: ['curious'], hidden: ['adaptable', 'confident'] };
    expect(revealed(traits, day({ groomedDays: 3, ...exploration }), fixed(0.3))).toEqual(['confident']);
  });

  it('never bypasses a rarity gate', () => {
    const traits = { ...empty(), positive: ['curious'], hidden: ['adaptable', 'heart'] };
    expect(revealed(traits, day({ groomedDays: 5, ...exploration }), always)).toEqual([]);
  });
});

describe('Curious — what it can never do', () => {
  it('never targets itself: hidden Curious is not lifted and is inert', () => {
    const traits = { ...empty(), hidden: ['brave', 'curious'] };
    expect(revealed(traits, day(exploration), fixed(0.3))).toEqual([]);
  });

  it('dormant Curious is inert', () => {
    const traits = { ...empty(), dormant: ['curious'], hidden: ['brave'] };
    expect(revealed(traits, day(exploration), fixed(0.3))).toEqual([]);
  });

  it('Curious revealed today does not lift a roll the same day', () => {
    // Rolls 0.2 (curious reveals at 25%), then 0.3 for the next trait.
    const rolls = [0.2, 0.3];
    const rng = () => rolls.shift() ?? 0.9;
    const traits = { ...empty(), hidden: ['curious', 'eagerLearner'] };
    // eagerLearner is uncommon; open its gate too.
    const result = applyTraitDay(traits, day({ groomedDays: 6, ...exploration }), settings, rng);
    expect(result.changes.map(c => c.trait)).toEqual(['curious']);
  });

  it('never creates a trait the horse does not carry', () => {
    const traits = { ...empty(), positive: ['curious'] };
    const result = applyTraitDay(traits, day({ groomedDays: 20, ...exploration }), settings, always);
    expect(result.changes).toEqual([]);
    expect(result.traits).toEqual(traits);
  });

  // Old contract: Fearful stood in as a Common negative that any groomed day switches off.
  // Owner ruling 2026-12-07 (Q-DESK-513 A, Equoria-04snf): only Gentle or Patient grooming
  // switches Fearful off, so Excitable (Common, negative, general rule) stands in instead.
  it('gives negative traits nothing: an active negative still switches off only at 25%', () => {
    const traits = { ...empty(), positive: ['curious'], negative: ['excitable'] };
    expect(revealed(traits, day(exploration), fixed(0.3))).toEqual([]);
    expect(revealed(traits, day(exploration), fixed(0.2))).toEqual(['excitable']);
  });

  it('a hidden negative is never lifted, and only positives are chosen', () => {
    const traits = { ...empty(), positive: ['curious'], hidden: ['aloof', 'brave'] };
    expect(revealed(traits, day(exploration), fixed(0.3))).toEqual(['brave']);
  });

  it('does nothing at or after age 3 (day of life 22 on)', () => {
    const traits = { ...empty(), positive: ['curious'], hidden: ['brave'] };
    expect(revealed(traits, day({ dayOfLife: 21, ...exploration }), fixed(0.3))).toEqual(['brave']);
    expect(revealed(traits, day({ dayOfLife: 22, ...exploration }), fixed(0.3))).toEqual([]);
  });

  it('does nothing when the day of life is unknown', () => {
    const traits = { ...empty(), positive: ['curious'], hidden: ['brave'] };
    const unknown = { groomed: true, groomedDays: 3, neglectedDays: 0, activities: ['environmentExploration'] };
    expect(applyTraitDay(traits, unknown, settings, fixed(0.3)).changes).toEqual([]);
  });

  it('a neglected day is never lifted, whatever it claims', () => {
    const traits = { ...empty(), positive: ['curious'], hidden: ['brave', 'fearful'] };
    const neglected = { groomed: false, groomedDays: 0, neglectedDays: 3, dayOfLife: 3, ...exploration };
    expect(applyTraitDay(traits, neglected, settings, fixed(0.3)).changes).toEqual([]);
  });
});
