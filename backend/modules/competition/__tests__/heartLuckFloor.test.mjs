/**
 * heartLuckFloor.test.mjs (Equoria-bahlm)
 *
 * Owner-approved Heart (Legendary, positive): an active Heart horse's competition luck is
 * never below +5%. Luck rolls 1..10 whole percents; effective luck = max(5, rolled). It
 * does not reroll, add 5, or pass the 10% ceiling. Hidden or dormant Heart is inert, and
 * the floor is applied once, in the live scorer (scoreShowEntries).
 *
 * Dressage, all ten stats equal 100 so the base is 100; Calm is a Positive temperament
 * (+5%), health Good (0%), no rider: score = round(100 x (1 + (luck + 5) / 100)).
 * The rng seam gives roll r with (r - 1) / 10 (0 gives 1, 0.9 gives 10).
 */

import { describe, it, expect } from '@jest/globals';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { scoreShowEntries, rollLuckPercent } from '../services/competitionScoring.mjs';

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

const rngForRoll = roll => () => (roll - 1) / 10;

function scoreOne(roll, epigeneticModifiers, { rngCalls } = {}) {
  const base = rngForRoll(roll);
  const rng = () => {
    if (rngCalls) {
      rngCalls.count += 1;
    }
    return base();
  };
  const [result] = scoreShowEntries({
    show: { id: 0, discipline: 'Dressage' },
    entries: [
      {
        horseId: 1,
        horse: {
          id: 1,
          name: 'TestFixture-heart',
          temperament: 'Calm',
          epigeneticModifiers,
          ...careForHealth('Good'),
          lastFedDate: new Date(),
          ...flat(100),
        },
      },
    ],
    assignmentByHorseId: new Map(),
    rng,
  });
  return result;
}

const rolls = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const active = { positive: ['heart'], negative: [], hidden: [], dormant: [] };

describe('the rng seam rolls what these tests assume', () => {
  it.each(rolls)('rng for roll %i gives luck %i', roll => {
    expect(rollLuckPercent(rngForRoll(roll))).toBe(roll);
  });
});

describe('active Heart floors luck at 5 and changes nothing else', () => {
  it.each(rolls)('roll %i', roll => {
    const effective = Math.max(5, roll);
    const { score, breakdown } = scoreOne(roll, active);
    expect(breakdown.rolledLuckPercent).toBe(roll);
    expect(breakdown.luckPercent).toBe(effective);
    expect(score).toBe(100 + effective + 5);
  });

  it('maps 1, 2, 3, 4 to 5 and leaves 5..10 as rolled', () => {
    const effective = rolls.map(roll => scoreOne(roll, active).breakdown.luckPercent);
    expect(effective).toEqual([5, 5, 5, 5, 5, 6, 7, 8, 9, 10]);
  });

  it('never raises luck past the existing 10 percent ceiling', () => {
    expect(scoreOne(10, active).breakdown.luckPercent).toBe(10);
    expect(scoreOne(10, active).score).toBe(115);
  });

  it('adds nothing on top of a roll that is already 5 or more', () => {
    // A bug that added 1..4 points to every roll would make roll 10 score 119.
    expect(scoreOne(5, active).score).toBe(110);
    expect(scoreOne(10, active).score).toBe(115);
  });
});

describe('Heart that is not active is inert', () => {
  const inert = {
    'no traits at all': { positive: [], negative: [], hidden: [], dormant: [] },
    'a null modifiers column': null,
    'hidden Heart': { positive: [], negative: [], hidden: ['heart'], dormant: [] },
    'dormant Heart': { positive: [], negative: [], hidden: [], dormant: ['heart'] },
    'Heart listed both hidden and positive (corrupt row)': {
      positive: ['heart'],
      negative: [],
      hidden: ['heart'],
      dormant: [],
    },
    'another positive trait': { positive: ['brave'], negative: [], hidden: [], dormant: [] },
  };
  for (const [name, modifiers] of Object.entries(inert)) {
    it.each(rolls)(`${name}: roll %i is used unchanged`, roll => {
      const { score, breakdown } = scoreOne(roll, modifiers);
      expect(breakdown.rolledLuckPercent).toBe(roll);
      expect(breakdown.luckPercent).toBe(roll);
      expect(score).toBe(100 + roll + 5);
    });
  }
});

describe('the floor is applied once, in the scorer', () => {
  it('draws one roll for one entry and floors it a single time', () => {
    const rngCalls = { count: 0 };
    const { breakdown } = scoreOne(1, active, { rngCalls });
    expect(rngCalls.count).toBe(1);
    expect(breakdown.rolledLuckPercent).toBe(1);
    expect(breakdown.luckPercent).toBe(5);
  });

  it('the luck term in the summed percents is the effective luck, not rolled plus floor', () => {
    // 100 x (1 + (5 + 5) / 100) = 110. Counting it twice would give 115 or more.
    expect(scoreOne(1, active).score).toBe(110);
    expect(scoreOne(4, active).score).toBe(110);
  });

  it('rollLuckPercent itself stays the plain 1..10 roll (no trait knowledge)', () => {
    expect(rollLuckPercent(() => 0)).toBe(1);
    expect(rollLuckPercent(() => 0.999)).toBe(10);
  });
});
