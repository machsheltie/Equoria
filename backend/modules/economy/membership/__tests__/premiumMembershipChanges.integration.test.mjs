/**
 * The Owner adds months, changes the level and ends a player's Premium (Equoria-hoawb.3; owner
 * rulings Q-DESK-1044, 622, 980): /api/v1/admin/premium-memberships.
 *
 * Real Express app and test database. The race tests hold a row with a second client, so every
 * request is really waiting before any of them may go on. Giving Premium and who may use the routes
 * are in premiumMembership.integration.test.mjs.
 */

import { describe, it, expect, jest, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { holdLock, raceBehindLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameDateParts, gameMonthsLater } from '../../../../utils/gameTime.mjs';
import { payMembershipTokens } from '../services/membershipTokens.mjs';
import { addPremiumMonths, changePremiumLevel, endPremium } from '../services/premiumMembershipService.mjs';
import {
  dayMs,
  daysFromNow,
  noRoleRefusal,
  premiumOffice,
  realExceptDate,
  refusedAs,
  tokenNotice,
} from './helpers/premiumOffice.mjs';

const office = premiumOffice('premiumChange');
const { accounts, post, seenOf, member, left, expectUntouched, rowOf, playerLock } = office;

beforeAll(office.setUp, 60000);
afterAll(office.tearDown, 60000);

const act = async (userId, action, body = {}) => post(userId, action, { ...body, seen: await seenOf(userId) });
const addMonths = (userId, months) => act(userId, 'add-months', { months });
const changeLevel = (userId, level) => act(userId, 'level', { level });
const end = userId => act(userId, 'end');

describe('adding months', () => {
  it('adds them as a difference, so returned outage time is kept', async () => {
    const startsAt = daysFromNow(-10);
    const returned = 3 * dayMs + 1234;
    const endsAt = new Date(gameMonthsLater(startsAt, 1).getTime() + returned);
    const userId = await member({ startsAt, endsAt });

    expect((await addMonths(userId, 2)).status).toBe(200);
    const { row, logs, tokens } = await left(userId);
    expect(row).toMatchObject({
      monthsGiven: 3,
      tokenPaymentsMade: 1,
      startsAt,
      endsAt: new Date(gameMonthsLater(startsAt, 3).getTime() + returned),
    });
    expect(tokens).toEqual([]);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      actorId: accounts.owner.id,
      capability: 'premium.membership',
      before: { level: 1, endsAt: endsAt.toISOString() },
      after: { action: 'added', months: 2, level: 1, endsAt: row.endsAt.toISOString() },
    });
  });

  it('pays, once, a token day that the new months make already past', async () => {
    // Returned time carried the run past its calendar end, so month two's day has gone by.
    const userId = await member({ level: 2, startsAt: daysFromNow(-40), endsAt: daysFromNow(2) });

    expect((await addMonths(userId, 1)).status).toBe(200);
    expect(await payMembershipTokens({ userIds: [userId] })).toEqual({ paid: 0, errors: 0 });
    const { row, tokens, notices } = await left(userId);
    expect(tokens).toEqual([['membership', 4, 2]]);
    expect(notices).toEqual([tokenNotice(4)]);
    expect(row.tokenPaymentsMade).toBe(2);
  });

  it('adds once when pressed twice', async () => {
    const userId = await member();
    const seen = await seenOf(userId);
    const press = () => post(userId, 'add-months', { months: 1, seen });
    const answers = await raceBehindLock(office.barrierClient, playerLock(userId), [press, press]);
    const refused = answers.filter(res => res.status !== 200);
    expect(refused).toHaveLength(1);
    refusedAs(refused[0], 409, 'changedMeanwhile');
    const { row, logged } = await left(userId);
    expect(row.monthsGiven).toBe(2);
    expect(logged).toEqual([['premium.membership', 'added']]);
  });

  it('refuses a run that ended a second ago', async () => {
    const userId = await member({ endsAt: new Date(Date.now() - 1000) });
    const row = await rowOf(userId);
    refusedAs(await addMonths(userId, 3), 409, 'premiumEnded');
    await expectUntouched(userId, row);
  });

  it('refuses a player with no membership', async () => {
    const { id: userId } = await office.rows.player();
    refusedAs(await addMonths(userId, 3), 409, 'premiumEnded');
    await expectUntouched(userId, null);
  });

  it('allows an end in the year 9999 and refuses one after it', async () => {
    const startsAt = daysFromNow(-10);
    const { year, month } = gameDateParts(startsAt);
    const toDecember9999 = (9999 - year) * 12 + (12 - month) - 1;
    // The calendar end, with no returned time: any extra would be carried past the last year.
    const userId = await member({ startsAt, endsAt: gameMonthsLater(startsAt, 1) });
    const row = await rowOf(userId);

    refusedAs(await addMonths(userId, toDecember9999 + 1), 400, 'tooManyMonths');
    await expectUntouched(userId, row);
    expect((await addMonths(userId, toDecember9999)).status).toBe(200);
    expect((await rowOf(userId)).endsAt.getUTCFullYear()).toBe(9999);
  });

  it('refuses returned time that would carry the end past the year 9999', async () => {
    const startsAt = daysFromNow(-10);
    const { year, month } = gameDateParts(startsAt);
    const toDecember9999 = (9999 - year) * 12 + (12 - month) - 1;
    const endsAt = new Date(gameMonthsLater(startsAt, 1).getTime() + 62 * dayMs);
    const userId = await member({ startsAt, endsAt });
    const row = await rowOf(userId);
    refusedAs(await addMonths(userId, toDecember9999), 400, 'tooManyMonths');
    await expectUntouched(userId, row);
  });
});

