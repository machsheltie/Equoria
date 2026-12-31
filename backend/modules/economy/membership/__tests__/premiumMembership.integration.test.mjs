/**
 * The Owner gives a player Premium (Equoria-hoawb.3; owner rulings Q-DESK-1044, 1045, 622, 980):
 * /api/v1/admin/premium-memberships, and the player's own /api/v1/premium.
 *
 * Real Express app, sign-in token, CSRF, emailed staff check-in cookie and test database. The race
 * test holds the player's row with a second client, so both requests are really waiting before
 * either may go on. Adding months, changing the level and ending are in
 * premiumMembershipChanges.integration.test.mjs.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { raceBehindLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { maxPostgresInt } from '../../../../constants/postgresInt.mjs';
import { subscribeUserEvents } from '../../../../services/eventBus.mjs';
import { gameDateKey, gameMonthsLater } from '../../../../utils/gameTime.mjs';
import { grantPremiumTokensTx } from '../../services/premiumTokenLedgerService.mjs';
import { givePremium } from '../services/premiumMembershipService.mjs';
import {
  daysFromNow,
  noRoleRefusal,
  officeBase,
  premiumOffice,
  refusedAs,
  tokenNotice,
} from './helpers/premiumOffice.mjs';

const office = premiumOffice('premiumGive');
const { accounts, rows, post, look, seenOf, member, left, expectUntouched, rowOf } = office;

beforeAll(office.setUp, 60000);
afterAll(office.tearDown, 60000);

const give = (userId, body, who) => post(userId, 'give', { level: 2, months: 3, seen: null, ...body }, who);
const newPlayer = async () => (await rows.player()).id;

const everyAction = [
  ['give', { level: 2, months: 3 }],
  ['add-months', { months: 1 }],
  ['level', { level: 3 }],
  ['end', {}],
];

/** A member with a token day still unpaid, so that any action that went through would show. */
const unpaidMember = () => member({ tokenPaymentsMade: 0 });

async function everyPost(userId, who, extra) {
  const seen = await seenOf(userId);
  const answers = [];
  for (const [action, body] of everyAction) {
    answers.push(await post(userId, action, { ...body, seen }, who, extra));
  }
  return answers.map(res => res.status);
}

describe('who may give, change and end Premium', () => {
  it.each([
    ['a player', 'user'],
    ['a moderator', 'moderator'],
    ['an admin', 'admin'],
    ['the Owner on a browser that is not checked in', 'uncheckedOwner'],
  ])('refuses %s every route', async (_who, name) => {
    const userId = await unpaidMember();
    const row = await rowOf(userId);
    const reads = [await office.send(accounts[name], 'get', officeBase), await look(userId, accounts[name])];
    expect(reads.map(res => res.status)).toEqual([403, 403]);
    expect(await everyPost(userId, accounts[name])).toEqual([403, 403, 403, 403]);
    await expectUntouched(userId, row);
  });

  it('refuses a player who gives Premium to themselves', async () => {
    const res = await give(accounts.user.id, {}, accounts.user);
    expect(res.status).toBe(403);
    await expectUntouched(accounts.user.id, null);
  });

  it('refuses the Owner without the CSRF token', async () => {
    const userId = await unpaidMember();
    const row = await rowOf(userId);
    expect(await everyPost(userId, accounts.owner, { withCsrf: false })).toEqual([403, 403, 403, 403]);
    await expectUntouched(userId, row);
  });

  it('refuses a field the action does not take', async () => {
    const userId = await unpaidMember();
    const row = await rowOf(userId);
    const seen = await seenOf(userId);
    for (const [action, body] of everyAction) {
      const res = await post(userId, action, { ...body, seen, endsAt: '2099-01-01T00:00:00.000Z' });
      expect([action, res.status]).toEqual([action, 400]);
    }
    await expectUntouched(userId, row);
  });

  const wellFormed = {
    level: 1,
    startsAt: '2026-12-01T17:00:00.000Z',
    endsAt: '2027-01-01T05:00:00.000Z',
    lastChangeId: null,
  };
  const badBodies = [
    ['give', { level: 0, months: 1, seen: null }],
    ['give', { level: 4, months: 1, seen: null }],
    ['give', { level: '2', months: 1, seen: null }],
    ['give', { level: 2, months: 0, seen: null }],
    ['give', { level: 2, months: 1.5, seen: null }],
    ['give', { level: 2, months: '3', seen: null }],
    ['give', { level: 2, months: 3 }],
    ['add-months', { months: -1, seen: null }],
    ['level', { level: 'Starlight', seen: null }],
    ['end', {}],
    ['end', { seen: 'none' }],
    ['end', { seen: { level: 1 } }],
    ['end', { seen: { ...wellFormed, level: undefined } }],
    ['end', { seen: { ...wellFormed, startsAt: undefined } }],
    ['end', { seen: { ...wellFormed, endsAt: undefined } }],
    ['end', { seen: { ...wellFormed, lastChangeId: undefined } }],
    ['end', { seen: { ...wellFormed, lastChangeId: '7' } }],
  ];
  it.each(badBodies)('refuses %s with %j', async (action, body) => {
    const userId = await newPlayer();
    refusedAs(await post(userId, action, body), 400, 'invalidRequest');
    await expectUntouched(userId, null);
  });
});

