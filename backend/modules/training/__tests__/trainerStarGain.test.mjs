/**
 * The trainer's star share, as arithmetic (Equoria-p5mcw.2).
 *
 * Owner ruling Q-DESK-974 A (2026-12-21): every training still gives +5; a trainer
 * adds 1 extra point now and then: 1 star never, 2 stars every 16 trainings, 3 stars
 * every 8, 4 stars every 6, 5 stars every 4 (0/1/2/3/4 extra over 18 trainings).
 * The expected numbers below are written out from that ruling, not derived.
 */
import { describe, it, expect } from '@jest/globals';
import { addTrainerStarGain } from '../services/trainerStarGain.mjs';
import { staffLevels } from '../../../constants/staffLevels.mjs';

const plain = Object.freeze({ base: 5, eagerLearner: 0, total: 5 });

/** Run one horse's trainings in order; which of them gave an extra point, and the sums. */
function career(trainersByTraining, startCarry = 0) {
  let carry = startCarry;
  let total = 0;
  const pointsAt = [];
  trainersByTraining.forEach((starLevel, index) => {
    const result = addTrainerStarGain(plain, { starLevel, carry });
    if (result.disciplineGain.total === 6) {
      pointsAt.push(index + 1);
    }
    total += result.disciplineGain.total;
    carry = result.carryAfter;
  });
  return { total, pointsAt, carry };
}

const times = (count, starLevel) => Array.from({ length: count }, () => starLevel);

describe('addTrainerStarGain (Q-DESK-974 A)', () => {
  const rulingTable = [
    ['rookie', 90, [], 0],
    ['novice', 91, [16], 6],
    ['intermediate', 92, [8, 16], 12],
    ['advanced', 93, [6, 12, 18], 0],
    ['expert', 94, [4, 8, 12, 16], 24],
  ];

  it.each(rulingTable)(
    '18 trainings with a %s trainer give %i, with the extra points at %j',
    (starLevel, total, pointsAt, carry) => {
      expect(career(times(18, starLevel))).toEqual({ total, pointsAt, carry });
    },
  );

  it('covers every star level a trainer can have', () => {
    expect(rulingTable.map(([level]) => level)).toEqual([...staffLevels]);
  });

  it('each training earns the share of whoever ran it: 6 with 5 stars, 6 with 2, 6 with 4', () => {
    const mixed = [...times(6, 'expert'), ...times(6, 'novice'), ...times(6, 'advanced')];
    expect(career(mixed)).toEqual({ total: 92, pointsAt: [4, 13], carry: 42 });
  });

  it('swapping in a 5-star trainer at the end is no shortcut', () => {
    expect(career([...times(15, 'rookie'), ...times(3, 'expert')])).toEqual({
      total: 90,
      pointsAt: [],
      carry: 36,
    });
  });

  it('never gives more than one extra point, from any carry, and keeps the carry storable', () => {
    for (const starLevel of staffLevels) {
      for (let carry = 0; carry < 48; carry += 1) {
        const { disciplineGain, carryAfter } = addTrainerStarGain(plain, { starLevel, carry });
        expect([5, 6]).toContain(disciplineGain.total);
        expect(Number.isInteger(carryAfter) && carryAfter >= 0 && carryAfter < 48).toBe(true);
      }
    }
  });

  it('adds to Eager Learner, never multiplies it, and names its point only when it arrives', () => {
    const eager = Object.freeze({ base: 5, eagerLearner: 1, total: 6 });
    expect(addTrainerStarGain(eager, { starLevel: 'expert', carry: 36 })).toEqual({
      disciplineGain: { base: 5, eagerLearner: 1, trainerStars: 1, total: 7 },
      carryAfter: 0,
    });
    expect(addTrainerStarGain(eager, { starLevel: 'expert', carry: 35 })).toEqual({
      disciplineGain: { base: 5, eagerLearner: 1, total: 6 },
      carryAfter: 47,
    });
  });

  it.each([undefined, null, '', 'toString', 'Expert', 5])('throws on the unknown star level %p', starLevel => {
    expect(() => addTrainerStarGain(plain, { starLevel, carry: 0 })).toThrow(/star level/);
  });

  // A select that forgot the hidden column reads undefined: that must fail, not count as 0.
  it.each([undefined, null, NaN, '12', 1.5, -1, 48])('throws on the impossible carry %p', carry => {
    expect(() => addTrainerStarGain(plain, { starLevel: 'expert', carry })).toThrow(/trainerStarCarry/);
  });
});