describe('changing the level', () => {
  it('first pays the due day at the old level', async () => {
    const userId = await member({ level: 1, startsAt: daysFromNow(-1), tokenPaymentsMade: 0 });
    const seen = await seenOf(userId);

    expect((await changeLevel(userId, 3)).status).toBe(200);
    const { row, tokens, logs } = await left(userId);
    expect(tokens).toEqual([['membership', 2, 1]]);
    expect(row).toMatchObject({ level: 3, tokenPaymentsMade: 1, endedAt: null });
    expect(row.endsAt.toISOString()).toBe(seen.endsAt);
    expect(logs[0]).toMatchObject({
      before: { level: seen.level, endsAt: seen.endsAt },
      after: { action: 'changedLevel', level: 3, endsAt: seen.endsAt },
    });
  });

  it('refuses the level the run already has', async () => {
    const userId = await member({ level: 2 });
    const row = await rowOf(userId);
    refusedAs(await changeLevel(userId, 2), 409, 'changedMeanwhile');
    await expectUntouched(userId, row);
  });

  it('refuses a run that has ended', async () => {
    const userId = await member({ endsAt: daysFromNow(-1) });
    const row = await rowOf(userId);
    refusedAs(await changeLevel(userId, 3), 409, 'premiumEnded');
    await expectUntouched(userId, row);
  });
});

