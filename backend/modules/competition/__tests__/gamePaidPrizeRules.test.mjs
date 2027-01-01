/**
 * Which shows the game pays a prize of its own, and what their places are awarded
 * (Equoria-4m2ca.6; Q-DESK-583 A, 487, 981 A, 1018). Pure rules.
 */

import { describe, it, expect } from '@jest/globals';
import * as rules from '../rules/competitionRewards.mjs';

const gameShow = (showType, prestigeEventClass = 'seasonalEvent') => ({
  id: 7,
  showType,
  prestigeEventClass,
  hostUserId: null,
  createdByUserId: null,
  createdByClubId: null,
});

describe('a theme show and a game-paid show', () => {
  it.each([
    ['a ridden theme show', gameShow('ridden'), true, true],
    ['a team theme show', gameShow('team'), true, true],
    ["the game's own Parade", gameShow('parade'), true, false],
    ['a Conformation theme show, which pays out its own fees', gameShow('conformation'), true, false],
    ['an old ridden show whose host is gone', gameShow('ridden', 'regular'), false, false],
    ['a major event', gameShow('ridden', 'championship'), false, false],
    ["a player's show", { ...gameShow('ridden', 'regular'), createdByUserId: 'u1' }, false, false],
    ["a club's team show", { ...gameShow('team', 'regular'), createdByClubId: 3 }, false, false],
  ])('%s', (_name, show, theme, gamePaid) => {
    expect(rules.isThemeShow(show)).toBe(theme);
    expect(rules.isGamePaidShow(show)).toBe(gamePaid);
  });

  it.each(['ridden', 'team'])('a %s show nobody made, read without its class, throws', showType => {
    const unread = { ...gameShow(showType), prestigeEventClass: undefined };
    expect(() => rules.isThemeShow(unread)).toThrow(/event class was not read/);
    expect(() => rules.isGamePaidShow(unread)).toThrow(/event class was not read/);
  });

  it('a show somebody made needs no class read', () => {
    const hosted = { showType: 'ridden', createdByUserId: 'u1' };
    expect(rules.isThemeShow(hosted)).toBe(false);
    expect(rules.isGamePaidShow(hosted)).toBe(false);
  });

  it('never counts a theme show among the events paid out of their fees', () => {
    expect(rules.majorEventClasses).not.toContain('seasonalEvent');
    expect(rules.paysFeesToPlacings(gameShow('ridden'))).toBe(false);
    expect(rules.paysWholePot(gameShow('ridden'))).toBe(false);
  });
});

describe('what a place at a show is awarded beyond the ordinary', () => {
  it.each([
    ['a ridden theme show: double Horse Points, the stat roll stays', gameShow('ridden'), { horsePointsMultiplier: 2 }],
    ['a team theme show', gameShow('team'), { horsePointsMultiplier: 2 }],
    ["the game's own Parade", gameShow('parade'), { skipStatGain: true, horsePointsMultiplier: 2 }],
    [
      "a club's Parade",
      { ...gameShow('parade'), createdByClubId: 3 },
      { skipStatGain: true, horsePointsMultiplier: 1 },
    ],
    ['an old show whose host is gone', gameShow('ridden', 'regular'), {}],
    ["a player's show", { showType: 'ridden', createdByUserId: 'u1' }, {}],
  ])('%s', (_name, show, expected) => {
    expect(rules.placementAwardOptions(show)).toEqual(expected);
  });
});

describe("the game's prize", () => {
  it.each([
    [100, 1000],
    [300, 3000],
    [0, 0],
  ])('is ten times a fee of %i', async (fee, prize) => {
    const { gamePaidPrizeOf } = await import('../shows/gamePaidPrize.mjs');
    expect(gamePaidPrizeOf(fee)).toBe(prize);
  });
});
// title probe
