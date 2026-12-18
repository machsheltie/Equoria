/**
 * biddableAffinity.test.mjs (Equoria-hvvt5)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): an active Biddable horse scores +3% in a ridden show
 * whose discipline the temperament matrix marks Willing as Positive (+1), and 0% where Willing
 * is Neutral (0) or Negative (-1). Hidden or dormant Biddable is inert, the term is applied
 * once, in the live scorer (scoreShowEntries), and conformation never uses the horse's traits.
 *
 * All ten stats equal 100 and the horse has no trained value, tack or rider, so the base is
 * 100. Health is Good (0%) and the rng is fixed to roll 5 (+5% luck):
 * score = round(100 x (1 + (5 + temperament + biddable) / 100)).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, temperamentMatrix, temperamentPercent } from '../rules/disciplineRules.mjs';
import { biddableBonusPercent, biddablePercent, hasActiveBiddable } from '../rules/biddableAffinity.mjs';
import { calculateConformationShowScore } from '../services/conformationShowScoring.mjs';
import { conformationEntryInputs } from './helpers/conformationEntryInputs.mjs';
import { getTraitDefinition } from '../../traits/index.mjs';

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
const temperament = 'Calm';

function scoreOne(discipline, epigeneticModifiers) {
  const rngCalls = { count: 0 };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-biddable',
          temperament,
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...flat(100),
        },
      },
    ],
    assignmentByHorseId: new Map(),
    rng: () => {
      rngCalls.count += 1;
      return rollFive();
    },
  });
  return { ...result, rngCalls };
}

const none = { positive: [], negative: [], hidden: [], dormant: [] };
const active = { positive: ['biddable'], negative: [], hidden: [], dormant: [] };
const willingPositive = competitionDisciplines.filter(d => temperamentMatrix[d].Willing === 1);
const willingNotPositive = competitionDisciplines.filter(d => temperamentMatrix[d].Willing !== 1);

function expectedScore(discipline, biddableTerm) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + biddableTerm) / 100));
}

describe('Biddable is a canonical trait and follows the matrix', () => {
  it('is a canonical, positive, uncommon trait', () => {
    expect(getTraitDefinition('biddable')).toMatchObject({ type: 'positive', rarity: 'uncommon' });
  });

  it('the live matrix has disciplines on both sides, so the table below is not vacuous', () => {
    expect(willingPositive.length).toBeGreaterThan(0);
    expect(willingNotPositive.length).toBeGreaterThan(0);
    expect(willingPositive.length + willingNotPositive.length).toBe(24);
  });

  it('a changed matrix changes eligibility with no Biddable list to edit', () => {
    const cuttingWilling = temperamentMatrix.Cutting.Willing;
    expect(cuttingWilling).not.toBe(1);
    expect(biddablePercent({ discipline: 'Cutting', active: true })).toBe(0);
    const changed = { ...temperamentMatrix, Cutting: { ...temperamentMatrix.Cutting, Willing: 1 } };
    expect(biddablePercent({ discipline: 'Cutting', active: true, matrix: changed })).toBe(biddableBonusPercent);
    const dropped = { ...temperamentMatrix, Dressage: { ...temperamentMatrix.Dressage, Willing: 0 } };
    expect(biddablePercent({ discipline: 'Dressage', active: true })).toBe(biddableBonusPercent);
    expect(biddablePercent({ discipline: 'Dressage', active: true, matrix: dropped })).toBe(0);
  });

  it('Willing Neutral (0) and Negative (-1) both give 0', () => {
    for (const willing of [0, -1]) {
      const matrix = { Dressage: { ...temperamentMatrix.Dressage, Willing: willing } };
      expect(biddablePercent({ discipline: 'Dressage', active: true, matrix })).toBe(0);
    }
  });
});

describe('active Biddable, every canonical discipline (table driven)', () => {
  it.each(competitionDisciplines)('%s', discipline => {
    const eligible = temperamentMatrix[discipline].Willing === 1;
    const term = eligible ? 3 : 0;
    const plain = scoreOne(discipline, none);
    const biddable = scoreOne(discipline, active);
    expect(biddable.breakdown.biddablePercent).toBe(term);
    expect(plain.breakdown.biddablePercent).toBe(0);
    expect(biddable.score).toBe(expectedScore(discipline, term));
    expect(plain.score).toBe(expectedScore(discipline, 0));
    // The rest of the breakdown is untouched.
    const { biddablePercent: _a, ...biddableRest } = biddable.breakdown;
    const { biddablePercent: _b, ...plainRest } = plain.breakdown;
    expect(biddableRest).toEqual(plainRest);
  });
});

describe('Biddable that is not active is inert in every Willing-positive discipline', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Biddable': { positive: [], negative: [], hidden: ['biddable'], dormant: [] },
    'dormant Biddable': { positive: [], negative: [], hidden: [], dormant: ['biddable'] },
    'Biddable listed both hidden and positive (corrupt row)': {
      positive: ['biddable'],
      negative: [],
      hidden: ['biddable'],
      dormant: [],
    },
    // Old contract: Brave stood in as a positive trait with no show effect. Owner ruling
    // 2026-12-07 (Q-DESK-513 A, Equoria-s5zpx) gave Brave its own +3% where Bold is +1, so
    // Affectionate (familiarity only, never a show score) stands in instead.
    'another positive trait': { positive: ['affectionate'], negative: [], hidden: [], dormant: [] },
    'Biddable in the negative list (wrong polarity)': {
      positive: [],
      negative: ['biddable'],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(willingPositive)(`${name}: %s`, discipline => {
      const { score, breakdown } = scoreOne(discipline, modifiers);
      expect(breakdown.biddablePercent).toBe(0);
      expect(score).toBe(expectedScore(discipline, 0));
    });
  }
  it('hasActiveBiddable is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveBiddable(modifiers)).toBe(false);
    }
    expect(hasActiveBiddable(active)).toBe(true);
  });
});

describe('the term is +3 once, in the percent sum', () => {
  it('draws one roll, records +3, and is not applied twice', () => {
    const { score, breakdown, rngCalls } = scoreOne('Dressage', active);
    expect(rngCalls.count).toBe(1);
    expect(breakdown.biddablePercent).toBe(biddableBonusPercent);
    expect(breakdown.luckPercent).toBe(5);
    expect(score).toBe(expectedScore('Dressage', 3));
  });

  it('a row that lists Biddable twice still gets +3 once', () => {
    const twice = { positive: ['biddable', 'biddable'], negative: [], hidden: [], dormant: [] };
    const { score, breakdown } = scoreOne('Dressage', twice);
    expect(breakdown.biddablePercent).toBe(3);
    expect(score).toBe(expectedScore('Dressage', 3));
  });

  // Old contract: a discipline outside the 24 scored on the flat five-stat base with this term at 0.
  // New ruling (Equoria-10u77.3): the scorer rejects it before any term is computed.
  it('a discipline outside the 24 is rejected by the scorer (was: a legacy discipline outside the 24 gets 0)', () => {
    expect(() => scoreOne('Legacy Trail Class', active)).toThrow(/unknown competition discipline/);
  });
});

describe('conformation and parade never use Biddable (ruling 2026-12-07)', () => {
  it('the rule gives 0 for Conformation and Parade', () => {
    expect(biddablePercent({ discipline: 'Conformation', active: true })).toBe(0);
    expect(biddablePercent({ discipline: 'Parade', active: true })).toBe(0);
  });

  it('a conformation score is the same with and without an active Biddable', () => {
    const horse = modifiers => ({
      id: 1,
      name: 'TestFixture-biddable-conf',
      temperament: 'Willing',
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
    const biddable = score(horse(active));
    expect(plain.finalScore).toBeGreaterThan(0);
    expect(biddable).toEqual(plain);
  });
});

describe('scoring changes nothing on the horse', () => {
  it('the horse row passed in is not mutated', () => {
    const horse = {
      id: 1,
      name: 'TestFixture-biddable',
      temperament,
      epigeneticModifiers: active,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      ...flat(100),
    };
    const before = JSON.stringify(horse);
    scoreShowEntries({
      show: { id: 0, discipline: 'Dressage' },
      entries: [{ horseId: 1, horse }],
      assignmentByHorseId: new Map(),
      rng: rollFive,
    });
    expect(JSON.stringify(horse)).toBe(before);
  });
});
