/**
 * Conformation Show score: golden tests of the pure rules (Equoria-k1p62.9).
 *
 * Owner rulings: Q-G6 (50 / 20 / 15 / 10 / 5), Q-G6-FINAL (Show Handling
 * clamp(0, 35, 17.5 + 5T + 5B + 2R), half points kept until the final rounding),
 * Q-DESK-463 (Conformation temperament row), Q-DESK-479 (Turnout 5 a day over the
 * 7 days before the run), Q-DESK-480/481 (Readiness 10 familiarity + 10 foal days,
 * half points only for history that could not be recorded), Q-DESK-483 (gaited
 * horses' special gaits are a fifth gait), Q-DESK-530/531 (halter and lead rope flat
 * on top, like tack), Q-DESK-975 (the grooming products fill the Items part, at most
 * 10). Pure functions: no database, no mocks.
 */

import { describe, it, expect } from '@jest/globals';

import {
  conformationScoreWeights,
  conformationTemperamentRow,
  conformationTemperamentPoints,
  overallConformationOrNull,
  movementScoreOrNull,
  brokenCoreInputs,
  showHandlingPoints,
  turnoutPoints,
  familiarityPoints,
  foalHandlingPoints,
  presentationPoints,
  conformationBaseScore,
  scheduledRunDayIndex,
  turnoutWindowDayIndexes,
  nightlyShowRunHourEastern,
  assignmentActiveAtFamiliarityLaunch,
  groomFamiliarityLiveAt,
} from '../rules/conformationShowRules.mjs';
import { calculateConformationShowScore } from '../services/conformationShowScoring.mjs';
import { groomingProductsOn } from '../../economy/index.mjs';
import { showHandlingFor } from '../services/conformationShowInputs.mjs';
import { horseTemperamentValues } from '../../../constants/schema.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import nightlyShowExecutionJob from '../../../services/jobs/nightlyShowExecutionJob.mjs';

const regions = score => ({
  head: score,
  neck: score,
  shoulders: score,
  back: score,
  hindquarters: score,
  legs: score,
  hooves: score,
  topline: score,
});
const basicGaits = { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null };

describe('outer weights and temperament (Q-G6, Q-DESK-463)', () => {
  it('weights 50 / 20 / 15 / 5, temperament paid as 10 points', () => {
    expect(conformationScoreWeights).toEqual({ conformation: 0.5, movement: 0.2, presentation: 0.15, bond: 0.05 });
  });

  it('the Conformation row covers exactly the 12 temperaments', () => {
    expect(Object.keys(conformationTemperamentRow).sort()).toEqual([...horseTemperamentValues].sort());
  });

  it('pays 10 to the positive six, 5 to Independent and Lazy, 0 to the negative four', () => {
    for (const t of ['Calm', 'Steady', 'Willing', 'Bold', 'Spirited', 'Driven']) {
      expect(conformationTemperamentPoints(t)).toBe(10);
    }
    for (const t of ['Independent', 'Lazy']) {
      expect(conformationTemperamentPoints(t)).toBe(5);
    }
    for (const t of ['Nervous', 'Reactive', 'Stubborn', 'Aggressive']) {
      expect(conformationTemperamentPoints(t)).toBe(0);
    }
  });

  it('invents nothing for a temperament that is not one of the 12', () => {
    expect(conformationTemperamentPoints('calm')).toBeNull();
    expect(conformationTemperamentPoints('Playful')).toBeNull();
    expect(conformationTemperamentPoints(null)).toBeNull();
  });
});