describe('giving Premium', () => {
  it('starts now for the months given, pays the first tokens and records it once', async () => {
    const player = await rows.player();
    const heard = [];
    const stop = subscribeUserEvents(player.id, event => heard.push([event.type, event.payload]));
    const before = new Date();
    const res = await give(player.id).finally(stop);
    const after = new Date();

    expect(res.status).toBe(200);
    const { row, tokens, logs, notices } = await left(player.id);
    expect(row.startsAt >= before && row.startsAt <= after).toBe(true);
    expect(row).toMatchObject({
      level: 2,
      monthsGiven: 3,
      tokenPaymentsMade: 1,
      endedAt: null,
      endsAt: gameMonthsLater(row.startsAt, 3),
    });
    expect(tokens).toEqual([['membership', 4, 2]]);
    expect(notices).toEqual([tokenNotice(4)]);
    expect(heard).toEqual([tokenNotice(4)]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      actorId: accounts.owner.id,
      actorRole: 'owner',
      capability: 'premium.membership',
      targetType: 'player',
      outcome: 'succeeded',
      before: null,
      after: {
        action: 'gave',
        level: 2,
        months: 3,
        endsAt: row.endsAt.toISOString(),
        username: player.username,
      },
    });
    expect(res.body.data).toEqual({
      userId: player.id,
      username: player.username,
      isPlayer: true,
      membership: {
        level: 2,
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        active: true,
        lastChangeId: logs[0].id,
      },
    });
  });

  it('refuses a player who has Premium now', async () => {
    const userId = await member();
    const row = await rowOf(userId);
    refusedAs(await give(userId, { seen: await seenOf(userId) }), 409, 'alreadyPremium');
    await expectUntouched(userId, row);
  });

  it.each(['moderator', 'admin', 'owner'])('refuses a %s account', async role => {
    const userId = await newPlayer();
    await office.setRole(userId, role);
    refusedAs(await give(userId), 403, 'recipientNotAPlayer');
    await expectUntouched(userId, null);
  });

  it('answers playerNotFound for an id no account has', async () => {
    refusedAs(await look(office.newId()), 404, 'playerNotFound');
    refusedAs(await give(office.newId()), 404, 'playerNotFound');
    refusedAs(await look('x'.repeat(65)), 404, 'playerNotFound');
  });

  it('answers playerNotFound for an id the database cannot take', async () => {
    refusedAs(await look('%00'), 404, 'playerNotFound');
    refusedAs(await give('%00'), 404, 'playerNotFound');
  });

  it('first pays the day an old run left unpaid, at the old level, then the new first', async () => {
    const startsAt = daysFromNow(-40);
    const userId = await member({
      level: 1,
      startsAt,
      endsAt: daysFromNow(-9),
      tokenPaymentsMade: 0,
    });
    expect((await give(userId, { level: 3, months: 2, seen: await seenOf(userId) })).status).toBe(200);
    const { row, tokens, notices } = await left(userId);
    expect(tokens).toEqual([
      ['membership', 2, 1],
      ['membership', 6, 3],
    ]);
    expect(notices).toEqual([tokenNotice(2), tokenNotice(6)]);
    const paidDays = await prisma.premiumTokenEntry.findMany({
      where: { userId },
      orderBy: { entryNumber: 'asc' },
    });
    expect(paidDays.map(entry => entry.details.tokenDay)).toEqual([gameDateKey(startsAt), gameDateKey(row.startsAt)]);
  });

  it('pays nothing for the days of a run that was ended by hand', async () => {
    // Ended while the member was staff: End paid nothing and the days stayed unpaid.
    const endedAt = daysFromNow(-5);
    const userId = await member({
      startsAt: daysFromNow(-40),
      endsAt: endedAt,
      endedAt,
      monthsGiven: 2,
      tokenPaymentsMade: 0,
    });
    expect((await give(userId, { seen: await seenOf(userId) })).status).toBe(200);
    expect((await left(userId)).tokens).toEqual([['membership', 4, 2]]);
  });

  it('resets every field of an earlier run', async () => {
    const endedAt = daysFromNow(-3);
    const userId = await member({
      level: 3,
      startsAt: daysFromNow(-70),
      endsAt: endedAt,
      endedAt,
      monthsGiven: 5,
      tokenPaymentsMade: 3,
    });
    const before = new Date();
    expect((await give(userId, { level: 1, months: 2, seen: await seenOf(userId) })).status).toBe(200);
    const row = await rowOf(userId);
    expect(row.startsAt >= before).toBe(true);
    expect(row).toMatchObject({
      level: 1,
      monthsGiven: 2,
      tokenPaymentsMade: 1,
      endedAt: null,
      endsAt: gameMonthsLater(row.startsAt, 2),
    });
  });

  it.each([maxPostgresInt, 1e300, 96_000])('refuses %d months: past the year 9999', async months => {
    const userId = await newPlayer();
    refusedAs(await give(userId, { months }), 400, 'tooManyMonths');
    await expectUntouched(userId, null);
  });

  it('refuses a retry whose answer was lost and whose run has been ended since', async () => {
    const userId = await newPlayer();
    expect((await give(userId)).status).toBe(200);
    expect((await post(userId, 'end', { seen: await seenOf(userId) })).status).toBe(200);
    const row = await rowOf(userId);
    refusedAs(await give(userId), 409, 'changedMeanwhile');
    expect(await rowOf(userId)).toEqual(row);
  });

  it('gives once when two tabs give at the same moment', async () => {
    const userId = await newPlayer();
    const tab = () => give(userId);
    const answers = await raceBehindLock(office.barrierClient, office.playerLock(userId), [tab, tab]);
    const refused = answers.filter(res => res.status !== 200);
    expect(refused).toHaveLength(1);
    refusedAs(refused[0], 409, 'changedMeanwhile');
    const { tokens, logged } = await left(userId);
    expect(tokens).toEqual([['membership', 4, 2]]);
    expect(logged).toEqual([['premium.membership', 'gave']]);
  });

  it('refuses a wallet that cannot hold the tokens, and gives nothing', async () => {
    const userId = await newPlayer();
    await prisma.$transaction(tx =>
      grantPremiumTokensTx(tx, {
        userId,
        amount: maxPostgresInt,
        source: 'membership',
        operationKey: office.newId(),
        details: { level: 1 },
      }),
    );
    refusedAs(await give(userId), 400, 'walletFull');
    const { row, logged, notices } = await left(userId);
    expect([row, logged, notices]).toEqual([null, [], []]);
  });

  it('saves nothing when the staff record cannot be written', async () => {
    const userId = await newPlayer();
    // The record needs the giver's role, and is written last.
    await expect(
      givePremium({ actor: { id: accounts.owner.id }, userId, level: 2, months: 1, seen: null }),
    ).rejects.toMatchObject(noRoleRefusal);
    await expectUntouched(userId, null);
  });
});

