/**
 * skittishStartlePenalty.test.mjs (Equoria-y1tql)
 *
 * Owner ruling 2026-12-07 (Q-DESK-513 A, approved as written in the bead): Skittish (Common,
 * negative) has a 20% chance of -5% in every show entry. This bead builds the ridden part
 * only: Conformation and Parade are Equoria-eoa84, waiting on Q-DESK-595, because Q-DESK-450
 * says those classes never use a horse's normal traits, so they get 0 here.
 *
 * The roll is one value in [0, 1) per entry, drawn from the scorer's own rng: below 0.20 the
 * entry carries -5%, otherwise 0. Every entry's luck is drawn first, in entry order, then one
 * startle roll for each entry with an active Skittish, so a Skittish horse never moves another
 * horse's luck. A hidden or dormant Skittish draws nothing and changes nothing. The term is
 * recorded as skittishPercent and is one of the penalties an active Resilient can cancel.
 *
 * All ten stats equal 100 with no trained value or tack (base 100), health Good (0%), Calm,
 * no rider: score = round(100 x (1 + (luck + temperament + terms) / 100)).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries } from '../services/competitionScoring.mjs';
import { competitionDisciplines, temperamentPercent } from '../rules/disciplineRules.mjs';
import {
  hasActiveSkittish,
  skittishPenaltyPercent,
  skittishPercent,
  skittishStartleApplies,
  skittishStartleChance,
} from '../rules/skittishStartlePenalty.mjs';
import { getTraitDefinition } from '../../traits/index.mjs';

const flat = v => ({
  speed: v,
  stamina: v,
  agility: v,
  balance: v,
  precision: v,
  intelligence: v,
  boldness: v,
  flexibility: v,
  obedience: v,
  focus: v,
});

const temperament = 'Calm';
const none = { positive: [], negative: [], hidden: [], dormant: [] };
const active = { positive: [], negative: ['skittish'], hidden: [], dormant: [] };

const horse = (id, epigeneticModifiers) => ({
  horseId: id,
  horse: {
    id,
    name: `TestFixture-skittish-${id}`,
    temperament,
    epigeneticModifiers,
    ...careForHealth('Good'),
    lastFedDate: new Date(),
    ...flat(100),
  },
});

/** An rng that answers `values` in order (then 0.5), counting its calls. */
function sequence(values) {
  const calls = { count: 0 };
  const rng = () => {
    const value = calls.count < values.length ? values[calls.count] : 0.5;
    calls.count += 1;
    return value;
  };
  return { rng, calls };
}

function scoreAll(discipline, modifiersList, values, { showType } = {}) {
  const { rng, calls } = sequence(values);
  const show = showType === undefined ? { id: 0, discipline } : { id: 0, discipline, showType };
  const scored = scoreShowEntries({
    show,
    entries: modifiersList.map((m, i) => horse(i + 1, m)),
    assignmentByHorseId: new Map(),
    rng,
  });
  return { scored, calls };
}

/** One entry: luck roll 0.4 (+5%), then `startle` as its startle roll when one is drawn. */
const scoreOne = (discipline, modifiers, startle, options) => {
  const { scored, calls } = scoreAll(discipline, [modifiers], [0.4, startle], options);
  return { ...scored[0], calls };
};

const expectedScore = (discipline, terms) =>
  Math.round(100 * (1 + (5 + temperamentPercent(discipline, temperament) + terms) / 100));

describe('Skittish is a canonical trait with the owner numbers', () => {
  it('is canonical, negative and Common', () => {
    expect(getTraitDefinition('skittish')).toMatchObject({ type: 'negative', rarity: 'common' });
  });

  it('its description makes no stress claim', () => {
    expect(getTraitDefinition('skittish').description ?? '').not.toMatch(/stress/i);
  });

  it('20% chance, -5%', () => {
    expect(skittishStartleChance).toBe(0.2);
    expect(skittishPenaltyPercent).toBe(-5);
  });
});