describe('core inputs: conformation and movement (Q-DESK-482, Q-DESK-483)', () => {
  it('overall conformation is the mean of the 8 regions', () => {
    expect(overallConformationOrNull(regions(72))).toBe(72);
  });

  it('a missing or invalid region gives no value (never the old neutral 50)', () => {
    const { topline: _gone, ...seven } = regions(72);
    expect(overallConformationOrNull(seven)).toBeNull();
    expect(overallConformationOrNull({ ...regions(72), legs: 'tall' })).toBeNull();
    expect(overallConformationOrNull({ ...regions(72), legs: 140 })).toBeNull();
    expect(overallConformationOrNull(null)).toBeNull();
  });

  it('a horse that is not gaited moves on the mean of its four basic gaits', () => {
    expect(movementScoreOrNull(basicGaits)).toBe(69.5);
  });

  it('a gaited horse averages its special gaits into one fifth gait', () => {
    const gaited = {
      ...basicGaits,
      gaiting: [
        { name: 'Rack', score: 80 },
        { name: 'Slow Gait', score: 76 },
      ],
    };
    expect(movementScoreOrNull(gaited)).toBeCloseTo(71.2, 10);
  });

  it('a missing basic or special gait gives no value', () => {
    const { trot: _gone, ...three } = basicGaits;
    expect(movementScoreOrNull(three)).toBeNull();
    expect(movementScoreOrNull({ ...basicGaits, gaiting: [{ name: 'Rack', score: null }] })).toBeNull();
    expect(movementScoreOrNull({ ...basicGaits, gaiting: [] })).toBeNull();
  });

  it('names every broken core part, and none for a whole horse', () => {
    expect(brokenCoreInputs({ temperament: 'Calm', conformationScores: regions(72), gaitScores: basicGaits })).toEqual(
      [],
    );
    expect(brokenCoreInputs({ temperament: 'Moody', conformationScores: null, gaitScores: {} })).toEqual([
      'temperament',
      'conformation',
      'gaits',
    ]);
  });
});

describe('Show Handling (Q-G6-FINAL)', () => {
  const horse = { temperament: 'Calm', breedId: 5, activeTraitKeys: ['brave'] };

  it('is the neutral 17.5 when no item matches', () => {
    expect(showHandlingPoints([], horse)).toEqual({ points: 17.5, temperament: 0, breed: 0, traits: 0 });
  });

  it('adds 5 per matching temperament and favorite breed and 2 per matching trait, hidden items too', () => {
    const items = [
      { kind: 'temperament', value: 'Calm', sign: 'positive', revealed: false },
      { kind: 'breed', value: 5, sign: 'positive', revealed: false },
      { kind: 'trait', value: 'brave', sign: 'positive', revealed: true },
      { kind: 'trait', value: 'fearful', sign: 'negative', revealed: false },
      { kind: 'discipline', value: 'Dressage', sign: 'positive', revealed: true },
    ];
    expect(showHandlingPoints(items, horse)).toEqual({ points: 29.5, temperament: 1, breed: 1, traits: 1 });
  });

  it('subtracts for a negative temperament or trait item', () => {
    const items = [
      { kind: 'temperament', value: 'Calm', sign: 'negative' },
      { kind: 'trait', value: 'brave', sign: 'negative' },
    ];
    expect(showHandlingPoints(items, horse).points).toBe(10.5);
  });

  it('is clamped to 0..35', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ kind: 'trait', value: `t${i}`, sign: 'negative' }));
    expect(showHandlingPoints(many, { ...horse, activeTraitKeys: many.map(i => i.value) }).points).toBe(0);
    const good = Array.from({ length: 12 }, (_, i) => ({ kind: 'trait', value: `t${i}`, sign: 'positive' }));
    expect(showHandlingPoints(good, { ...horse, activeTraitKeys: good.map(i => i.value) }).points).toBe(35);
  });

  it('a trait still hidden on the horse matches nothing', () => {
    const items = [{ kind: 'trait', value: 'brave', sign: 'positive' }];
    const shown = showHandlingFor(items, {
      temperament: 'Calm',
      breedId: 5,
      epigeneticModifiers: { positive: ['brave'], negative: [], hidden: [] },
    });
    const hidden = showHandlingFor(items, {
      temperament: 'Calm',
      breedId: 5,
      epigeneticModifiers: { positive: [], negative: [], hidden: ['brave'] },
    });
    expect(shown.points).toBe(19.5);
    expect(hidden.points).toBe(17.5);
  });

  it('R counts only active traits: a trait listed revealed and also dormant or hidden matches nothing', () => {
    const items = [{ kind: 'trait', value: 'brave', sign: 'positive' }];
    const withFlags = epigeneticModifiers =>
      showHandlingFor(items, { temperament: 'Calm', breedId: 5, epigeneticModifiers }).points;
    expect(withFlags({ positive: ['brave'], negative: [], hidden: [], dormant: [] })).toBe(19.5);
    expect(withFlags({ positive: ['brave'], negative: [], hidden: [], dormant: ['brave'] })).toBe(17.5);
    expect(withFlags({ positive: ['brave'], negative: [], hidden: ['brave'], dormant: [] })).toBe(17.5);
  });
});