describe('what the Owner sees', () => {
  it('shows a player with no membership, and marks a staff account', async () => {
    const userId = await newPlayer();
    expect((await look(userId)).body.data).toMatchObject({ isPlayer: true, membership: null });
    await office.setRole(userId, 'moderator');
    expect((await look(userId)).body.data).toMatchObject({ isPlayer: false, membership: null });
  });

  it('shows the level and end date of an ended run', async () => {
    const endedAt = daysFromNow(-2);
    const userId = await member({ level: 2, endsAt: endedAt, endedAt });
    expect((await look(userId)).body.data.membership).toEqual({
      level: 2,
      startsAt: (await rowOf(userId)).startsAt.toISOString(),
      endsAt: endedAt.toISOString(),
      active: false,
      lastChangeId: null,
    });
  });

  it('lists the levels and everyone with Premium now, soonest end first', async () => {
    const later = await member({ level: 3, endsAt: daysFromNow(200) });
    const sooner = await member({ level: 1, endsAt: daysFromNow(100) });
    const ranOut = await member({ endsAt: daysFromNow(-1) });
    const notYet = await member({ startsAt: daysFromNow(1), endsAt: daysFromNow(150) });
    const res = await office.send(accounts.owner, 'get', officeBase);
    expect(res.status).toBe(200);
    expect(res.body.data.levels.map(({ level, name }) => [level, name])).toEqual([
      [1, 'Lantern'],
      [2, 'Moonlight'],
      [3, 'Starlight'],
    ]);
    const mine = res.body.data.members.filter(row => [later, sooner, ranOut, notYet].includes(row.userId));
    expect(mine.map(row => row.userId)).toEqual([sooner, later]);
    expect(mine[0]).toEqual({
      userId: sooner,
      username: expect.any(String),
      isPlayer: true,
      level: 1,
      startsAt: (await rowOf(sooner)).startsAt.toISOString(),
      endsAt: (await rowOf(sooner)).endsAt.toISOString(),
    });
  });
});