describe('ending Premium', () => {
  it('pays the due day first, then ends the run at that moment', async () => {
    const userId = await member({
      level: 3,
      startsAt: daysFromNow(-1),
      monthsGiven: 4,
      tokenPaymentsMade: 0,
    });
    const seen = await seenOf(userId);
    const before = new Date();
    const res = await end(userId);
    const after = new Date();

    expect(res.status).toBe(200);
    const { row, tokens, logs } = await left(userId);
    expect(tokens).toEqual([['membership', 6, 3]]);
    expect(row.endedAt >= before && row.endedAt <= after).toBe(true);
    expect(row.endsAt).toEqual(row.endedAt);
    expect(row).toMatchObject({ level: 3, monthsGiven: 4, tokenPaymentsMade: 1 });
    expect(res.body.data.membership).toMatchObject({ active: false, endsAt: row.endsAt.toISOString() });
    expect(logs[0]).toMatchObject({
      before: { level: seen.level, endsAt: seen.endsAt },
      after: { action: 'ended', level: 3, endsAt: row.endsAt.toISOString() },
    });

    refusedAs(await end(userId), 409, 'premiumEnded');
    refusedAs(await post(userId, 'end', { seen }), 409, 'changedMeanwhile');
    expect((await left(userId)).logged).toEqual([['premium.membership', 'ended']]);
    expect(await rowOf(userId)).toEqual(row);
  });

  it('pays the due day once when End meets the nightly payday', async () => {
    const userId = await member({ startsAt: daysFromNow(-1), tokenPaymentsMade: 0 });
    const seen = await seenOf(userId);
    const [pressed, payday] = await raceBehindLock(office.barrierClient, playerLock(userId), [
      () => post(userId, 'end', { seen }),
      () => payMembershipTokens({ userIds: [userId] }),
    ]);

    expect(pressed.status).toBe(200);
    expect(payday.errors).toBe(0);
    const { row, tokens, notices } = await left(userId);
    expect(tokens).toEqual([['membership', 2, 1]]);
    expect(notices).toEqual([tokenNotice(2)]);
    expect(row.tokenPaymentsMade).toBe(1);
    expect(row.endedAt).not.toBeNull();
  });

  it('closes the run of an account later made staff, and writes no tokens', async () => {
    const userId = await member({ startsAt: daysFromNow(-1), tokenPaymentsMade: 0 }, 'moderator');
    const row = await rowOf(userId);
    for (const [action, body] of [
      ['add-months', { months: 1 }],
      ['level', { level: 3 }],
      ['give', { level: 3, months: 1 }],
    ]) {
      refusedAs(await act(userId, action, body), 403, 'recipientNotAPlayer');
    }
    await expectUntouched(userId, row);

    expect((await end(userId)).status).toBe(200);
    const { row: ended, tokens, notices, logged } = await left(userId);
    expect(ended.endedAt).not.toBeNull();
    expect(ended.endsAt).toEqual(ended.endedAt);
    expect(ended.tokenPaymentsMade).toBe(0);
    expect([tokens, notices]).toEqual([[], []]);
    expect(logged).toEqual([['premium.membership', 'ended']]);
  });
});

describe('what the page showed must still be true', () => {
  const actions = [
    ['add-months', { months: 1 }, {}],
    ['level', { level: 3 }, {}],
    ['end', {}, {}],
    ['give', { level: 3, months: 1 }, { endsAt: daysFromNow(-1) }],
  ];
  it.each(actions)('refuses %s when the level, either date or the last change differs', async (action, body, run) => {
    const userId = await member(run);
    const row = await rowOf(userId);
    const seen = await seenOf(userId);
    const otherMoment = new Date(row.endsAt.getTime() + 1).toISOString();
    const otherStart = new Date(row.startsAt.getTime() + 1).toISOString();
    const differing = [{ level: 2 }, { startsAt: otherStart }, { endsAt: otherMoment }, { lastChangeId: 1 }];
    for (const shown of [...differing.map(part => ({ ...seen, ...part })), null]) {
      refusedAs(await post(userId, action, { ...body, seen: shown }), 409, 'changedMeanwhile');
    }
    await expectUntouched(userId, row);
  });

  it('refuses an end date that moved while the request waited, and keeps the moved one', async () => {
    const userId = await member();
    const seen = await seenOf(userId);
    const moved = daysFromNow(45);
    // The holder locks only the membership row, moves the end, and commits on release.
    const barrier = await holdLock(office.barrierClient, tx =>
      tx.premiumMembership.update({ where: { userId }, data: { endsAt: moved } }),
    );
    let answer;
    let freeUserRows;
    try {
      answer = Promise.resolve(post(userId, 'add-months', { months: 1, seen }));
      await barrier.waitForQueued(1);
      // The request waits for the membership row holding the player's row already: User first.
      freeUserRows = await prisma.$queryRaw`
        SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE SKIP LOCKED`;
    } finally {
      await barrier.release();
    }
    refusedAs(await answer, 409, 'changedMeanwhile');
    expect(freeUserRows).toEqual([]);
    expect(await rowOf(userId)).toMatchObject({ endsAt: moved, monthsGiven: 1 });
  });
});