describe('the roll: below 0.20 startles (-5), 0.20 and above does not (0)', () => {
  const startles = [0, 0.1, 0.19, 0.19999999];
  const calm = [0.2, 0.2000001, 0.5, 0.99999999];

  it.each(startles)('roll %p gives -5', roll => {
    expect(skittishPercent({ discipline: 'Dressage', active: true, roll })).toBe(-5);
    const { score, breakdown } = scoreOne('Dressage', active, roll);
    expect(breakdown.skittishPercent).toBe(-5);
    expect(score).toBe(expectedScore('Dressage', -5));
  });

  it.each(calm)('roll %p gives 0', roll => {
    expect(skittishPercent({ discipline: 'Dressage', active: true, roll })).toBe(0);
    const { score, breakdown } = scoreOne('Dressage', active, roll);
    expect(breakdown.skittishPercent).toBe(0);
    expect(score).toBe(expectedScore('Dressage', 0));
  });

  it('a due roll that is not a number in [0, 1) fails loudly instead of being scored', () => {
    for (const roll of [null, undefined, -0.01, 1, 1.5, Number.NaN, '0.1']) {
      expect(() => skittishPercent({ discipline: 'Dressage', active: true, roll })).toThrow(TypeError);
    }
  });
});

describe('every ridden discipline, whatever the rider (table driven)', () => {
  it.each(competitionDisciplines)('%s: a startle is -5, beside an otherwise identical breakdown', discipline => {
    const plain = scoreOne(discipline, none, 0.1);
    const startled = scoreOne(discipline, active, 0.1);
    expect(startled.breakdown.skittishPercent).toBe(-5);
    expect(plain.breakdown.skittishPercent).toBe(0);
    expect(startled.score).toBe(expectedScore(discipline, -5));
    const { skittishPercent: _a, ...startledRest } = startled.breakdown;
    const { skittishPercent: _b, ...plainRest } = plain.breakdown;
    expect(startledRest).toEqual(plainRest);
  });

  it('the rider makes no difference: the rule takes no rider', () => {
    expect(() =>
      skittishPercent({ discipline: 'Dressage', active: true, roll: 0.1, rider: { personality: 'daring' } }),
    ).toThrow(TypeError);
  });
});

describe('Skittish that is not active is inert and draws no roll', () => {
  const inert = {
    'a null modifiers column': null,
    'hidden Skittish': { positive: [], negative: [], hidden: ['skittish'], dormant: [] },
    'dormant Skittish': { positive: [], negative: [], hidden: [], dormant: ['skittish'] },
    'Skittish listed both hidden and negative (corrupt row)': {
      positive: [],
      negative: ['skittish'],
      hidden: ['skittish'],
      dormant: [],
    },
    'Skittish listed both negative and dormant (corrupt row)': {
      positive: [],
      negative: ['skittish'],
      hidden: [],
      dormant: ['skittish'],
    },
    'Skittish in the positive list (wrong polarity)': {
      positive: ['skittish'],
      negative: [],
      hidden: [],
      dormant: [],
    },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it(`${name}: 0, one rng call (luck only), the plain horse's exact breakdown`, () => {
      const plain = scoreOne('Dressage', none, 0);
      const result = scoreOne('Dressage', modifiers, 0);
      expect(result.calls.count).toBe(1);
      expect(result.breakdown.skittishPercent).toBe(0);
      expect(result.breakdown).toEqual(plain.breakdown);
      expect(result.score).toBe(plain.score);
    });
  }

  it('hasActiveSkittish is false for each, and true for an active one', () => {
    for (const modifiers of Object.values(inert)) {
      expect(hasActiveSkittish(modifiers)).toBe(false);
    }
    expect(hasActiveSkittish(active)).toBe(true);
  });

  it('a hidden Skittish in the field leaves every other horse exactly as without it', () => {
    const hidden = { positive: [], negative: [], hidden: ['skittish'], dormant: [] };
    const values = [0.4, 0.15, 0.9, 0.05, 0.6];
    const withHidden = scoreAll('Dressage', [none, hidden, none], values).scored;
    const withPlain = scoreAll('Dressage', [none, none, none], values).scored;
    expect(withHidden.map(s => s.breakdown)).toEqual(withPlain.map(s => s.breakdown));
  });
});