describe("the player's own Premium", () => {
  const read = (who, query = '') => office.send(who, 'get', `/api/v1/premium${query}`);

  /** A signed-in player holding the run `run`. */
  async function signedMember(run, role) {
    const who = await office.account(role);
    await prisma.premiumMembership.create({
      data: {
        userId: who.id,
        level: 2,
        startsAt: daysFromNow(-1),
        endsAt: daysFromNow(80),
        monthsGiven: 2,
        tokenPaymentsMade: 0,
        ...run,
      },
    });
    return who;
  }

  it('needs a signed-in player', async () => {
    expect((await request(app).get('/api/v1/premium')).status).toBe(401);
  });

  it('is null for a player with no membership, or one that ran out', async () => {
    expect((await read(await office.account())).body.data).toEqual({ premium: null });
    const who = await signedMember({ startsAt: daysFromNow(-70), endsAt: daysFromNow(-1) });
    expect((await read(who)).body.data).toEqual({ premium: null });
  });

  it('gives the level name, the end, and the first token day later than now', async () => {
    // Day one is past and still unpaid, as between midnight and the nightly job.
    const who = await signedMember({});
    const row = await rowOf(who.id);
    const res = await read(who);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      premium: {
        levelName: 'Moonlight',
        endsAt: row.endsAt.toISOString(),
        nextTokens: { day: gameMonthsLater(row.startsAt, 1).toISOString(), tokens: 4 },
      },
    });
  });

  it('names no token day when none is left', async () => {
    const who = await signedMember({ monthsGiven: 1 });
    expect((await read(who)).body.data.premium.nextTokens).toBeNull();
  });

  it('names no token day for a staff account, which cannot hold tokens', async () => {
    const who = await signedMember({}, 'moderator');
    expect((await read(who)).body.data.premium.nextTokens).toBeNull();
  });

  it('answers only for the player who asks', async () => {
    const who = await signedMember({ level: 1 });
    const other = await signedMember({ level: 3 });
    const res = await read(who, `?userId=${other.id}`);
    expect(res.body.data.premium.levelName).toBe('Lantern');
  });
});
