/**
 * fearfulRiderPenalty.test.mjs (Equoria-04snf)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): an active Fearful
 * horse scores -3% in a ridden show when the rider assigned to it is Daring or Competitive.
 * An Intuitive rider (the canonical stand-in for the "Confident rider" Equoria never had)
 * overcomes it: 0. A Methodical rider is neutral: 0. No rider: 0. Hidden or dormant Fearful
 * is inert. Conformation and parade never use a horse's normal traits (Q-DESK-450). The
 * term is its own percent, applied once in the live scorer (scoreShowEntries), and it is one
 * of the negative-trait penalties an active Resilient can cancel.
 *
 * All ten stats equal 100 and the horse has no trained value or tack, so the base is 100.
 * Health is Good (0%), the rng is fixed to roll 5 (+5% luck), and every rider is a Rookie
 * with 0 prestige, so the rider percent is the discipline affinity alone:
 * score = round(100 x (1 + (5 + temperament + rider + terms) / 100)).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, temperamentPercent } from '../rules/disciplineRules.mjs';
import {
  fearfulPenaltyPercent,
  fearfulPercent,
  fearfulUnsettlingRiderPersonalities,
  hasActiveFearful,
  isUnsettlingRider,
} from '../rules/fearfulRiderPenalty.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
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
const unsettling = new Set(['daring', 'competitive']);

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

function scoreOne(discipline, epigeneticModifiers, assignedRider, { showType } = {}) {
  const rngCalls = { count: 0 };
  const assignmentByHorseId =
    assignedRider === undefined ? new Map() : new Map([[1, { riderId: 9, rider: assignedRider }]]);
  const show = showType === undefined ? { id: 0, discipline } : { id: 0, discipline, showType };
  const [result] = scoreShowEntries({
    show,
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-fearful',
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
const active = { positive: [], negative: ['fearful'], hidden: [], dormant: [] };

function expectedScore(discipline, riderPercent, extraTerms) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + riderPercent + extraTerms) / 100));
}

describe('Fearful is a canonical trait', () => {
  it('is a canonical, negative, common trait', () => {
    expect(getTraitDefinition('fearful')).toMatchObject({ type: 'negative', rarity: 'common' });
  });

  it('its description makes no stress claim', () => {
    expect(getTraitDefinition('fearful').description ?? '').not.toMatch(/stress/i);
  });

  it('the rule names exactly the owner numbers: -3 with Daring or Competitive riders', () => {
    expect(fearfulPenaltyPercent).toBe(-3);
    expect([...fearfulUnsettlingRiderPersonalities].sort()).toEqual(['competitive', 'daring']);
  });
});

describe('active Fearful, every rider personality in every canonical discipline (table driven)', () => {
  const cases = competitionDisciplines.flatMap(d => riderPersonalities.map(p => [d, p]));
  it.each(cases)('%s with a %s rider', (discipline, personality) => {
    const term = unsettling.has(personality) ? -3 : 0;
    const plain = scoreOne(discipline, none, rider(personality));
    const fearful = scoreOne(discipline, active, rider(personality));
    expect(fearful.breakdown.fearfulPercent).toBe(term);
    expect(plain.breakdown.fearfulPercent).toBe(0);
    // The rider's own percent (affinity) is the same whether or not the horse is Fearful.
    expect(fearful.breakdown.riderPercent).toBe(plain.breakdown.riderPercent);
    expect(fearful.score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, term));
    expect(plain.score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, 0));
    // The rest of the breakdown is untouched.
    const { fearfulPercent: _a, ...fearfulRest } = fearful.breakdown;
    const { fearfulPercent: _b, ...plainRest } = plain.breakdown;
    expect(fearfulRest).toEqual(plainRest);
  });
});

describe('Intuitive and Methodical riders, and no rider, give no Fearful penalty', () => {
  it('an Intuitive rider overcomes the penalty: 0, in every discipline', () => {
    for (const discipline of competitionDisciplines) {
      expect(scoreOne(discipline, active, rider('intuitive')).breakdown.fearfulPercent).toBe(0);
    }
  });

  it('a Methodical rider is neutral: 0, in every discipline', () => {
    for (const discipline of competitionDisciplines) {
      expect(scoreOne(discipline, active, rider('methodical')).breakdown.fearfulPercent).toBe(0);
    }
  });

  it('no rider assignment at all', () => {
    const { score, breakdown } = scoreOne('Show Jumping', active, undefined);
    expect(breakdown.fearfulPercent).toBe(0);
    expect(score).toBe(expectedScore('Show Jumping', 0, 0));
  });

  it('an assignment whose rider row is missing', () => {
    expect(scoreOne('Show Jumping', active, null).breakdown.fearfulPercent).toBe(0);
  });

  it('a retired Daring or Competitive rider no longer unsettles it', () => {
    for (const p of ['daring', 'competitive']) {
      expect(scoreOne('Show Jumping', active, rider(p, { retired: true })).breakdown.fearfulPercent).toBe(0);
    }
  });

  it('isUnsettlingRider matches only a working Daring or Competitive rider', () => {
    expect(isUnsettlingRider(rider('daring'))).toBe(true);
    expect(isUnsettlingRider(rider('competitive'))).toBe(true);
    expect(isUnsettlingRider(rider('methodical'))).toBe(false);
    expect(isUnsettlingRider(rider('intuitive'))).toBe(false);
    expect(isUnsettlingRider(rider('daring', { retired: true }))).toBe(false);
    expect(isUnsettlingRider(rider('Daring'))).toBe(false);
    expect(isUnsettlingRider(null)).toBe(false);
    expect(isUnsettlingRider(undefined)).toBe(false);
    expect(isUnsettlingRider({})).toBe(false);
  });
});

describe('Fearful that is not active is inert, even with a Daring rider', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Fearful': { positive: [], negative: [], hidden: ['fearful'], dormant: [] },
    'dormant Fearful': { positive: [], negative: [], hidden: [], dormant: ['fearful'] },
    'Fearful listed both hidden and negative (corrupt row)': {
      positive: [],
      negative: ['fearful'],
      hidden: ['fearful'],
      dormant: [],
    },
    'Fearful listed both negative and dormant (corrupt row)': {
      positive: [],
      negative: ['fearful'],
      hidden: [],
      dormant: ['fearful'],
    },
    'Fearful in the positive list (wrong polarity)': {
      positive: ['fearful'],
      negative: [],
      hidden: [],
      dormant: [],
    },
    // Insecure shares the rider rule's wording but has its own bead (Equoria-r9t0h): this
    // rule never reads it.
    'another negative trait': { positive: [], negative: ['insecure'], hidden: [], dormant: [] },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(competitionDisciplines)(`${name}: %s`, discipline => {
      const plain = scoreOne(discipline, none, rider('daring'));
      const { score, breakdown } = scoreOne(discipline, modifiers, rider('daring'));
      expect(breakdown.fearfulPercent).toBe(0);
      // Equoria-r9t0h. OLD CONTRACT: an active Insecure scored exactly like a plain horse.
      // NEW RULING (Q-DESK-513 A, 2026-12-07): Insecure carries its own -3% with a Daring
      // rider, on its own insecurePercent term. Fearful's term is still 0 here, and the score
      // differs from the plain horse by Insecure's own term only.
      expect(score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, breakdown.insecurePercent));
    });
  }
  it('hasActiveFearful is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveFearful(modifiers)).toBe(false);
    }
    expect(hasActiveFearful(active)).toBe(true);
  });
});

describe('ridden shows only (Q-DESK-450)', () => {
  it('a conformation or parade show gives 0 whatever its discipline name', () => {
    for (const showType of ['conformation', 'parade']) {
      expect(fearfulPercent({ discipline: 'Show Jumping', active: true, rider: rider('daring'), showType })).toBe(0);
      expect(scoreOne('Show Jumping', active, rider('daring'), { showType }).breakdown.fearfulPercent).toBe(0);
    }
    expect(
      fearfulPercent({ discipline: 'Show Jumping', active: true, rider: rider('daring'), showType: 'ridden' }),
    ).toBe(-3);
  });

  it('a legacy discipline outside the 24 gives 0', () => {
    expect(fearfulPercent({ discipline: 'Conformation', active: true, rider: rider('daring') })).toBe(0);
    expect(fearfulPercent({ discipline: 'Underwater Polo', active: true, rider: rider('daring') })).toBe(0);
  });

  it('rejects anything but one options object with known keys', () => {
    expect(() => fearfulPercent('Show Jumping', true)).toThrow(TypeError);
    expect(() => fearfulPercent({ discipline: 'Show Jumping', active: 'yes' })).toThrow(TypeError);
    expect(() => fearfulPercent({ discipline: 'Show Jumping', active: true, groom: {} })).toThrow(TypeError);
  });

  it('an unknown show type fails loudly instead of being scored', () => {
    for (const unknown of ['', 'Ridden', 'exhibition']) {
      expect(() =>
        fearfulPercent({ discipline: 'Show Jumping', active: true, rider: rider('daring'), showType: unknown }),
      ).toThrow(/Unknown showType/);
    }
  });
});

describe('the term is -3 once, in the percent sum', () => {
  it('draws one roll, records -3 beside the rider affinity, and does not stack', () => {
    // Show Jumping: a Daring rider has a high affinity (+2); Calm is 0 there.
    const { score, breakdown, rngCalls } = scoreOne('Show Jumping', active, rider('daring'));
    expect(rngCalls.count).toBe(1);
    expect(breakdown).toMatchObject({ luckPercent: 5, riderPercent: 2, temperamentPercent: 0, fearfulPercent: -3 });
    expect(score).toBe(expectedScore('Show Jumping', 2, -3));
  });
});

describe('an active Resilient can cancel the Fearful penalty (Equoria-2014i)', () => {
  const withResilient = extra => ({
    positive: ['resilient'],
    negative: ['fearful', ...extra],
    hidden: [],
    dormant: [],
  });

  it('alone, Fearful is the penalty Resilient cancels', () => {
    const { score, breakdown } = scoreOne('Show Jumping', withResilient([]), rider('daring'));
    expect(breakdown.fearfulPercent).toBe(0);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'fearful', percent: -3 });
    expect(score).toBe(expectedScore('Show Jumping', 2, 0));
  });

  it('beside Excitable (-3 in Dressage), the tie goes to the lowest id: Excitable is cancelled, Fearful stays', () => {
    const { breakdown } = scoreOne('Dressage', withResilient(['excitable']), rider('competitive'));
    expect(breakdown.excitablePercent).toBe(0);
    expect(breakdown.fearfulPercent).toBe(-3);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'excitable', percent: -3 });
  });

  it('beside Fragile (-1 in Racing), the larger Fearful -3 is cancelled and Fragile stays', () => {
    const { breakdown } = scoreOne('Racing', withResilient(['fragile']), rider('daring'));
    expect(breakdown.fearfulPercent).toBe(0);
    expect(breakdown.fragilePercent).toBe(-1);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'fearful', percent: -3 });
  });

  it('with an Intuitive rider there is no Fearful penalty, so Resilient has nothing of Fearful to cancel', () => {
    const { breakdown } = scoreOne('Show Jumping', withResilient([]), rider('intuitive'));
    expect(breakdown.fearfulPercent).toBe(0);
    expect(breakdown.resilientCancelled).toBeNull();
  });
});

// Old contract: no discipline listed Fearful, because its penalty follows the rider and not the
// discipline. Ruling Q-DESK-599 A (2026-12-11): a show's list names every trait that changes the
// score there, and a Daring or Competitive rider makes Fearful take 3% in every discipline.
describe('the discipline listing names Fearful wherever it can change the score', () => {
  it('every discipline lists Fearful as detrimental', () => {
    for (const discipline of competitionDisciplines) {
      expect(getDisciplineConfig(discipline).detrimental).toContain('fearful');
    }
  });
});
