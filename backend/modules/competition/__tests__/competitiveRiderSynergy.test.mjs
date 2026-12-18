/**
 * competitiveRiderSynergy.test.mjs (Equoria-8fvwf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-444): an active Competitive horse scores +3% in a ridden
 * show only when the rider assigned to it has the canonical Competitive personality; 0% with
 * a Daring, Methodical or Intuitive rider, or with no rider. Hidden or dormant Competitive is
 * inert, the term is its own percent applied once in the live scorer (scoreShowEntries),
 * separate from the rider's discipline-affinity bonus, and conformation never uses the
 * horse's traits.
 *
 * All ten stats equal 100 and the horse has no trained value or tack, so the base is 100.
 * Health is Good (0%), the rng is fixed to roll 5 (+5% luck), and every rider is a Rookie
 * with 0 prestige, so the rider percent is the discipline affinity alone (+2 high, +1
 * medium, 0 none): score = round(100 x (1 + (5 + temperament + rider + terms) / 100)).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, temperamentPercent } from '../rules/disciplineRules.mjs';
import {
  competitiveBonusPercent,
  competitivePercent,
  hasActiveCompetitive,
  isCompetitiveRider,
} from '../rules/competitiveRiderSynergy.mjs';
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
const riderPersonalities = ['daring', 'methodical', 'intuitive', 'competitive'];

const rider = (personality, extra = {}) => ({
  id: 9,
  firstName: 'TestFixture',
  lastName: `${personality}-rider`,
  personality,
  starLevel: 'rookie',
  prestige: 0,
  retired: false,
  ...extra,
});

function scoreOne(discipline, epigeneticModifiers, assignedRider) {
  const rngCalls = { count: 0 };
  const assignmentByHorseId =
    assignedRider === undefined ? new Map() : new Map([[1, { riderId: 9, rider: assignedRider }]]);
  const [result] = scoreShowEntries({
    show: { id: 0, discipline },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-competitive',
          temperament,
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...flat(100),
        },
      },
    ],
    assignmentByHorseId,
    rng: () => {
      rngCalls.count += 1;
      return rollFive();
    },
  });
  return { ...result, rngCalls };
}

const none = { positive: [], negative: [], hidden: [], dormant: [] };
const active = { positive: ['competitive'], negative: [], hidden: [], dormant: [] };

function expectedScore(discipline, riderPercent, extraTerms) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + riderPercent + extraTerms) / 100));
}

describe('Competitive is a canonical trait', () => {
  it('is a canonical, positive, ultra rare trait', () => {
    expect(getTraitDefinition('competitive')).toMatchObject({ type: 'positive', rarity: 'ultraRare' });
  });
});

describe('active Competitive, every rider personality in every canonical discipline (table driven)', () => {
  const cases = competitionDisciplines.flatMap(d => riderPersonalities.map(p => [d, p]));
  it.each(cases)('%s with a %s rider', (discipline, personality) => {
    const term = personality === 'competitive' ? 3 : 0;
    const plain = scoreOne(discipline, none, rider(personality));
    const competitive = scoreOne(discipline, active, rider(personality));
    expect(competitive.breakdown.competitivePercent).toBe(term);
    expect(plain.breakdown.competitivePercent).toBe(0);
    // The rider's own percent (affinity) is the same whether or not the horse is Competitive:
    // the trait never folds into it.
    expect(competitive.breakdown.riderPercent).toBe(plain.breakdown.riderPercent);
    expect(competitive.score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, term));
    expect(plain.score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, 0));
    // The rest of the breakdown is untouched.
    const { competitivePercent: _a, ...competitiveRest } = competitive.breakdown;
    const { competitivePercent: _b, ...plainRest } = plain.breakdown;
    expect(competitiveRest).toEqual(plainRest);
  });
});

describe('a missing or ineligible rider gives no Competitive bonus', () => {
  it('no rider assignment at all', () => {
    const { score, breakdown } = scoreOne('Show Jumping', active, undefined);
    expect(breakdown.competitivePercent).toBe(0);
    expect(breakdown.riderPercent).toBe(0);
    expect(score).toBe(expectedScore('Show Jumping', 0, 0));
  });

  it('an assignment whose rider row is missing', () => {
    const { breakdown } = scoreOne('Show Jumping', active, null);
    expect(breakdown.competitivePercent).toBe(0);
  });

  it('a retired Competitive rider', () => {
    const { breakdown } = scoreOne('Show Jumping', active, rider('competitive', { retired: true }));
    expect(breakdown.competitivePercent).toBe(0);
  });

  it('isCompetitiveRider matches only a working rider whose personality is competitive', () => {
    expect(isCompetitiveRider(rider('competitive'))).toBe(true);
    for (const p of ['daring', 'methodical', 'intuitive']) {
      expect(isCompetitiveRider(rider(p))).toBe(false);
    }
    expect(isCompetitiveRider(rider('competitive', { retired: true }))).toBe(false);
    expect(isCompetitiveRider(null)).toBe(false);
    expect(isCompetitiveRider(undefined)).toBe(false);
    expect(isCompetitiveRider({})).toBe(false);
  });
});

describe('Competitive that is not active is inert, even with a Competitive rider', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Competitive': { positive: [], negative: [], hidden: ['competitive'], dormant: [] },
    'dormant Competitive': { positive: [], negative: [], hidden: [], dormant: ['competitive'] },
    'Competitive listed both hidden and positive (corrupt row)': {
      positive: ['competitive'],
      negative: [],
      hidden: ['competitive'],
      dormant: [],
    },
    // Old contract: Brave stood in as a positive trait with no show effect. Owner ruling
    // 2026-12-07 (Q-DESK-513 A, Equoria-s5zpx) gave Brave its own +3% where Bold is +1, so
    // Affectionate (familiarity only, never a show score) stands in instead.
    'another positive trait': { positive: ['affectionate'], negative: [], hidden: [], dormant: [] },
    'Competitive in the negative list (wrong polarity)': {
      positive: [],
      negative: ['competitive'],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(competitionDisciplines)(`${name}: %s`, discipline => {
      const plain = scoreOne(discipline, none, rider('competitive'));
      const { score, breakdown } = scoreOne(discipline, modifiers, rider('competitive'));
      expect(breakdown.competitivePercent).toBe(0);
      expect(score).toBe(plain.score);
    });
  }
  it('hasActiveCompetitive is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveCompetitive(modifiers)).toBe(false);
    }
    expect(hasActiveCompetitive(active)).toBe(true);
  });
});

describe('the term is +3 once, beside the rider affinity and Biddable', () => {
  // Show Jumping: a Competitive rider has a high affinity (+2) and the matrix marks
  // Willing +1 (Biddable +3); Calm is 0 there.
  it('Competitive rider, Competitive and Biddable horse: 5 + 2 + 3 + 3, each once', () => {
    const both = { positive: ['competitive', 'biddable'], negative: [], hidden: [], dormant: [] };
    const { score, breakdown, rngCalls } = scoreOne('Show Jumping', both, rider('competitive'));
    expect(rngCalls.count).toBe(1);
    expect(breakdown).toMatchObject({
      luckPercent: 5,
      riderPercent: 2,
      temperamentPercent: 0,
      biddablePercent: 3,
      competitivePercent: competitiveBonusPercent,
    });
    expect(score).toBe(113);
    // The same rider on a horse with neither trait: luck + affinity only.
    expect(scoreOne('Show Jumping', none, rider('competitive')).score).toBe(107);
    // Competitive alone: luck + affinity + 3.
    expect(scoreOne('Show Jumping', active, rider('competitive')).score).toBe(110);
  });

  it('a Daring rider in Show Jumping keeps its own +2 affinity, and Competitive adds nothing', () => {
    const { score, breakdown } = scoreOne('Show Jumping', active, rider('daring'));
    expect(breakdown.riderPercent).toBe(2);
    expect(breakdown.competitivePercent).toBe(0);
    expect(score).toBe(107);
  });

  it('a row that lists Competitive twice still gets +3 once', () => {
    const twice = { positive: ['competitive', 'competitive'], negative: [], hidden: [], dormant: [] };
    const { score, breakdown } = scoreOne('Dressage', twice, rider('competitive'));
    expect(breakdown.competitivePercent).toBe(3);
    expect(score).toBe(expectedScore('Dressage', 0, 3));
  });

  // Old contract: a discipline outside the 24 scored on the flat five-stat base with this term at 0.
  // New ruling (Equoria-10u77.3): the scorer rejects it before any term is computed.
  it('a discipline outside the 24 is rejected by the scorer (was: a legacy discipline outside the 24 gets 0)', () => {
    expect(() => scoreOne('Legacy Trail Class', active, rider('competitive'))).toThrow(
      /unknown competition discipline/,
    );
  });
});

describe('conformation and parade never use Competitive (ruling 2026-12-07)', () => {
  it('the rule gives 0 for Conformation and Parade', () => {
    expect(competitivePercent({ discipline: 'Conformation', active: true, rider: rider('competitive') })).toBe(0);
    expect(competitivePercent({ discipline: 'Parade', active: true, rider: rider('competitive') })).toBe(0);
  });

  it('a conformation score is the same with and without an active Competitive', () => {
    const horse = modifiers => ({
      id: 1,
      name: 'TestFixture-competitive-conf',
      temperament: 'Driven',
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
    const competitive = score(horse(active));
    expect(plain.finalScore).toBeGreaterThan(0);
    expect(competitive).toEqual(plain);
  });
});

describe('scoring changes nothing on the horse or the rider', () => {
  it('the rows passed in are not mutated', () => {
    const horse = {
      id: 1,
      name: 'TestFixture-competitive',
      temperament,
      epigeneticModifiers: active,
      ...careForHealth('Good'),
      lastFedDate: new Date(),
      ...flat(100),
    };
    const assigned = rider('competitive');
    const before = JSON.stringify([horse, assigned]);
    scoreShowEntries({
      show: { id: 0, discipline: 'Dressage' },
      entries: [{ horseId: 1, horse }],
      assignmentByHorseId: new Map([[1, { riderId: 9, rider: assigned }]]),
      rng: rollFive,
    });
    expect(JSON.stringify([horse, assigned])).toBe(before);
  });
});
