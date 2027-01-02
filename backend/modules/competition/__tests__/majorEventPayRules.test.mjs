/**
 * Which shows pay their entry fees to the placed horses, and how the pot is split
 * (Equoria-3siaj.4). Pure rules.
 *
 * Owner ruling Q-DESK-1062: "all the fees go back out, split 50/30/20. Qualifier 100 EQ,
 * Championship 250 EQ, Invitational 500 EQ. Example: 12 horses in a Championship share
 * 3,000 EQ. No new money enters the game".
 */

import { describe, it, expect } from '@jest/globals';
import { isMajorEvent, paysFeesToPlacings, paysWholePot } from '../rules/competitionRewards.mjs';
import { planPlacementPayouts } from '../shows/showSettlementRecovery.mjs';

const gameShow = extra => ({
  showType: 'ridden',
  prestigeEventClass: 'regular',
  hostUserId: null,
  createdByUserId: null,
  createdByClubId: null,
  ...extra,
});
const majorEvents = ['qualifier', 'championship', 'prestigeInvitational'];
const otherClasses = ['regular', 'seasonalEvent', 'registryChampionship', 'seasonalChampionship'];
const makers = [
  ['a host', { hostUserId: 'someone' }],
  ['a creator', { createdByUserId: 'someone' }],
  ['a club', { createdByClubId: 7 }],
];

describe('isMajorEvent', () => {
  it.each(majorEvents)('a %s the game holds is one, ridden or Conformation', prestigeEventClass => {
    expect(isMajorEvent(gameShow({ prestigeEventClass }))).toBe(true);
    expect(isMajorEvent(gameShow({ prestigeEventClass, showType: 'conformation' }))).toBe(true);
  });

  it.each(otherClasses)('class %s is not', prestigeEventClass => {
    expect(isMajorEvent(gameShow({ prestigeEventClass }))).toBe(false);
  });

  it.each(makers)('a show with %s is not, whatever its class', (_name, maker) => {
    for (const prestigeEventClass of [...majorEvents, undefined]) {
      expect(isMajorEvent(gameShow({ prestigeEventClass, ...maker }))).toBe(false);
    }
  });

  it('throws for a ridden show nobody made whose class was not read, and for no other', () => {
    const unread = extra => gameShow({ prestigeEventClass: undefined, ...extra });
    expect(() => isMajorEvent(unread({ id: 12 }))).toThrow(/show 12.*class was not read/i);
    for (const rule of [paysFeesToPlacings, paysWholePot]) {
      expect(() => rule(unread())).toThrow(/class was not read/i);
    }
    for (const showType of ['parade', 'conformation', undefined]) {
      expect(isMajorEvent(unread({ showType }))).toBe(false);
    }
  });
});

describe('who gets the entry fees', () => {
  // [show, fees go to the placed horses, a short field shares the whole pot]
  it.each([
    ['a Championship', { prestigeEventClass: 'championship' }, true, true],
    ['a ridden Registry Championship', { prestigeEventClass: 'registryChampionship' }, true, true],
    [
      'a Conformation Registry Championship',
      { prestigeEventClass: 'registryChampionship', showType: 'conformation' },
      true,
      true,
    ],
    [
      "a player's show with that class",
      { prestigeEventClass: 'registryChampionship', createdByUserId: 'someone' },
      false,
      false,
    ],
    ['a regular show whose host is gone', {}, false, false],
    ['a hosted show', { createdByUserId: 'someone' }, false, false],
    ['a club show', { createdByClubId: 7 }, false, false],
    ["the game's Parade", { showType: 'parade', prestigeEventClass: 'seasonalEvent' }, true, true],
    ['a club Parade', { showType: 'parade', createdByClubId: 7 }, false, true],
    ["the game's Conformation Show", { showType: 'conformation' }, true, false],
    ['a hosted Conformation Show', { showType: 'conformation', hostUserId: 'someone' }, false, false],
  ])('%s', (_name, extra, fees, wholePot) => {
    expect([paysFeesToPlacings(gameShow(extra)), paysWholePot(gameShow(extra))]).toEqual([fees, wholePot]);
  });
});

describe('the split of a major event', () => {
  const field = size => Array.from({ length: size }, (_, i) => ({ horseId: i + 1, placement: i + 1 }));
  const plan = (size, fee, extra = {}) => {
    const pot = size * fee;
    const show = gameShow({ prestigeEventClass: 'championship', prize: pot, prizeEscrow: pot, ...extra });
    const { pending, unpaidPrizeShare } = planPlacementPayouts(show, field(size), new Set());
    return { prizes: pending.map(p => p.prize), unpaidPrizeShare };
  };

  it.each([
    [1, 250, [250]],
    [2, 100, [125, 75]],
    [2, 250, [313, 187]],
    [3, 33, [51, 29, 19]],
    [3, 500, [750, 450, 300]],
    [5, 100, [250, 150, 100, 0, 0]],
  ])('%i at %i EQ', (size, fee, prizes) => {
    expect(plan(size, fee)).toEqual({ prizes, unpaidPrizeShare: 0 });
    expect(prizes.reduce((sum, p) => sum + p, 0)).toBe(size * fee);
  });

  it('a regular show with two horses still pays 50 and 30 percent and keeps the rest for its host', () => {
    const hosted = { prestigeEventClass: 'regular', createdByUserId: 'someone' };
    expect(plan(2, 500, hosted)).toEqual({ prizes: [500, 300], unpaidPrizeShare: 200 });
  });
});