describe('one stable roll per entry, drawn after every luck roll', () => {
  it('an active Skittish draws exactly one roll beside its luck roll', () => {
    expect(scoreOne('Dressage', active, 0.1).calls.count).toBe(2);
    expect(scoreOne('Dressage', active, 0.9).calls.count).toBe(2);
  });

  it("luck rolls come first, in entry order, so a Skittish horse never moves another horse's luck", () => {
    // Three entries: luck 0.0 (+1), 0.5 (+6), 0.9 (+10); then the two Skittish rolls in entry order.
    const { scored, calls } = scoreAll('Dressage', [active, none, active], [0, 0.5, 0.9, 0.1, 0.3]);
    expect(calls.count).toBe(5);
    expect(scored.map(s => s.breakdown.luckPercent)).toEqual([1, 6, 10]);
    expect(scored.map(s => s.breakdown.skittishPercent)).toEqual([-5, 0, 0]);
    const plainField = scoreAll('Dressage', [none, none, none], [0, 0.5, 0.9]).scored;
    expect(plainField.map(s => s.breakdown.luckPercent)).toEqual([1, 6, 10]);
  });

  it('the same rolls give the same terms: scoring is a pure function of the rolls', () => {
    const once = scoreAll('Dressage', [active, active], [0.4, 0.4, 0.1, 0.7]).scored;
    const again = scoreAll('Dressage', [active, active], [0.4, 0.4, 0.1, 0.7]).scored;
    expect(once.map(s => s.breakdown)).toEqual(again.map(s => s.breakdown));
    expect(once.map(s => s.breakdown.skittishPercent)).toEqual([-5, 0]);
  });
});

describe('ridden shows only here (Q-DESK-450; Conformation and Parade are Equoria-eoa84)', () => {
  it('a conformation or parade show gives 0 and draws no roll', () => {
    for (const showType of ['conformation', 'parade']) {
      expect(skittishStartleApplies({ discipline: 'Dressage', active: true, showType })).toBe(false);
      expect(skittishPercent({ discipline: 'Dressage', active: true, showType, roll: 0.1 })).toBe(0);
      const { breakdown, calls } = scoreOne('Dressage', active, 0.1, { showType });
      expect(breakdown.skittishPercent).toBe(0);
      expect(calls.count).toBe(1);
    }
    expect(skittishStartleApplies({ discipline: 'Dressage', active: true, showType: 'ridden' })).toBe(true);
  });

  it('a legacy discipline outside the 24 gives 0 and draws no roll', () => {
    expect(skittishStartleApplies({ discipline: 'Underwater Polo', active: true })).toBe(false);
    expect(skittishPercent({ discipline: 'Underwater Polo', active: true, roll: 0.1 })).toBe(0);
  });

  it('rejects anything but one options object with known keys, and an unknown show type', () => {
    expect(() => skittishPercent('Dressage', true)).toThrow(TypeError);
    expect(() => skittishPercent({ discipline: 'Dressage', active: 'yes', roll: 0.1 })).toThrow(TypeError);
    expect(() => skittishStartleApplies({ discipline: 'Dressage', active: true, roll: 0.1 })).toThrow(TypeError);
    expect(() => skittishStartleApplies({ discipline: 'Dressage', active: true, showType: 'exhibition' })).toThrow(
      /Unknown showType/,
    );
  });
});

describe('an active Resilient can cancel the startle (Equoria-2014i)', () => {
  const withResilient = extra => ({
    positive: ['resilient'],
    negative: ['skittish', ...extra],
    hidden: [],
    dormant: [],
  });

  it('a startle is the penalty Resilient cancels; the roll is still drawn', () => {
    const { score, breakdown, calls } = scoreOne('Dressage', withResilient([]), 0.1);
    expect(calls.count).toBe(2);
    expect(breakdown.skittishPercent).toBe(0);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'skittish', percent: -5 });
    expect(score).toBe(expectedScore('Dressage', 0));
  });

  it('beside Excitable (-3 in Dressage), the larger startle -5 is cancelled and Excitable stays', () => {
    const { breakdown } = scoreOne('Dressage', withResilient(['excitable']), 0.1);
    expect(breakdown.skittishPercent).toBe(0);
    expect(breakdown.excitablePercent).toBe(-3);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'skittish', percent: -5 });
  });

  it('without a startle, Resilient cancels the other penalty instead', () => {
    const { breakdown } = scoreOne('Dressage', withResilient(['excitable']), 0.5);
    expect(breakdown.skittishPercent).toBe(0);
    expect(breakdown.excitablePercent).toBe(0);
    expect(breakdown.resilientCancelled).toEqual({ trait: 'excitable', percent: -3 });
  });
});
