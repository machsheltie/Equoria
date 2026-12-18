/**
 * resilientCancellation.test.mjs (Equoria-2014i)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): Resilient (Rare,
 * positive) "cancels one bad-trait effect". At each show entry (one outcome), when the horse's
 * active Resilient meets one or more applicable negative-trait penalty terms, exactly one is
 * cancelled: the one with the greatest magnitude, ties broken by the stored trait id. Every
 * other penalty stays. The cancelled trait and its figure are recorded in the staff-only score
 * inputs (resilientCancelled); the trait itself is never removed, hidden or switched off.
 *
 * Resilient is not a score bonus: with no applicable penalty it changes nothing, in every
 * discipline. It never cancels the temperament term (temperament is not a trait), a hidden or
 * dormant Resilient is inert, and conformation and parade never use a horse's normal traits
 * (Q-DESK-450). Its other effect, no staff-personality clash from Strict grooms or Competitive
 * riders and trainers, is in horses/services/staffFamiliarityRules.mjs.
 *
 * The live negative-trait show penalties today are Fragile (-1% in twelve strenuous
 * disciplines) and Excitable (-3% in eleven calm or precise ones); Eventing carries both.
 *
 * All ten stats equal 100 and the horse has no trained value, tack or rider, so the base is
 * 100. Health is Good (0%) and the rng is fixed to roll 5 (+5% luck). Temperament Steady is 0
 * in Eventing and Show Jumping: score = round(100 x (1 + (5 + trait terms) / 100)).
 *
 * The scorer is pure; the same branches run against the real database in
 * resilientSettlement.integration.test.mjs.
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, temperamentMatrix } from '../rules/disciplineRules.mjs';
import { getDisciplineConfig } from '../rules/disciplineConfig.mjs';
import { hasActiveResilient, resilientCancellation, resilientTraitKey } from '../rules/resilientCancellation.mjs';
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

const traits = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) => ({
  positive,
  negative,
  hidden,
  dormant,
});
const bothPenalties = traits({ negative: ['fragile', 'excitable'] });
const withResilient = ({ positive = [], negative = [], hidden = [], dormant = [] } = {}) =>
  traits({ positive: ['resilient', ...positive], negative, hidden, dormant });

function horseOf(id, temperament, epigeneticModifiers) {
  return {
    id,
    name: `TestFixture-resilient-${id}`,
    temperament,
    epigeneticModifiers,
    ...careForHealth('Good'),
    lastFedDate: new Date(),
    ...flat(100),
  };
}

function scoreOne(discipline, temperament, epigeneticModifiers, showType) {
  const horse = horseOf(1, temperament, epigeneticModifiers);
  const [result] = scoreShowEntries({
    show: { id: 0, discipline, ...(showType === undefined ? {} : { showType }) },
    entries: [{ horseId: 1, horse }],
    assignmentByHorseId: new Map(),
    rng: rollFive,
  });
  return { ...result, horse };
}

const ridden = penalties => resilientCancellation({ active: true, penalties, showType: 'ridden' });

describe('Resilient is the canonical trait', () => {
  it('is a canonical, positive, Rare trait named Resilient', () => {
    expect(resilientTraitKey).toBe('resilient');
    expect(getTraitDefinition('resilient')).toMatchObject({
      label: 'Resilient',
      type: 'positive',
      rarity: 'rare',
    });
  });

  it("Resilient's player definition hides the rarity and makes no stress, injury or recovery claim", () => {
    const definition = playerTraitDefinition('resilient');
    expect(definition).not.toHaveProperty('rarity');
    expect(JSON.stringify(definition)).not.toMatch(/stress|injur|recover|burnout|weather/i);
  });

  // Old contract: GET /competition/disciplines never listed Resilient, which has no discipline of
  // its own. Ruling Q-DESK-599 A (2026-12-11): a show's list names every trait that changes the
  // score there, and Resilient gives back a penalty (Fearful, Insecure, Skittish) in every one.
  it('GET /competition/disciplines lists Resilient as a benefit in every discipline', () => {
    for (const discipline of competitionDisciplines) {
      expect(getDisciplineConfig(discipline).beneficial).toContain('resilient');
      expect(getDisciplineConfig(discipline).detrimental).not.toContain('resilient');
    }
  });
});

describe('resilientCancellation: exactly one applicable penalty per outcome', () => {
  it('one applicable penalty is cancelled', () => {
    expect(ridden({ fragile: -1 })).toEqual({
      terms: { fragile: 0 },
      cancelled: { trait: 'fragile', percent: -1 },
    });
  });

  it('of several, the one with the greatest magnitude is cancelled and the rest remain', () => {
    expect(ridden({ fragile: -1, excitable: -3 })).toEqual({
      terms: { fragile: -1, excitable: 0 },
      cancelled: { trait: 'excitable', percent: -3 },
    });
    expect(ridden({ excitable: -3, fragile: -1, skittish: -5 })).toEqual({
      terms: { excitable: -3, fragile: -1, skittish: 0 },
      cancelled: { trait: 'skittish', percent: -5 },
    });
  });

  it('a tie in magnitude goes to the lowest stored trait id; the tied others remain', () => {
    expect(ridden({ insecure: -3, fearful: -3, excitable: -3 })).toEqual({
      terms: { insecure: -3, fearful: -3, excitable: 0 },
      cancelled: { trait: 'excitable', percent: -3 },
    });
    expect(ridden({ skittish: -3, insecure: -3, fearful: -3 })).toEqual({
      terms: { skittish: -3, insecure: -3, fearful: 0 },
      cancelled: { trait: 'fearful', percent: -3 },
    });
    // Key order never decides it.
    expect(ridden({ fearful: -3, skittish: -3 }).cancelled).toEqual({ trait: 'fearful', percent: -3 });
    expect(ridden({ skittish: -3, fearful: -3 }).cancelled).toEqual({ trait: 'fearful', percent: -3 });
  });

  it('a penalty that does not apply here (0) is never the one cancelled', () => {
    expect(ridden({ fragile: -1, excitable: 0 })).toEqual({
      terms: { fragile: 0, excitable: 0 },
      cancelled: { trait: 'fragile', percent: -1 },
    });
    expect(ridden({ fragile: 0, excitable: 0 })).toEqual({
      terms: { fragile: 0, excitable: 0 },
      cancelled: null,
    });
    expect(ridden({})).toEqual({ terms: {}, cancelled: null });
  });

  it('an inactive Resilient changes nothing', () => {
    expect(
      resilientCancellation({ active: false, penalties: { fragile: -1, excitable: -3 }, showType: 'ridden' }),
    ).toEqual({ terms: { fragile: -1, excitable: -3 }, cancelled: null });
  });

  it('conformation and parade change nothing (Q-DESK-450)', () => {
    for (const showType of ['conformation', 'parade']) {
      expect(resilientCancellation({ active: true, penalties: { fragile: -1 }, showType })).toEqual({
        terms: { fragile: -1 },
        cancelled: null,
      });
    }
  });

  it('never cancels more than one, whatever the mix', () => {
    const negatives = ['excitable', 'fearful', 'fragile', 'insecure', 'skittish', 'aloof'];
    for (let mask = 1; mask < 2 ** negatives.length; mask += 1) {
      const penalties = Object.fromEntries(
        negatives.filter((_, i) => mask & (1 << i)).map((trait, i) => [trait, -((i % 3) + 1)]),
      );
      const { terms, cancelled } = ridden(penalties);
      const changed = Object.keys(penalties).filter(trait => terms[trait] !== penalties[trait]);
      expect(changed).toEqual([cancelled.trait]);
      expect(Object.keys(terms).sort()).toEqual(Object.keys(penalties).sort());
    }
  });

  it('does not modify the penalties it is given', () => {
    const penalties = Object.freeze({ fragile: -1, excitable: -3 });
    ridden(penalties);
    expect(penalties).toEqual({ fragile: -1, excitable: -3 });
  });

  it('rejects a positional call, a stray option, a non-boolean active and an unknown showType', () => {
    expect(() => resilientCancellation(true, { fragile: -1 })).toThrow(TypeError);
    expect(() => resilientCancellation({ active: true, penalties: {}, showType: 'ridden' }, 'extra')).toThrow(
      TypeError,
    );
    expect(() => resilientCancellation({ active: true, penalties: {}, discipline: 'Eventing' })).toThrow(TypeError);
    expect(() => resilientCancellation({ active: 'yes', penalties: {} })).toThrow(TypeError);
    expect(() => resilientCancellation({ active: true, penalties: {}, showType: 'gymkhanaNight' })).toThrow(
      /Unknown showType/,
    );
  });

  it('accepts only negative roster traits with a finite, non-positive figure', () => {
    for (const penalties of [
      null,
      [],
      { brave: -1 },
      { resilient: -1 },
      { stressed: -1 },
      { fragile: Number.NaN },
      { fragile: '-1' },
      { fragile: 2 },
    ]) {
      expect(() => ridden(penalties)).toThrow(TypeError);
    }
  });
});

describe('hasActiveResilient: only a revealed, switched-on Resilient counts', () => {
  it.each([
    ['active', withResilient(), true],
    ['hidden', traits({ hidden: ['resilient'] }), false],
    ['dormant', traits({ dormant: ['resilient'] }), false],
    ['listed positive but still hidden', traits({ positive: ['resilient'], hidden: ['resilient'] }), false],
    ['listed positive but dormant', traits({ positive: ['resilient'], dormant: ['resilient'] }), false],
    ['absent', traits(), false],
    ['a missing column', null, false],
  ])('%s: %s', (_state, modifiers, expected) => {
    expect(hasActiveResilient(modifiers)).toBe(expected);
  });
});

describe('Resilient in the show score', () => {
  it('the live tables make Eventing carry both penalties and Show Jumping only Fragile; Steady is 0 in both', () => {
    expect(scoreOne('Eventing', 'Steady', bothPenalties).breakdown).toMatchObject({
      fragilePercent: -1,
      excitablePercent: -3,
    });
    expect(scoreOne('Show Jumping', 'Steady', bothPenalties).breakdown).toMatchObject({
      fragilePercent: -1,
      excitablePercent: 0,
    });
    expect(temperamentMatrix.Eventing.Steady).toBe(0);
    expect(temperamentMatrix['Show Jumping'].Steady).toBe(0);
  });

  it('Eventing, Fragile and Excitable: Resilient cancels the -3 and the -1 stays (105 / 101 / 104)', () => {
    const plain = scoreOne('Eventing', 'Steady', traits());
    const control = scoreOne('Eventing', 'Steady', bothPenalties);
    const resilient = scoreOne('Eventing', 'Steady', withResilient({ negative: ['fragile', 'excitable'] }));
    expect(plain.score).toBe(105);
    expect(control.score).toBe(101);
    expect(control.breakdown.resilientCancelled).toBeNull();
    expect(resilient.score).toBe(104);
    expect(resilient.breakdown).toMatchObject({
      fragilePercent: -1,
      excitablePercent: 0,
      resilientCancelled: { trait: 'excitable', percent: -3 },
    });
  });

  it('a lone applicable penalty is cancelled: Fragile in Eventing, and Fragile in Show Jumping where Excitable does not apply', () => {
    const fragileOnly = scoreOne('Eventing', 'Steady', withResilient({ negative: ['fragile'] }));
    expect(fragileOnly.score).toBe(105);
    expect(fragileOnly.breakdown).toMatchObject({
      fragilePercent: 0,
      resilientCancelled: { trait: 'fragile', percent: -1 },
    });
    const showJumping = scoreOne('Show Jumping', 'Steady', withResilient({ negative: ['fragile', 'excitable'] }));
    expect(showJumping.score).toBe(105);
    expect(showJumping.breakdown).toMatchObject({
      fragilePercent: 0,
      excitablePercent: 0,
      resilientCancelled: { trait: 'fragile', percent: -1 },
    });
  });

  it('is never a score bonus: with no penalty to cancel, every discipline scores as without it', () => {
    for (const discipline of competitionDisciplines) {
      for (const temperament of ['Steady', 'Nervous', 'Bold']) {
        const plain = scoreOne(discipline, temperament, traits());
        const resilient = scoreOne(discipline, temperament, withResilient());
        expect(resilient.score).toBe(plain.score);
        expect(resilient.breakdown).toEqual(plain.breakdown);
        expect(resilient.breakdown.resilientCancelled).toBeNull();
      }
    }
  });

  it('never cancels the temperament term: a Nervous horse keeps its -5 in Dressage', () => {
    const nervous = scoreOne('Dressage', 'Nervous', withResilient());
    expect(nervous.breakdown).toMatchObject({ temperamentPercent: -5, resilientCancelled: null });
    expect(nervous.score).toBe(100);
  });

  it('works beside Confident: Confident lifts the Nervous -5, Resilient cancels Excitable, each once', () => {
    const both = scoreOne(
      'Dressage',
      'Nervous',
      traits({ positive: ['confident', 'resilient'], negative: ['excitable'] }),
    );
    expect(both.breakdown).toMatchObject({
      matrixTemperamentPercent: -5,
      temperamentPercent: 0,
      excitablePercent: 0,
      resilientCancelled: { trait: 'excitable', percent: -3 },
    });
    expect(both.score).toBe(105);
  });

  it.each([
    ['hidden', traits({ negative: ['fragile', 'excitable'], hidden: ['resilient'] })],
    ['dormant', traits({ negative: ['fragile', 'excitable'], dormant: ['resilient'] })],
    [
      'listed positive but still hidden',
      traits({ positive: ['resilient'], negative: ['fragile', 'excitable'], hidden: ['resilient'] }),
    ],
    [
      'listed positive but dormant',
      traits({ positive: ['resilient'], negative: ['fragile', 'excitable'], dormant: ['resilient'] }),
    ],
  ])('a %s Resilient is inert: both penalties stay', (_state, modifiers) => {
    const result = scoreOne('Eventing', 'Steady', modifiers);
    expect(result.score).toBe(101);
    expect(result.breakdown).toMatchObject({
      fragilePercent: -1,
      excitablePercent: -3,
      resilientCancelled: null,
    });
  });

  it('each entry is its own outcome: two Resilient horses in one show each cancel their own penalty', () => {
    const results = scoreShowEntries({
      show: { id: 0, discipline: 'Eventing' },
      entries: [
        { horseId: 1, horse: horseOf(1, 'Steady', withResilient({ negative: ['fragile', 'excitable'] })) },
        { horseId: 2, horse: horseOf(2, 'Steady', withResilient({ negative: ['fragile'] })) },
        { horseId: 3, horse: horseOf(3, 'Steady', bothPenalties) },
      ],
      assignmentByHorseId: new Map(),
      rng: rollFive,
    });
    expect(results.map(r => r.score)).toEqual([104, 105, 101]);
    expect(results.map(r => r.breakdown.resilientCancelled)).toEqual([
      { trait: 'excitable', percent: -3 },
      { trait: 'fragile', percent: -1 },
      null,
    ]);
  });

  it('a parade row is never touched (Q-DESK-450)', () => {
    const parade = scoreOne('Eventing', 'Steady', withResilient({ negative: ['fragile', 'excitable'] }), 'parade');
    expect(parade.breakdown).toMatchObject({ fragilePercent: 0, excitablePercent: 0, resilientCancelled: null });
  });

  it("scoring leaves the horse's trait column exactly as it was: the cancelled trait is still carried", () => {
    const modifiers = withResilient({ negative: ['fragile', 'excitable'] });
    const before = JSON.parse(JSON.stringify(modifiers));
    const { horse } = scoreOne('Eventing', 'Steady', modifiers);
    expect(horse.epigeneticModifiers).toEqual(before);
  });
});
