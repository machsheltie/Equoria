/**
 * fragilePenalty.test.mjs (Equoria-t2qhe)
 *
 * Owner-approved Fragile (Uncommon, negative): an active Fragile horse scores -1% in exactly
 * twelve strenuous ridden disciplines and 0% in every other one. Hidden or dormant Fragile is
 * inert, and the term is applied once, in the live scorer (scoreShowEntries).
 *
 * All ten stats equal 100 and the horse has no trained value, tack or rider, so the base is
 * 100. The temperament is neutral for the discipline and health is Good (0%), and the rng is
 * fixed to roll 5 (+5% luck): score = round(100 x (1 + (5 + temperament - fragile) / 100)).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { temperamentPercent } from '../rules/disciplineRules.mjs';
import {
  fragileDisciplineKeys,
  fragilePenaltyPercent,
  fragilePercent,
  hasActiveFragile,
} from '../rules/fragilePenalty.mjs';
import { DISCIPLINES, disciplineValues } from '../../../constants/schema.mjs';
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

function scoreOne(discipline, epigeneticModifiers, temperament) {
  const rngCalls = { count: 0 };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-fragile',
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

const active = { positive: [], negative: ['fragile'], hidden: [], dormant: [] };
const ownerList = [
  'Reining',
  'Cutting',
  'Barrel Racing',
  'Roping',
  'Team Penning',
  'Rodeo',
  'Eventing',
  'Show Jumping',
  'Polo',
  'Cross Country',
  'Racing',
  'Steeplechase',
];

function expectedScore(discipline, temperament, fragileTerm) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + fragileTerm) / 100));
}

describe('the twelve disciplines are the owner list, validated against the registry', () => {
  it('maps the canonical keys to exactly the owner list', () => {
    expect(fragileDisciplineKeys).toHaveLength(12);
    expect(fragileDisciplineKeys.map(k => DISCIPLINES[k]).sort()).toEqual([...ownerList].sort());
  });

  it('every key is a real discipline key', () => {
    for (const key of fragileDisciplineKeys) {
      expect(Object.keys(DISCIPLINES)).toContain(key);
    }
  });

  it('is a canonical, negative, uncommon trait', () => {
    expect(getTraitDefinition('fragile')).toMatchObject({ type: 'negative', rarity: 'uncommon' });
  });
});

describe('active Fragile, every canonical discipline (table driven)', () => {
  it.each(disciplineValues)('%s', discipline => {
    const temperament = 'Calm';
    const inList = ownerList.includes(discipline);
    const plain = scoreOne(discipline, { positive: [], negative: [], hidden: [], dormant: [] }, temperament);
    const fragile = scoreOne(discipline, active, temperament);
    expect(fragile.breakdown.fragilePercent).toBe(inList ? -1 : 0);
    expect(plain.breakdown.fragilePercent).toBe(0);
    expect(fragile.score).toBe(expectedScore(discipline, temperament, inList ? -1 : 0));
    expect(plain.score).toBe(expectedScore(discipline, temperament, 0));
    // The rest of the breakdown is untouched.
    const { fragilePercent: _a, ...fragileRest } = fragile.breakdown;
    const { fragilePercent: _b, ...plainRest } = plain.breakdown;
    expect(fragileRest).toEqual(plainRest);
  });
});

describe('Fragile that is not active is inert in all twelve disciplines', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Fragile': { positive: [], negative: [], hidden: ['fragile'], dormant: [] },
    'dormant Fragile': { positive: [], negative: [], hidden: [], dormant: ['fragile'] },
    'Fragile listed both hidden and negative (corrupt row)': {
      positive: [],
      negative: ['fragile'],
      hidden: ['fragile'],
      dormant: [],
    },
    'another negative trait': { positive: [], negative: ['fearful'], hidden: [], dormant: [] },
    'Fragile in the positive list (wrong polarity)': {
      positive: ['fragile'],
      negative: [],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(ownerList)(`${name}: %s`, discipline => {
      const { score, breakdown } = scoreOne(discipline, modifiers, 'Calm');
      expect(breakdown.fragilePercent).toBe(0);
      expect(score).toBe(expectedScore(discipline, 'Calm', 0));
    });
  }
  it('hasActiveFragile is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveFragile(modifiers)).toBe(false);
    }
    expect(hasActiveFragile(active)).toBe(true);
  });
});

describe('the term is -1 once, in the percent sum', () => {
  it('draws one roll, records -1, and does not stack with other percents', () => {
    const { score, breakdown, rngCalls } = scoreOne('Racing', active, 'Calm');
    expect(rngCalls.count).toBe(1);
    expect(breakdown.fragilePercent).toBe(fragilePenaltyPercent);
    expect(breakdown.luckPercent).toBe(5);
    expect(score).toBe(expectedScore('Racing', 'Calm', -1));
  });

  it('the rule gives -1 only for an active Fragile in a listed discipline; conformation and parade get 0', () => {
    expect(fragilePercent({ discipline: 'Racing', active: true })).toBe(-1);
    expect(fragilePercent({ discipline: 'Racing', active: false })).toBe(0);
    expect(fragilePercent({ discipline: 'Dressage', active: true })).toBe(0);
    expect(fragilePercent({ discipline: 'Conformation', active: true })).toBe(0);
    expect(fragilePercent({ discipline: 'Parade', active: true })).toBe(0);
  });
});

describe('Fragile changes nothing about health, stress or injury', () => {
  it('the health fields on the horse are not touched by scoring', () => {
    const horse = {
      id: 1,
      name: 'TestFixture-fragile',
      temperament: 'Calm',
      epigeneticModifiers: active,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      ...flat(100),
    };
    const before = JSON.stringify(horse);
    scoreShowEntries({
      show: { id: 0, discipline: 'Racing' },
      entries: [{ horseId: 1, horse }],
      assignmentByHorseId: new Map(),
      rng: rollFive,
    });
    expect(JSON.stringify(horse)).toBe(before);
  });
});
