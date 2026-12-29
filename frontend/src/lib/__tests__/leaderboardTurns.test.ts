import { describe, expect, it } from 'vitest';
import { nextTurnFrom, turnHolding } from '../leaderboardTurns';

describe('turnHolding: the turn of the board that has a place in it', () => {
  it('has place 247 of 1,254 in the middle, with rows on both sides', () => {
    expect(turnHolding(247, 1254)).toEqual({ on: 'board', from: 242 });
  });

  it('sends the first three places to the stand', () => {
    for (const place of [1, 2, 3]) {
      expect(turnHolding(place, 1254)).toEqual({ on: 'stand' });
    }
  });

  it('starts no higher than place 4', () => {
    expect(turnHolding(4, 1254)).toEqual({ on: 'board', from: 4 });
    expect(turnHolding(9, 1254)).toEqual({ on: 'board', from: 4 });
    expect(turnHolding(10, 1254)).toEqual({ on: 'board', from: 5 });
  });

  it('does not run past the end of the board for the last place', () => {
    // Places 1244 to 1254: eleven rows, the last of them hers.
    expect(turnHolding(1254, 1254)).toEqual({ on: 'board', from: 1244 });
    expect(turnHolding(7, 8)).toEqual({ on: 'board', from: 4 });
  });
});

describe('nextTurnFrom: where the turn further down starts', () => {
  it('is eleven places on, while there is anyone there', () => {
    expect(nextTurnFrom(4, 1254)).toBe(15);
    expect(nextTurnFrom(15, 1254)).toBe(26);
    expect(nextTurnFrom(4, 15)).toBe(15);
  });

  it('is null at the end of the board', () => {
    expect(nextTurnFrom(4, 14)).toBeNull();
    expect(nextTurnFrom(1244, 1254)).toBeNull();
    expect(nextTurnFrom(4, 0)).toBeNull();
  });
});