describe('Turnout (Q-DESK-479) and Readiness (Q-DESK-480/481)', () => {
  it('Turnout is 5 points a groomed day, at most 7 days and 35 points', () => {
    expect([0, 1, 6, 7, 9].map(turnoutPoints)).toEqual([0, 5, 30, 35, 35]);
  });

  it('familiarity scores a tenth of the stored 0..100', () => {
    expect(familiarityPoints({ familiarity: 60, alreadyTogether: false })).toBe(6);
    expect(familiarityPoints({ familiarity: 0, alreadyTogether: false })).toBe(0);
    expect(familiarityPoints({ familiarity: 100, alreadyTogether: false })).toBe(10);
  });

  it('a pair already together at launch scores at least 5, rising past it', () => {
    expect(familiarityPoints({ familiarity: 30, alreadyTogether: true })).toBe(5);
    expect(familiarityPoints({ familiarity: 70, alreadyTogether: true })).toBe(7);
  });

  it('foal handling pays 10/21 a groomed foal day; a horse not born here gets half, 5', () => {
    expect(foalHandlingPoints({ bornInGame: true, groomedFoalDays: 21 })).toBe(10);
    expect(foalHandlingPoints({ bornInGame: true, groomedFoalDays: 18 })).toBeCloseTo(180 / 21, 12);
    expect(foalHandlingPoints({ bornInGame: true, groomedFoalDays: 0 })).toBe(0);
    expect(foalHandlingPoints({ bornInGame: false, groomedFoalDays: 0 })).toBe(5);
  });

  it('the Items part pays the active grooming products, at most 10, and 0 without one (Q-DESK-975)', () => {
    const rest = { showHandling: 35, turnout: 35, familiarity: 10, foalHandling: 10 };
    expect(presentationPoints(rest)).toBe(90);
    expect(presentationPoints({ ...rest, items: 10 })).toBe(100);

    const day = gameDayIndex(new Date('2026-12-21T17:00:00Z'));
    const pointsOf = (...keys) =>
      groomingProductsOn(
        { groomingProducts: Object.fromEntries(keys.map(k => [k, { usedAt: '2026-12-21T17:00:00Z' }])) },
        day,
      ).points;
    expect(pointsOf()).toBe(0);
    expect(pointsOf('coatOil')).toBe(4);
    expect(pointsOf('maneTailConditioner')).toBe(3);
    expect(pointsOf('braidingBands')).toBe(3);
    expect(pointsOf('whitener')).toBe(3);
    expect(pointsOf('maneTailConditioner', 'braidingBands', 'whitener')).toBe(9);
    expect(pointsOf('coatOil', 'maneTailConditioner', 'braidingBands')).toBe(10);
    expect(pointsOf('coatOil', 'maneTailConditioner', 'braidingBands', 'whitener')).toBe(10);
  });

  it('a product week is seven Eastern dates, also across a clock change', () => {
    // The clocks go back on November 1, 2026 and forward on March 8, 2026.
    for (const noon of ['2026-10-28T16:00:00Z', '2026-03-05T17:00:00Z']) {
      const first = gameDayIndex(noon);
      const lateEvening = new Date(startOfGameDayIndex(first + 1).getTime() - 30 * 60 * 1000);
      const tack = { groomingProducts: { coatOil: { usedAt: lateEvening.toISOString() } } };
      const active = [-1, 0, 6, 7].map(offset => groomingProductsOn(tack, first + offset).points);
      expect(active).toEqual([0, 4, 4, 0]);
    }
  });

  it('unreadable product data is no product, never an error', () => {
    const day = gameDayIndex(new Date());
    const good = new Date().toISOString();
    for (const tack of [
      null,
      undefined,
      'coatOil',
      7,
      [],
      {},
      { groomingProducts: null },
      { groomingProducts: 'coatOil' },
      { groomingProducts: [{ usedAt: good }] },
      { groomingProducts: { coatOil: null } },
      { groomingProducts: { coatOil: good } },
      { groomingProducts: { coatOil: {} } },
      { groomingProducts: { coatOil: { usedAt: null } } },
      { groomingProducts: { coatOil: { usedAt: Date.now() } } },
      { groomingProducts: { coatOil: { usedAt: 'yesterday' } } },
      { groomingProducts: { hoofPolish: { usedAt: good } } },
    ]) {
      expect(groomingProductsOn(tack, day)).toEqual({ points: 0, products: [] });
    }
  });
});

