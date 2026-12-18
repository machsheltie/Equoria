/**
 * excitablePenalty.test.mjs (Equoria-p0jtz)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): an active Excitable horse (Common, negative) scores
 * -3% in a ridden show in exactly eleven calm or precise disciplines and 0% in every other
 * one. Hidden or dormant Excitable is inert, the term is applied once, in the live scorer
 * (scoreShowEntries), and it never changes the temperament term. Conformation and parade
 * never use a horse's normal traits (Q-DESK-450).
 *
 * All ten stats equal 100 and the horse has no trained value, tack or rider, so the base is
 * 100. Health is Good (0%) and the rng is fixed to roll 5 (+5% luck):
 * score = round(100 x (1 + (5 + temperament + excitable) / 100)).
 *
 * The scorer is pure; the same branches run against the real database in
 * excitableSettlement.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { temperamentPercent } from '../rules/disciplineRules.mjs';
import {
  excitableDisciplineKeys,
  excitablePenaltyPercent,
  excitablePercent,
  hasActiveExcitable,
} from '../rules/excitablePenalty.mjs';
import { calculateConformationShowScore } from '../services/conformationShowScoring.mjs';
import { conformationEntryInputs } from './helpers/conformationEntryInputs.mjs';
import { DISCIPLINES, disciplineValues } from '../../../constants/schema.mjs';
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

function scoreOne(show, epigeneticModifiers, temperament = 'Calm') {
  const rngCalls = { count: 0 };
  const [result] = scoreShowEntries({
    show: { id: 0, ...show },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-excitable',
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
const active = { positive: [], negative: ['excitable'], hidden: [], dormant: [] };
const ownerList = [
  'Western Pleasure',
  'Cutting',
  'Roping',
  'Hunter',
  'Endurance',
  'Eventing',
  'Dressage',
  'Vaulting',
  'Combined Driving',
  'Gymkhana',
  'Pleasure Driving',
];

function expectedScore(discipline, temperament, excitableTerm) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + excitableTerm) / 100));
}

describe('the eleven disciplines are the owner list, validated against the registry', () => {
  it('maps the canonical keys to exactly the owner list', () => {
    expect(excitableDisciplineKeys).toHaveLength(11);
    expect(excitableDisciplineKeys.map(k => DISCIPLINES[k]).sort()).toEqual([...ownerList].sort());
  });

  it('every key is a real discipline key, listed once', () => {
    expect(new Set(excitableDisciplineKeys).size).toBe(excitableDisciplineKeys.length);
    for (const key of excitableDisciplineKeys) {
      expect(Object.keys(DISCIPLINES)).toContain(key);
    }
  });

  it('the penalty is -3', () => {
    expect(excitablePenaltyPercent).toBe(-3);
  });
});

describe('Excitable is canonical, negative and Common; its public definition claims no health effect', () => {
  it('is a negative, common roster trait', () => {
    expect(getTraitDefinition('excitable')).toMatchObject({
      label: 'Excitable',
      type: 'negative',
      rarity: 'common',
    });
  });

  it('the player definition has the authored label and no stress, injury or care claim', () => {
    const definition = playerTraitDefinition('excitable');
    expect(definition.label).toBe('Excitable');
    expect(definition).not.toHaveProperty('rarity');
    expect(JSON.stringify(definition)).not.toMatch(/stress|injur|readiness|care/i);
  });
});

describe('active Excitable, every canonical discipline (table driven)', () => {
  it.each(disciplineValues)('%s', discipline => {
    const inList = ownerList.includes(discipline);
    const plain = scoreOne({ discipline }, none);
    const excitable = scoreOne({ discipline }, active);
    expect(excitable.breakdown.excitablePercent).toBe(inList ? -3 : 0);
    expect(plain.breakdown.excitablePercent).toBe(0);
    expect(excitable.score).toBe(expectedScore(discipline, 'Calm', inList ? -3 : 0));
    expect(plain.score).toBe(expectedScore(discipline, 'Calm', 0));
    // The rest of the breakdown, the temperament term included, is untouched.
    const { excitablePercent: _a, ...excitableRest } = excitable.breakdown;
    const { excitablePercent: _b, ...plainRest } = plain.breakdown;
    expect(excitableRest).toEqual(plainRest);
  });
});

describe('Excitable that is not active is inert in all eleven disciplines', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Excitable': { positive: [], negative: [], hidden: ['excitable'], dormant: [] },
    'dormant Excitable': { positive: [], negative: [], hidden: [], dormant: ['excitable'] },
    'Excitable listed both hidden and negative (corrupt row)': {
      positive: [],
      negative: ['excitable'],
      hidden: ['excitable'],
      dormant: [],
    },
    'another negative trait': { positive: [], negative: ['skittish'], hidden: [], dormant: [] },
    'Excitable in the positive list (wrong polarity)': {
      positive: ['excitable'],
      negative: [],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(ownerList)(`${name}: %s`, discipline => {
      const { score, breakdown } = scoreOne({ discipline }, modifiers);
      expect(breakdown.excitablePercent).toBe(0);
      expect(score).toBe(expectedScore(discipline, 'Calm', 0));
    });
  }

  it('hasActiveExcitable is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveExcitable(modifiers)).toBe(false);
    }
    expect(hasActiveExcitable(active)).toBe(true);
  });
});

describe('the term is -3 once, in the percent sum', () => {
  it('draws one roll and records -3 beside Fragile, each once (Eventing is on both lists)', () => {
    const both = { positive: [], negative: ['excitable', 'fragile'], hidden: [], dormant: [] };
    const { score, breakdown, rngCalls } = scoreOne({ discipline: 'Eventing' }, both);
    expect(rngCalls.count).toBe(1);
    expect(breakdown.excitablePercent).toBe(-3);
    expect(breakdown.fragilePercent).toBe(-1);
    expect(breakdown.luckPercent).toBe(5);
    // 100 x (1 + (5 + 5 - 1 - 3) / 100)
    expect(score).toBe(106);
  });

  it('does not depend on temperament, and leaves the temperament term as the matrix gives it', () => {
    for (const temperament of ['Calm', 'Nervous', 'Spirited']) {
      const plain = scoreOne({ discipline: 'Dressage' }, none, temperament);
      const excitable = scoreOne({ discipline: 'Dressage' }, active, temperament);
      expect(excitable.breakdown.temperamentPercent).toBe(temperamentPercent('Dressage', temperament));
      expect(excitable.breakdown.temperamentPercent).toBe(plain.breakdown.temperamentPercent);
      expect(excitable.breakdown.excitablePercent).toBe(-3);
    }
  });

  it('the rule gives -3 only for an active Excitable in a listed discipline of a ridden show', () => {
    expect(excitablePercent({ discipline: 'Dressage', active: true })).toBe(-3);
    expect(excitablePercent({ discipline: 'Dressage', active: true, showType: 'ridden' })).toBe(-3);
    expect(excitablePercent({ discipline: 'Dressage', active: false })).toBe(0);
    expect(excitablePercent({ discipline: 'Racing', active: true })).toBe(0);
    expect(excitablePercent({ discipline: 'Legacy Trail Class', active: true })).toBe(0);
    expect(excitablePercent({ discipline: 'Conformation', active: true })).toBe(0);
    expect(excitablePercent({ discipline: 'Parade', active: true })).toBe(0);
    expect(excitablePercent({ discipline: 'Dressage', active: true, showType: 'conformation' })).toBe(0);
    expect(excitablePercent({ discipline: 'Dressage', active: true, showType: 'parade' })).toBe(0);
  });
});

describe('conformation and parade never use Excitable (ruling 2026-12-07, Q-DESK-450)', () => {
  it('a parade-type show carrying a listed discipline name records 0', () => {
    const ridden = scoreOne({ discipline: 'Dressage', showType: 'ridden' }, active);
    const parade = scoreOne({ discipline: 'Dressage', showType: 'parade' }, active);
    expect(ridden.breakdown.excitablePercent).toBe(-3);
    expect(parade.breakdown.excitablePercent).toBe(0);
    expect(parade.score).toBe(scoreOne({ discipline: 'Dressage', showType: 'parade' }, none).score);
  });

  it('a conformation score is the same with and without an active Excitable', () => {
    const horse = modifiers => ({
      id: 1,
      name: 'TestFixture-excitable-conf',
      temperament: 'Calm',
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
    const excitable = score(horse(active));
    expect(plain.finalScore).toBeGreaterThan(0);
    expect(excitable).toEqual(plain);
  });
});

describe('scoring changes nothing on the horse', () => {
  it('the horse row passed in is not mutated', () => {
    const horse = {
      id: 1,
      name: 'TestFixture-excitable',
      temperament: 'Calm',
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
