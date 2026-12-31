/**
 * Is this player Premium now, and at which level (Equoria-hoawb.1)? Real rows in the test database.
 *
 * Active means startsAt <= now < endsAt. A read that fails must throw: an answer of "not Premium"
 * would pay a member the ordinary weekly amount.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { premiumLevels } from '../premiumLevels.mjs';
import { activeMembershipWhere, premiumStatusOf, readPremiumStatus } from '../services/premiumStatus.mjs';

const rows = schemaRows('premiumStatus');
const startsAt = new Date('2027-01-15T18:30:00.000Z');
const endsAt = new Date('2027-02-15T05:00:00.000Z');
const justBefore = date => new Date(date.getTime() - 1);
const notPremium = { active: false, level: 0 };

const moments = [
  ['one millisecond before the start', justBefore(startsAt), false],
  ['at the start', startsAt, true],
  ['one millisecond before the end', justBefore(endsAt), true],
  ['at the end', endsAt, false],
];
const badMoments = [
  ['missing', undefined],
  ['null', null],
  ['not a real date', new Date('not a date')],
  ['a text', '2027-01-20T12:00:00.000Z'],
];

/** A new player with a membership; `extra` changes the run. */
async function member(level, extra = {}) {
  const { id: userId } = await rows.player();
  await prisma.premiumMembership.create({
    data: { userId, level, startsAt, endsAt, monthsGiven: 1, ...extra },
  });
  return userId;
}

const members = {};
let ordinary;

beforeAll(async () => {
  for (const level of [1, 2, 3]) {
    members[level] = await member(level);
  }
  ordinary = (await rows.player()).id;
});

afterAll(() => rows.cleanUp());

describe('the three levels', () => {
  it('are what the Owner ruled (Q-DESK-980 A, names Q-DESK-1045 A)', () => {
    expect(premiumLevels).toEqual({
      1: { name: 'Lantern', weeklyShows: 15, monthlyTokens: 2, weeklyPay: 10_000 },
      2: { name: 'Moonlight', weeklyShows: 20, monthlyTokens: 4, weeklyPay: 10_000 },
      3: { name: 'Starlight', weeklyShows: 25, monthlyTokens: 6, weeklyPay: 10_000 },
    });
  });

  it('cannot be changed while the server runs', () => {
    expect(Object.isFrozen(premiumLevels)).toBe(true);
    expect(Object.values(premiumLevels).every(Object.isFrozen)).toBe(true);
  });
});

describe('readPremiumStatus', () => {
  describe.each([1, 2, 3])('level %i', level => {
    it.each(moments)('%s', async (_when, now, active) => {
      expect(await readPremiumStatus(prisma, members[level], now)).toEqual(active ? { active, level } : notPremium);
    });
  });

  it('answers not Premium for a player with no membership, whoever else has one', async () => {
    expect(await readPremiumStatus(prisma, ordinary, startsAt)).toEqual(notPremium);
  });

  it('is off from the very moment the Owner ends it', async () => {
    const endedAt = new Date('2027-01-20T12:00:00.000Z');
    const userId = await member(2, { endsAt: endedAt, endedAt });
    expect(await readPremiumStatus(prisma, userId, justBefore(endedAt))).toEqual({ active: true, level: 2 });
    expect(await readPremiumStatus(prisma, userId, endedAt)).toEqual(notPremium);
  });

  it.each(badMoments)('throws when the moment is %s, member or not', async (_what, now) => {
    await expect(readPremiumStatus(prisma, members[1], now)).rejects.toThrow(TypeError);
    await expect(readPremiumStatus(prisma, ordinary, now)).rejects.toThrow(TypeError);
  });

  it('throws when the database cannot be read, instead of answering not Premium', async () => {
    let closed;
    await prisma.$transaction(async tx => {
      closed = tx;
    });
    await expect(readPremiumStatus(closed, members[1], startsAt)).rejects.toMatchObject({ code: 'P2028' });
  });

  it('sees a change made earlier in the same transaction, and never waits for one still open', async () => {
    const userId = await member(1);
    await prisma.$transaction(async tx => {
      await tx.premiumMembership.update({ where: { userId }, data: { level: 3 } });
      expect(await readPremiumStatus(tx, userId, startsAt)).toEqual({ active: true, level: 3 });
      // Another connection, while the row is still locked: a locking read would hang here.
      expect(await readPremiumStatus(prisma, userId, startsAt)).toEqual({ active: true, level: 1 });
    });
    expect(await readPremiumStatus(prisma, userId, startsAt)).toEqual({ active: true, level: 3 });
  });
});

describe('activeMembershipWhere', () => {
  it.each(moments)('picks the same players as the status, %s', async (_when, now) => {
    const everyone = [members[1], members[2], members[3], ordinary];
    const listed = await prisma.premiumMembership.findMany({
      where: { userId: { in: everyone }, ...activeMembershipWhere(now) },
      select: { userId: true },
    });
    const premium = [];
    for (const userId of everyone) {
      if ((await readPremiumStatus(prisma, userId, now)).active) {
        premium.push(userId);
      }
    }
    expect(listed.map(row => row.userId).sort()).toEqual(premium.sort());
  });

  // Prisma reads an undefined bound as "no bound", which would list every membership as active.
  it.each(badMoments)('throws when the moment is %s', (_what, now) => {
    expect(() => activeMembershipWhere(now)).toThrow(TypeError);
  });
});

describe('premiumStatusOf', () => {
  // Equoria-hoawb.3: a row read without one of these would otherwise answer, and answer wrongly.
  it.each([
    ['no startsAt', { level: 2, endsAt }],
    ['no endsAt', { level: 2, startsAt }],
    ['no level', { startsAt, endsAt }],
    ['nothing at all', {}],
    ['no row, not even null', undefined],
  ])('refuses a row fetched with %s', (_what, row) => {
    expect(() => premiumStatusOf(row, startsAt)).toThrow(TypeError);
  });

  it('reads a row already in hand, or none', () => {
    expect(premiumStatusOf({ level: 2, startsAt, endsAt }, startsAt)).toEqual({ active: true, level: 2 });
    expect(premiumStatusOf(null, startsAt)).toEqual(notPremium);
  });
});
// Equoria-hoawb.3: throwaway run by name