describe('the whole score (golden)', () => {
  // The design's worked example (Presentation_Scoring_Design_Draft 2.8), with the
  // halter moved on top of the score (Q-DESK-530/531).
  const example = {
    conformation: 72,
    movement: 69.5,
    temperamentPoints: 10,
    bond: 80,
    showHandling: { points: 24.5 },
    turnout: { points: 30 },
    readiness: { familiarityPoints: 6, foalPoints: 180 / 21 },
    tackPoints: 5,
    healthPercent: 3,
    luckPercent: 6,
  };

  it('keeps fractions to the end and rounds once', () => {
    const result = calculateConformationShowScore(example);
    expect(result.presentation).toBeCloseTo(69.0714285714, 9);
    expect(result.base).toBeCloseTo(74.2607142857, 9);
    expect(result.itemsPoints).toBe(0);
    // (74.2607 + 5) x 1.09 = 86.394
    expect(result.finalScore).toBe(86);
  });

  it('the halter and lead rope join the base before the percentages, like tack', () => {
    expect(calculateConformationShowScore({ ...example, tackPoints: 0 }).finalScore).toBe(81);
    expect(calculateConformationShowScore({ ...example, tackPoints: 10 }).finalScore).toBe(92);
  });

  it('a gaited horse moves on five gaits', () => {
    const gaited = calculateConformationShowScore({ ...example, movement: 71.2, tackPoints: 0 });
    expect(gaited.base - calculateConformationShowScore({ ...example, tackPoints: 0 }).base).toBeCloseTo(0.34, 10);
  });

  it('health and luck are summed and applied once', () => {
    const bad = calculateConformationShowScore({ ...example, tackPoints: 0, healthPercent: -5, luckPercent: 1 });
    expect(bad.finalScore).toBe(Math.round(74.2607142857 * 0.96));
  });

  it('a perfect horse reaches 98.5 before modifiers (no grooming product)', () => {
    const base = conformationBaseScore({
      conformation: 100,
      movement: 100,
      presentation: 90,
      temperamentPoints: 10,
      bond: 100,
    });
    expect(base).toBe(98.5);
  });

  it('refuses to score a horse with a broken core input or without its luck roll', () => {
    expect(() => calculateConformationShowScore({ ...example, conformation: null })).toThrow(/held/);
    expect(() => calculateConformationShowScore({ ...example, luckPercent: undefined })).toThrow(/luckPercent/);
  });
});

describe('the run date and the grooming week', () => {
  it('the rules and the nightly job agree on the run hour', () => {
    expect(nightlyShowExecutionJob.schedule).toBe(`0 ${nightlyShowRunHourEastern} * * *`);
  });

  it('a show closing in the afternoon runs the next night; one closing before 03:00 runs that night', () => {
    const afternoon = new Date('2026-12-15T19:00:00Z'); // 14:00 Eastern
    const small = new Date('2026-12-15T06:30:00Z'); // 01:30 Eastern
    expect(scheduledRunDayIndex(afternoon)).toBe(gameDayIndex(afternoon) + 1);
    expect(scheduledRunDayIndex(small)).toBe(gameDayIndex(small));
  });

  it('the Turnout week is the 7 dates just before the run date', () => {
    const close = new Date('2026-12-15T19:00:00Z');
    const run = scheduledRunDayIndex(close);
    expect(turnoutWindowDayIndexes(close)).toEqual({ firstDayIndex: run - 7, lastDayIndex: run - 1 });
  });

  it('already together means assigned at the moment groom familiarity went live', () => {
    const before = new Date(groomFamiliarityLiveAt.getTime() - 1000);
    const after = new Date(groomFamiliarityLiveAt.getTime() + 1000);
    expect(assignmentActiveAtFamiliarityLaunch({ startDate: before, endDate: null })).toBe(true);
    expect(assignmentActiveAtFamiliarityLaunch({ startDate: before, endDate: after })).toBe(true);
    expect(assignmentActiveAtFamiliarityLaunch({ startDate: before, endDate: before })).toBe(false);
    expect(assignmentActiveAtFamiliarityLaunch({ startDate: after, endDate: null })).toBe(false);
  });
});
