/**
 * confidentComposure.test.mjs (Equoria-dmuf0)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A): Confident (Common, positive) "cancels the Nervous
 * show penalty". In a ridden show, a horse whose temperament is Nervous and whose Confident
 * is active gets a neutral (0) temperament term where the owner's matrix gives Nervous -5;
 * without Confident the -5 stays. Every other temperament gets no Confident change, no second
 * score bonus is added, the stored temperament is untouched, a hidden or dormant Confident is
 * inert, and conformation and parade never use a horse's normal traits (Q-DESK-450).
 *
 * The recorded score inputs keep the matrix's figure (matrixTemperamentPercent) beside the
 * term the score used (temperamentPercent), as Heart keeps rolledLuckPercent beside
 * luckPercent.
 *
 * All ten stats equal 100 and the horse has no trained value, tack or rider, so the base is
 * 100. Health is Good (0%) and the rng is fixed to roll 5 (+5% luck):
 * score = round(100 x (1 + (5 + temperament) / 100)).
 *
 * The scorer is pure; the same branches run against the real database in
 * confidentSettlement.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import {
  competitionDisciplines,
  TEMPERAMENTS,
  temperamentMatrix,
  temperamentPercent,
} from '../rules/disciplineRules.mjs';
import {
  confidentSteadiedTemperament,
  confidentTemperamentPercent,
  hasActiveConfident,
} from '../rules/confidentComposure.mjs';
import { calculateConformationShowScore } from '../services/conformationShowScoring.mjs';
import { conformationEntryInputs } from './helpers/conformationEntryInputs.mjs';
import { getTraitDefinition, playerTraitDefinition } from '../../traits/index.mjs';

const flat = v => ({
  speed: v,
  stamina: v,
  agility: v,
  balance: v,
  precision: v,
  intelligence: v,
  boldness: v,
  strength: v,
  flexibility: v,
  obedience: v,
  focus: v,
});

const rollFive = () => 0.4; // rollLuckPercent gives 5

function scoreOne(discipline, temperament, epigeneticModifiers, showType) {
  const rngCalls = { count: 0 };
  const horse = {
    id: 1,
    name: 'TestFixture-confident',
    temperament,
    epigeneticModifiers,
    ...careForHealth('Good'),
    lastFedDate: new Date(),
    ...flat(100),
  };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline, ...(showType === undefined ? {} : { showType }) },
    entries: [{ horseId: 1, horse }],
    assignmentByHorseId: new Map(),
    rng: () => {
      rngCalls.count += 1;
      return rollFive();
    },
  });
  return { ...result, rngCalls, horse };
}

const none = { positive: [], negative: [], hidden: [], dormant: [] };
const active = { positive: ['confident'], negative: [], hidden: [], dormant: [] };
const otherTemperaments = TEMPERAMENTS.filter(t => t !== 'Nervous');

const expectedScore = temperamentTerm => Math.round(100 * (1 + (5 + temperamentTerm) / 100));

describe('Confident is the canonical trait', () => {
  it('is a canonical, positive, Common trait named Confident', () => {
    expect(getTraitDefinition('confident')).toMatchObject({
      label: 'Confident',
      type: 'positive',
      rarity: 'common',
    });
  });

  it('steadies exactly the Nervous temperament, one of the twelve', () => {
    expect(confidentSteadiedTemperament).toBe('Nervous');
    expect(TEMPERAMENTS).toContain('Nervous');
  });

  it("Confident's player definition makes no stress or refusal claim", () => {
    expect(JSON.stringify(playerTraitDefinition('confident'))).not.toMatch(/stress|refus/i);
  });
});

describe('a Nervous horse, every canonical discipline (table driven)', () => {
  it('the live matrix marks Nervous negative in every discipline, so the table is not vacuous', () => {
    for (const discipline of competitionDisciplines) {
      expect([discipline, temperamentPercent(discipline, 'Nervous')]).toEqual([discipline, -5]);
    }
  });

  it.each(competitionDisciplines)('%s: active Confident gives a neutral 0; without it the -5 stays', discipline => {
    const plain = scoreOne(discipline, 'Nervous', none);
    const confident = scoreOne(discipline, 'Nervous', active);

    expect(plain.breakdown.temperamentPercent).toBe(-5);
    expect(plain.breakdown.matrixTemperamentPercent).toBe(-5);
    expect(plain.score).toBe(expectedScore(-5));

    expect(confident.breakdown.temperamentPercent).toBe(0);
    expect(confident.breakdown.matrixTemperamentPercent).toBe(-5);
    expect(confident.score).toBe(expectedScore(0));

    // Nothing else in the breakdown moves: no second bonus anywhere.
    const { temperamentPercent: _a, ...confidentRest } = confident.breakdown;
    const { temperamentPercent: _b, ...plainRest } = plain.breakdown;
    expect(confidentRest).toEqual(plainRest);
    // The stored temperament is never rewritten.
    expect(confident.horse.temperament).toBe('Nervous');
  });
});

describe('every other temperament gets no Confident change', () => {
  for (const temperament of otherTemperaments) {
    it.each(competitionDisciplines)(`${temperament}: %s`, discipline => {
      const plain = scoreOne(discipline, temperament, none);
      const confident = scoreOne(discipline, temperament, active);
      const matrix = temperamentPercent(discipline, temperament);
      expect(plain.breakdown).toMatchObject({ temperamentPercent: matrix, matrixTemperamentPercent: matrix });
      expect(confident.breakdown).toEqual(plain.breakdown);
      expect(confident.score).toBe(plain.score);
    });
  }

  it('a negative cell of another temperament (Stubborn, -5 everywhere) keeps its -5', () => {
    for (const discipline of competitionDisciplines) {
      expect(temperamentMatrix[discipline].Stubborn).toBe(-1);
      expect(scoreOne(discipline, 'Stubborn', active).breakdown.temperamentPercent).toBe(-5);
    }
  });
});

describe('Confident that is not active is inert for a Nervous horse', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Confident': { positive: [], negative: [], hidden: ['confident'], dormant: [] },
    'dormant Confident': { positive: [], negative: [], hidden: [], dormant: ['confident'] },
    'Confident listed both hidden and positive (corrupt row)': {
      positive: ['confident'],
      negative: [],
      hidden: ['confident'],
      dormant: [],
    },
    'Confident listed both positive and dormant': {
      positive: ['confident'],
      negative: [],
      hidden: [],
      dormant: ['confident'],
    },
    'Confident in the negative list (wrong polarity)': {
      positive: [],
      negative: ['confident'],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(competitionDisciplines)(`${name}: %s keeps -5`, discipline => {
      const { score, breakdown } = scoreOne(discipline, 'Nervous', modifiers);
      expect(breakdown.temperamentPercent).toBe(-5);
      expect(score).toBe(expectedScore(-5));
    });
  }

  it('hasActiveConfident is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveConfident(modifiers)).toBe(false);
    }
    expect(hasActiveConfident(active)).toBe(true);
  });
});

describe('the change is applied once, never as a second bonus', () => {
  it('draws one roll and lands on 0, not +5', () => {
    const { score, breakdown, rngCalls } = scoreOne('Dressage', 'Nervous', active);
    expect(rngCalls.count).toBe(1);
    expect(breakdown).toMatchObject({ luckPercent: 5, temperamentPercent: 0, matrixTemperamentPercent: -5 });
    expect(score).toBe(105);
  });

  it('a row that lists Confident twice still lands on 0', () => {
    const twice = { positive: ['confident', 'confident'], negative: [], hidden: [], dormant: [] };
    expect(scoreOne('Dressage', 'Nervous', twice).breakdown.temperamentPercent).toBe(0);
  });

  it('the rule never raises a neutral or positive term', () => {
    for (const percent of [0, 5]) {
      expect(confidentTemperamentPercent({ temperament: 'Nervous', percent, active: true })).toBe(percent);
    }
    expect(confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: true })).toBe(0);
    expect(confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: false })).toBe(-5);
    expect(confidentTemperamentPercent({ temperament: 'Stubborn', percent: -5, active: true })).toBe(-5);
  });

  // Old contract: a discipline outside the 24 scored on the flat five-stat base with this term at 0.
  // New ruling (Equoria-10u77.3): the scorer rejects it before any term is computed.
  it('a discipline outside the 24 is rejected by the scorer (was: a legacy discipline outside the 24 has no temperament term, with or without Confident)', () => {
    expect(() => scoreOne('Legacy Trail Class', 'Nervous', active)).toThrow(/unknown competition discipline/);
  });

  it('a positional call, a stray option or a non-boolean active throws', () => {
    expect(() => confidentTemperamentPercent('Nervous', -5, true)).toThrow(TypeError);
    expect(() =>
      confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: true, discipline: 'Dressage' }),
    ).toThrow(TypeError);
    expect(() => confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: 'yes' })).toThrow(
      TypeError,
    );
    expect(() => confidentTemperamentPercent({ temperament: 'Nervous', percent: '-5', active: true })).toThrow(
      TypeError,
    );
  });
});

describe('conformation and parade never use Confident (Q-DESK-450)', () => {
  it.each(competitionDisciplines)('%s: parade and conformation keep the Nervous -5', discipline => {
    for (const showType of ['parade', 'conformation']) {
      expect(confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: true, showType })).toBe(-5);
      const plain = scoreOne(discipline, 'Nervous', none, showType);
      const confident = scoreOne(discipline, 'Nervous', active, showType);
      expect(confident.breakdown.temperamentPercent).toBe(-5);
      expect(confident.score).toBe(plain.score);
    }
    expect(confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: true, showType: 'ridden' })).toBe(
      0,
    );
  });

  it('an unknown showType throws instead of returning a figure', () => {
    expect(() =>
      confidentTemperamentPercent({ temperament: 'Nervous', percent: -5, active: true, showType: 'trail' }),
    ).toThrow();
  });

  it('a conformation score of a Nervous horse is the same with and without an active Confident', () => {
    const horse = modifiers => ({
      id: 1,
      name: 'TestFixture-confident-conf',
      temperament: 'Nervous',
      bondScore: 60,
      conformationScores: {
        head: 70,
        neck: 70,
        shoulders: 70,
        back: 70,
        legs: 70,
        hooves: 70,
        topline: 70,
        hindquarters: 70,
      },
      epigeneticModifiers: modifiers,
    });
    // Old contract: scored with a showHandlingSkill / personality groom (65/20/8/7).
    // Since Equoria-k1p62.9 (owner ruling Q-G6-FINAL) a horse's trait reaches a
    // conformation score only through a growth item of its groom that names it;
    // this groom's item names the horse's temperament, never the trait.
    const items = [{ kind: 'temperament', value: horse(none).temperament, sign: 'positive', revealed: false }];
    const score = h => calculateConformationShowScore(conformationEntryInputs(h, items));
    const plain = score(horse(none));
    const confident = score(horse(active));
    expect(plain.finalScore).toBeGreaterThan(0);
    expect(confident).toEqual(plain);
  });
});
