/**
 * insecureRiderPenalty.test.mjs (Equoria-r9t0h)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): an active Insecure
 * horse scores -3% in a ridden show when the rider assigned to it is Daring or Competitive.
 * An Intuitive or Methodical rider adds 0; no rider adds 0. Hidden or dormant Insecure is
 * inert. Conformation and parade never use a horse's normal traits (Q-DESK-450). The term is
 * its own percent, applied once in the live scorer (scoreShowEntries), separate from
 * Fearful's, and it is one of the negative-trait penalties an active Resilient can cancel.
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
import { hasActiveInsecure, insecurePenaltyPercent, insecurePercent } from '../rules/insecureRiderPenalty.mjs';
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
          name: 'TestFixture-insecure',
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
const active = { positive: [], negative: ['insecure'], hidden: [], dormant: [] };

function expectedScore(discipline, riderPercent, extraTerms) {
  const t = temperamentPercent(discipline, temperament);
  return Math.round(100 * (1 + (5 + t + riderPercent + extraTerms) / 100));
}

describe('Insecure is a canonical trait', () => {
  it('is a canonical, negative, common trait', () => {
    expect(getTraitDefinition('insecure')).toMatchObject({
      label: 'Insecure',
      type: 'negative',
      rarity: 'common',
    });
  });

  it('the rule names exactly the owner number: -3', () => {
    expect(insecurePenaltyPercent).toBe(-3);
  });
});

describe('active Insecure, every rider personality in every canonical discipline (table driven)', () => {
  const cases = competitionDisciplines.flatMap(d => riderPersonalities.map(p => [d, p]));
  it.each(cases)('%s with a %s rider', (discipline, personality) => {
    const term = unsettling.has(personality) ? -3 : 0;
    const plain = scoreOne(discipline, none, rider(personality));
    const insecure = scoreOne(discipline, active, rider(personality));
    expect(insecure.breakdown.insecurePercent).toBe(term);
    expect(plain.breakdown.insecurePercent).toBe(0);
    // The rider's own percent (affinity) is the same whether or not the horse is Insecure.
    expect(insecure.breakdown.riderPercent).toBe(plain.breakdown.riderPercent);
    expect(insecure.score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, term));
    expect(plain.score).toBe(expectedScore(discipline, plain.breakdown.riderPercent, 0));
    // The rest of the breakdown is untouched.
    const { insecurePercent: _a, ...insecureRest } = insecure.breakdown;
    const { insecurePercent: _b, ...plainRest } = plain.breakdown;
    expect(insecureRest).toEqual(plainRest);
  });
});

describe('Intuitive and Methodical riders, and no rider, give no Insecure penalty', () => {
  it('Intuitive and Methodical riders add 0 in every discipline', () => {
    for (const discipline of competitionDisciplines) {
      for (const p of ['intuitive', 'methodical']) {
        expect(scoreOne(discipline, active, rider(p)).breakdown.insecurePercent).toBe(0);
      }
    }
  });

  it('no rider assignment at all, or an assignment whose rider row is missing', () => {
    const { score, breakdown } = scoreOne('Show Jumping', active, undefined);
    expect(breakdown.insecurePercent).toBe(0);
    expect(score).toBe(expectedScore('Show Jumping', 0, 0));
    expect(scoreOne('Show Jumping', active, null).breakdown.insecurePercent).toBe(0);
  });

  it('a retired Daring or Competitive rider no longer unsettles it', () => {
    for (const p of ['daring', 'competitive']) {
      expect(scoreOne('Show Jumping', active, rider(p, { retired: true })).breakdown.insecurePercent).toBe(0);
    }
  });

  it('a stored personality that is not exactly the canonical value does not count', () => {
    expect(scoreOne('Show Jumping', active, rider('Daring')).breakdown.insecurePercent).toBe(0);
  });
});

describe('Insecure that is not active is inert, even with a Daring rider', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Insecure': { positive: [], negative: [], hidden: ['insecure'], dormant: [] },
    'dormant Insecure': { positive: [], negative: [], hidden: [], dormant: ['insecure'] },
    'Insecure listed both hidden and negative (corrupt row)': {
      positive: [],
      negative: ['insecure'],
      hidden: ['insecure'],
      dormant: [],
    },
    'Insecure listed both negative and dormant (corrupt row)': {
      positive: [],
      negative: ['insecure'],
      hidden: [],
      dormant: ['insecure'],
    },
    'Insecure in the positive list (wrong polarity)': {
      positive: ['insecure'],
      negative: [],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(competitionDisciplines)(`${name}: %s`, discipline => {
      const plain = scoreOne(discipline, none, rider('daring'));
      const { score, breakdown } = scoreOne(discipline, modifiers, rider('daring'));
      expect(breakdown.insecurePercent).toBe(0);
      expect(score).toBe(plain.score);
    });
  }
  it('hasActiveInsecure is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveInsecure(modifiers)).toBe(false);
    }
    expect(hasActiveInsecure(active)).toBe(true);
  });
});

describe('ridden shows only (Q-DESK-450)', () => {
  it('a conformation or parade show gives 0 whatever its discipline name', () => {
    for (const showType of ['conformation', 'parade']) {
      expect(insecurePercent({ discipline: 'Show Jumping', active: true, rider: rider('daring'), showType })).toBe(0);
      expect(scoreOne('Show Jumping', active, rider('daring'), { showType }).breakdown.insecurePercent).toBe(0);
    }
    expect(
      insecurePercent({ discipline: 'Show Jumping', active: true, rider: rider('daring'), showType: 'ridden' }),
    ).toBe(-3);
  });

  it('a legacy discipline outside the 24 gives 0', () => {
    expect(insecurePercent({ discipline: 'Conformation', active: true, rider: rider('daring') })).toBe(0);
    expect(insecurePercent({ discipline: 'Underwater Polo', active: true, rider: rider('daring') })).toBe(0);
  });

  it('rejects anything but one options object with known keys', () => {
    expect(() => insecurePercent('Show Jumping', true)).toThrow(TypeError);
    expect(() => insecurePercent({ discipline: 'Show Jumping', active: 'yes' })).toThrow(TypeError);
    expect(() => insecurePercent({ discipline: 'Show Jumping', active: true, trainer: {} })).toThrow(TypeError);
  });

  it('an unknown show type fails loudly instead of being scored', () => {
    for (const unknown of ['', 'Ridden', 'exhibition']) {
      expect(() =>
        insecurePercent({ discipline: 'Show Jumping', active: true, rider: rider('daring'), showType: unknown }),
      ).toThrow(/Unknown showType/);
    }
  });
});

describe('the term is -3 once, in the percent sum', () => {
  it('draws one roll, records -3 beside the rider affinity, and does not stack', () => {
    // Show Jumping: a Daring rider has a high affinity (+2); Calm is 0 there.
    const { score, breakdown, rngCalls } = scoreOne('Show Jumping', active, rider('daring'));
    expect(rngCalls.count).toBe(1);
    expect(breakdown).toMatchObject({ luckPercent: 5, riderPercent: 2, temperamentPercent: 0, insecurePercent: -3 });
    expect(score).toBe(expectedScore('Show Jumping', 2, -3));
  });

  it('beside an active Fearful, each trait carries its own -3 term', () => {
    const both = { positive: [], negative: ['fearful', 'insecure'], hidden: [], dormant: [] };
    const { score, breakdown } = scoreOne('Show Jumping', both, rider('competitive'));
    expect(breakdown).toMatchObject({ fearfulPercent: -3, insecurePercent: -3 });
    expect(score).toBe(expectedScore('Show Jumping', breakdown.riderPercent, -6));
    // An Intuitive rider overcomes Fearful's penalty only; Insecure has none with Intuitive anyway.
    expect(scoreOne('Show Jumping', both, rider('intuitive')).breakdown).toMatchObject({
      fearfulPercent: 0,
      insecurePercent: 0,
    });
  });
});

describe('an active Resilient can cancel the Insecure penalty (Equoria-2014i)', () => {
  const withResilient = extra => ({
    positive: ['resilient'],
    negative: ['insecure', ...extra],
    hidden: [],
    dormant: [],
  });

  it('alone, Insecure is the penalty Resilient cancels', () => {
    const { score, breakdown } = scoreOne('Show Jumping', withResilient([]), rider('daring'));
    expect(breakdown.insecurePercent).toBe(0);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'insecure', percent: -3 });
    expect(score).toBe(expectedScore('Show Jumping', 2, 0));
  });

  it('beside Fearful (-3 too), the tie goes to the lowest id: Fearful is cancelled, Insecure stays', () => {
    const { breakdown } = scoreOne('Show Jumping', withResilient(['fearful']), rider('daring'));
    expect(breakdown.fearfulPercent).toBe(0);
    expect(breakdown.insecurePercent).toBe(-3);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'fearful', percent: -3 });
  });

  it('beside Fragile (-1 in Racing), the larger Insecure -3 is cancelled and Fragile stays', () => {
    const { breakdown } = scoreOne('Racing', withResilient(['fragile']), rider('daring'));
    expect(breakdown.insecurePercent).toBe(0);
    expect(breakdown.fragilePercent).toBe(-1);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'insecure', percent: -3 });
  });

  it('with a Methodical rider there is no Insecure penalty, so Resilient has nothing to cancel', () => {
    const { breakdown } = scoreOne('Show Jumping', withResilient([]), rider('methodical'));
    expect(breakdown.insecurePercent).toBe(0);
    expect(breakdown.resilientCancelled).toBeNull();
  });
});

// Old contract: no discipline listed Insecure, because its penalty follows the rider and not the
// discipline. Ruling Q-DESK-599 A (2026-12-11): a show's list names every trait that changes the
// score there, and a Daring or Competitive rider makes Insecure take 3% in every discipline.
describe('the discipline listing names Insecure wherever it can change the score', () => {
  it('every discipline lists Insecure as detrimental, never as beneficial', () => {
    for (const discipline of competitionDisciplines) {
      expect(getDisciplineConfig(discipline).detrimental).toContain('insecure');
      expect(getDisciplineConfig(discipline).beneficial).not.toContain('insecure');
    }
  });
});