describe('a press that arrives after later changes', () => {
  /** From level 1 to 2 and back: the level and both dates are again what `seen` holds. */
  async function changedAndChangedBack() {
    const userId = await member();
    const seen = await seenOf(userId);
    for (const level of [2, 1]) {
      expect((await changeLevel(userId, level)).status).toBe(200);
    }
    const now = await left(userId);
    expect(now.row).toMatchObject({ level: seen.level, endsAt: new Date(seen.endsAt) });
    return { userId, seen, now };
  }

  it.each([
    ['level', { level: 2 }],
    ['add-months', { months: 1 }],
    ['end', {}],
  ])('refuses a late %s once the level was changed and changed back', async (action, body) => {
    const { userId, seen, now } = await changedAndChangedBack();
    refusedAs(await post(userId, action, { ...body, seen }), 409, 'changedMeanwhile');
    expect(await left(userId)).toEqual(now);
  });

  it('refuses late copies of a give, an add and an end', async () => {
    const { id: userId } = await office.rows.player();
    const presses = [
      ['give', { level: 1, months: 1 }],
      ['add-months', { months: 1 }],
      ['end', {}],
      ['give', { level: 1, months: 1 }],
      ['end', {}],
    ].map(([action, body]) => ({ action, body }));
    for (const press of presses) {
      press.body = { ...press.body, seen: await seenOf(userId) };
      expect((await post(userId, press.action, press.body)).status).toBe(200);
    }
    const now = await left(userId);
    for (const { action, body } of presses) {
      refusedAs(await post(userId, action, body), 409, 'changedMeanwhile');
    }
    expect(await left(userId)).toEqual(now);
  });

  const record = (client, targetId, entry = {}) =>
    client.staffActionLog.create({
      data: {
        actorId: accounts.owner.id,
        actorRole: 'owner',
        capability: 'premium.membership',
        targetType: 'player',
        targetId,
        outcome: 'succeeded',
        ...entry,
      },
    });

  it('counts only the changes made to this membership', async () => {
    const userId = await member();
    const other = await member();
    expect((await seenOf(userId)).lastChangeId).toBeNull();
    expect((await changeLevel(userId, 2)).status).toBe(200);
    const seen = await seenOf(userId);
    expect(seen.lastChangeId).toBe((await left(userId)).logs[0].id);

    await record(prisma, other);
    await record(prisma, userId, { capability: 'premium.tokens' });
    await record(prisma, userId, { targetType: 'horse' });
    await record(prisma, userId, { outcome: 'failed', error: 'not done' });
    expect(await seenOf(userId)).toEqual(seen);
    expect((await post(userId, 'level', { level: 3, seen })).status).toBe(200);
  });

  it('refuses when the later changes were still being saved as it arrived', async () => {
    const userId = await member();
    const seen = await seenOf(userId);
    const barrier = await holdLock(office.barrierClient, async tx => {
      await playerLock(userId)(tx);
      await record(tx, userId);
    });
    let answer;
    try {
      answer = Promise.resolve(post(userId, 'level', { level: 2, seen }));
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    refusedAs(await answer, 409, 'changedMeanwhile');
    expect((await rowOf(userId)).level).toBe(1);
  });

  it('changes the level once when pressed twice', async () => {
    const userId = await member();
    const seen = await seenOf(userId);
    const press = () => post(userId, 'level', { level: 2, seen });
    const answers = await raceBehindLock(office.barrierClient, playerLock(userId), [press, press]);
    const refused = answers.filter(res => res.status !== 200);
    expect(refused).toHaveLength(1);
    refusedAs(refused[0], 409, 'changedMeanwhile');
    expect((await left(userId)).logged).toEqual([['premium.membership', 'changedLevel']]);
  });
});

describe('a change whose staff record cannot be written', () => {
  // The record needs the actor's role, and is written last.
  const noRole = () => ({ id: accounts.owner.id });

  it.each([
    ['adding months', (userId, seen) => addPremiumMonths({ actor: noRole(), userId, months: 1, seen })],
    ['changing the level', (userId, seen) => changePremiumLevel({ actor: noRole(), userId, level: 3, seen })],
    ['ending', (userId, seen) => endPremium({ actor: noRole(), userId, seen })],
  ])('saves nothing when %s', async (_what, change) => {
    const userId = await member({ startsAt: daysFromNow(-1), tokenPaymentsMade: 0 });
    const row = await rowOf(userId);
    await expect(change(userId, await seenOf(userId))).rejects.toMatchObject(noRoleRefusal);
    await expectUntouched(userId, row);
  });
});

describe('on fixed dates', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: realExceptDate }));
  afterEach(() => jest.useRealTimers());

  /** Set the clock and sign the Owner in there: a token from another day may have run out. */
  async function ownerAt(instant) {
    jest.setSystemTime(new Date(instant));
    return office.account('owner');
  }

  /** The Owner presses with what the page shows now, and it goes through. */
  async function press(owner, userId, action, body) {
    const seen = await seenOf(userId, owner);
    const res = await post(userId, action, { ...body, seen }, owner);
    expect(res.status).toBe(200);
    return seen;
  }

  // Given on 30 January and again on 31 January, a month each: both end as 28 February begins.
  it.each([
    ['give', { level: 1, months: 1 }],
    ['add-months', { months: 1 }],
    ['level', { level: 3 }],
    ['end', {}],
  ])('refuses a late %s meant for the run this one replaced', async (action, body) => {
    const { id: userId } = await office.rows.player();
    let owner = await ownerAt('2027-01-30T17:00:00.000Z');
    await press(owner, userId, 'give', { level: 1, months: 1 });
    owner = await ownerAt('2027-01-31T17:00:00.000Z');
    const first = await press(owner, userId, 'end', {});
    await press(owner, userId, 'give', { level: 1, months: 1 });
    const replacement = await left(userId);
    expect(first.endsAt).toBe('2027-02-28T05:00:00.000Z');
    expect(replacement.row.endsAt.toISOString()).toBe(first.endsAt);
    expect(replacement.row.level).toBe(first.level);

    refusedAs(await post(userId, action, { ...body, seen: first }, owner), 409, 'changedMeanwhile');
    expect(await left(userId)).toEqual(replacement);
  });

  it.each([
    ['2027-01-31T17:00:00.000Z', '2027-02-28T05:00:00.000Z', '2027-03-31T04:00:00.000Z'],
    ['2028-01-31T17:00:00.000Z', '2028-02-29T05:00:00.000Z', '2028-03-31T04:00:00.000Z'],
  ])('given on %s, ends with February and a month added reaches 31 March', async (now, one, two) => {
    const { id: userId } = await office.rows.player();
    const owner = await ownerAt(now);
    await press(owner, userId, 'give', { level: 1, months: 1 });
    expect((await rowOf(userId)).endsAt.toISOString()).toBe(one);
    await press(owner, userId, 'add-months', { months: 1 });
    const { row, tokens } = await left(userId);
    expect(row).toMatchObject({ monthsGiven: 2, endsAt: new Date(two) });
    expect(tokens).toEqual([['membership', 2, 1]]);
  });
});
