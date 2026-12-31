/**
 * A Premium member's monthly tokens (Equoria-hoawb.2; owner rulings Q-DESK-980 A, Q-DESK-622): the
 * right number for the level, once for each token day, whatever goes wrong in between. Real rows in
 * the test database; every run is handed its own players. The race tests hold a row with a second
 * client, so every racer is really waiting before any of them may go on.
 *
 * The run the scheduler makes is in backend/__tests__/jobs/membershipTokensJob.integration.test.mjs,
 * and an outage given back in modules/staff/__tests__/staffTimeBackMembershipTokens.integration.test.mjs.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  raceBehindLock,
} from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { maxPostgresInt } from '../../../../constants/postgresInt.mjs';
import { subscribeUserEvents } from '../../../../services/eventBus.mjs';
import { gameMonthsLater } from '../../../../utils/gameTime.mjs';
import { grantPremiumTokensTx, takeBackPremiumTokensTx } from '../../services/premiumTokenLedgerService.mjs';
import { dueTokenDays, payDueMembershipTokensTx, payMembershipTokens } from '../services/membershipTokens.mjs';

const rows = schemaRows('membershipTokens');
const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await rows.cleanUp();
}, 60000);

// 13:30 on January 15 in the game, which is Eastern.
const startsAt = new Date('2027-01-15T18:30:00Z');
const justBefore = date => new Date(date.getTime() - 1);
const later = (date, ms) => new Date(date.getTime() + ms);
const hourMs = 3_600_000;

/** A new member; `extra` changes the run. */
async function member(extra = {}) {
  const { id: userId } = await rows.player();
  const run = { level: 1, startsAt, monthsGiven: 1, ...extra };
  await prisma.premiumMembership.create({
    data: { userId, endsAt: gameMonthsLater(run.startsAt, run.monthsGiven), ...run },
  });
  return userId;
}

const change = (userId, data) => prisma.premiumMembership.update({ where: { userId }, data });
const inTransaction = work => prisma.$transaction(work, { maxWait: 20000, timeout: 60000 });
const pay = (now, ...userIds) => payMembershipTokens({ now, userIds });

/** What this player has been given, counted and told. */
async function given(userId) {
  const entries = await prisma.premiumTokenEntry.findMany({ where: { userId }, orderBy: { entryNumber: 'asc' } });
  const run = await prisma.premiumMembership.findUnique({ where: { userId } });
  const notices = await prisma.notification.findMany({ where: { userId }, orderBy: { id: 'asc' } });
  return {
    tokens: entries.map(entry => [entry.operationKey, entry.change]),
    counted: run?.tokenPaymentsMade,
    notices: notices.map(({ type, payload }) => [type, payload]),
  };
}
const key = day => `membershipTokens:${day}`;
const notice = tokens => ['premiumTokens', { tokens, from: 'membership' }];
const once = (day, tokens) => ({ tokens: [[key(day), tokens]], counted: 1, notices: [notice(tokens)] });
const nothing = { tokens: [], counted: 0, notices: [] };

// FOR UPDATE, not the weaker lock the code takes: it also stops an insert's foreign key check, so a
// payment that forgot its own lock still queues here and then shows the fault.
const playerRow = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

describe('what each level brings', () => {
  it.each([
    [1, 2],
    [2, 4],
    [3, 6],
  ])('level %i brings %i tokens as soon as Premium starts', async (level, tokens) => {
    const userId = await member({ level });

    expect(await pay(startsAt, userId)).toEqual({ paid: 1, errors: 0 });

    expect(await given(userId)).toEqual(once('2027-01-15', tokens));
    expect(await prisma.premiumTokenEntry.findFirst({ where: { userId } })).toMatchObject({
      type: 'grant',
      source: 'membership',
      balanceAfter: tokens,
      details: { level, tokenDay: '2027-01-15' },
    });
  });

  it('brings nothing before Premium starts, nor to a player without it', async () => {
    const userId = await member();
    const { id: ordinary } = await rows.player();
    expect(await pay(justBefore(startsAt), userId, ordinary)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(nothing);
    expect(await inTransaction(tx => payDueMembershipTokensTx(tx, { userId: ordinary, now: startsAt }))).toEqual({
      granted: 0,
      notices: [],
    });
  });

  it('goes only to the players named', async () => {
    const [named, other] = [await member(), await member()];
    await pay(startsAt, named);
    expect(await given(named)).toEqual(once('2027-01-15', 2));
    expect(await given(other)).toEqual(nothing);
  });

  it('uses the real clock when no moment is given', async () => {
    const running = await member({ startsAt: new Date(Date.now() - hourMs) });
    const ahead = await member({ startsAt: new Date(Date.now() + hourMs) });
    expect(await payMembershipTokens({ userIds: [running, ahead] })).toEqual({ paid: 1, errors: 0 });
    expect((await given(running)).counted).toBe(1);
    expect(await given(ahead)).toEqual(nothing);
  });

  it('tells an open page once, after the tokens are saved', async () => {
    const userId = await member();
    const heard = [];
    const stop = subscribeUserEvents(userId, event => heard.push([event.type, event.payload]));
    try {
      await pay(startsAt, userId);
      await pay(startsAt, userId);
    } finally {
      stop();
    }
    expect(heard).toEqual([notice(2)]);
  });
});

describe('once and only once', () => {
  it('pays nothing more when the night is run again', async () => {
    const userId = await member();
    await pay(startsAt, userId);
    expect(await pay(startsAt, userId)).toEqual({ paid: 0, errors: 0 });
    expect(await pay(later(startsAt, hourMs), userId)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });

  it('pays once when two runs meet', async () => {
    const userId = await member();
    const run = () => pay(startsAt, userId);

    const answers = await raceBehindLock(barrierClient, playerRow(userId), [run, run]);

    expect(answers.map(({ paid }) => paid).sort()).toEqual([0, 1]);
    expect(answers.map(({ errors }) => errors)).toEqual([0, 0]);
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });

  it('counts a day already paid under its key, and pays nothing', async () => {
    const userId = await member();
    await pay(startsAt, userId);
    await change(userId, { tokenPaymentsMade: 0 });

    expect(await pay(startsAt, userId)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });

  it('pays nothing more, and refuses nothing, when Premium is given again the same day at another level', async () => {
    const userId = await member();
    await pay(startsAt, userId);
    const again = later(startsAt, 2 * hourMs);
    await change(userId, { level: 3, startsAt: again, endsAt: gameMonthsLater(again, 2), monthsGiven: 2 });
    await change(userId, { tokenPaymentsMade: 0 });

    expect(await pay(again, userId)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(once('2027-01-15', 2));

    // The new level counts from the next token day.
    await pay(new Date('2027-02-15T05:00:00Z'), userId);
    expect((await given(userId)).tokens).toEqual([
      [key('2027-01-15'), 2],
      [key('2027-02-15'), 6],
    ]);
  });

  it('does not give a day again after its tokens were taken back', async () => {
    const userId = await member();
    await pay(startsAt, userId);
    const { id: grantEntryId } = await prisma.premiumTokenEntry.findFirst({ where: { userId } });
    await inTransaction(tx =>
      takeBackPremiumTokensTx(tx, { userId, grantEntryId, source: 'suiteTakeBack', operationKey: 'suiteTakeBack' }),
    );
    await change(userId, { tokenPaymentsMade: 0 });

    expect(await pay(startsAt, userId)).toEqual({ paid: 0, errors: 0 });
    expect((await given(userId)).tokens).toEqual([
      [key('2027-01-15'), 2],
      ['suiteTakeBack', -2],
    ]);
  });
});

describe('the token days', () => {
  it('fall on the same day each month, or the last day of a shorter one, for the months given', async () => {
    const userId = await member({ startsAt: new Date('2027-01-31T15:00:00Z'), monthsGiven: 3 });
    const paidDays = async now => {
      await pay(now, userId);
      return (await given(userId)).tokens.map(([operationKey]) => operationKey);
    };
    const [january, february, march] = ['2027-01-31', '2027-02-28', '2027-03-31'].map(key);
    // Midnight Eastern: 05:00 UTC in winter, 04:00 once the clocks have gone forward.
    const [februaryStart, marchStart] = [new Date('2027-02-28T05:00:00Z'), new Date('2027-03-31T04:00:00Z')];

    expect(await paidDays(new Date('2027-01-31T15:00:00Z'))).toEqual([january]);
    expect(await paidDays(justBefore(februaryStart))).toEqual([january]);
    expect(await paidDays(februaryStart)).toEqual([january, february]);
    expect(await paidDays(justBefore(marchStart))).toEqual([january, february]);
    expect(await paidDays(marchStart)).toEqual([january, february, march]);
    expect(await paidDays(new Date('2028-04-01T12:00:00Z'))).toEqual([january, february, march]);
  });

  it.each([
    // The evening of the 14th in the game is already the 15th, or the next month, in UTC.
    ['in winter', '2027-01-15T18:30:00Z', '2027-02-15T05:00:00Z', '2027-02-15'],
    ['after the clocks go forward', '2027-02-20T18:30:00Z', '2027-03-20T04:00:00Z', '2027-03-20'],
    ['after the clocks go back', '2027-10-20T18:30:00Z', '2027-11-20T05:00:00Z', '2027-11-20'],
    ['on the 1st, late in the evening', '2027-04-02T03:00:00Z', '2027-05-01T04:00:00Z', '2027-05-01'],
  ])('begin at midnight Eastern: %s', async (_when, start, nextDay, day) => {
    const userId = await member({ startsAt: new Date(start), monthsGiven: 2, tokenPaymentsMade: 1 });
    await pay(justBefore(new Date(nextDay)), userId);
    expect((await given(userId)).tokens).toEqual([]);
    await pay(new Date(nextDay), userId);
    expect((await given(userId)).tokens).toEqual([[key(day), 2]]);
  });

  it('missed while the server was down are all paid, each under its own day, with one notice', async () => {
    const userId = await member({ level: 2, monthsGiven: 3 });

    expect(await pay(new Date('2027-03-20T12:00:00Z'), userId)).toEqual({ paid: 1, errors: 0 });

    expect(await given(userId)).toEqual({
      tokens: [
        [key('2027-01-15'), 4],
        [key('2027-02-15'), 4],
        [key('2027-03-15'), 4],
      ],
      counted: 3,
      notices: [notice(12)],
    });
  });

  it('are still paid when Premium ran out during the missed nights', async () => {
    const userId = await member({ monthsGiven: 2, tokenPaymentsMade: 1 });
    await pay(new Date('2027-05-01T12:00:00Z'), userId);
    expect((await given(userId)).tokens).toEqual([[key('2027-02-15'), 2]]);
  });
});

describe('a change to the membership', () => {
  it('gives no token day for time added after an outage', async () => {
    const userId = await member();
    await pay(startsAt, userId);
    await change(userId, { endsAt: new Date('2027-04-01T04:00:00Z') });
    expect(await pay(new Date('2027-03-31T12:00:00Z'), userId)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });

  it('brings nothing more once Stacey has ended it', async () => {
    const userId = await member({ monthsGiven: 3 });
    await pay(startsAt, userId);
    const endedAt = new Date('2027-01-25T12:00:00Z');
    await change(userId, { endedAt, endsAt: endedAt });
    expect(await pay(new Date('2027-03-20T12:00:00Z'), userId)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });

  it('to another level inside the month counts from the next token day', async () => {
    const userId = await member({ monthsGiven: 2 });
    await pay(startsAt, userId);
    await change(userId, { level: 3 });
    expect(await pay(new Date('2027-01-25T12:00:00Z'), userId)).toEqual({ paid: 0, errors: 0 });
    await pay(new Date('2027-02-15T12:00:00Z'), userId);
    expect((await given(userId)).tokens).toEqual([
      [key('2027-01-15'), 2],
      [key('2027-02-15'), 6],
    ]);
  });

  it.each([
    ['another level', { level: 3 }, once('2027-01-15', 6)],
    ['an end', { endedAt: startsAt, endsAt: startsAt }, nothing],
  ])('being saved while the run waits is what the run goes by: %s', async (_what, data, expected) => {
    const userId = await member();
    const barrier = await holdLock(barrierClient, tx => tx.premiumMembership.update({ where: { userId }, data }));
    const run = pay(startsAt, userId);
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    expect((await run).errors).toBe(0);
    expect(await given(userId)).toEqual(expected);
  });

  it('waits for the player before it holds the membership', async () => {
    const userId = await member();
    const barrier = await holdLock(barrierClient, playerRow(userId));
    const run = pay(startsAt, userId);
    try {
      await barrier.waitForQueued(1);
      const free = await prisma.$queryRaw`
        SELECT "userId" FROM "premium_memberships" WHERE "userId" = ${userId} FOR UPDATE NOWAIT`;
      expect(free).toEqual([{ userId }]);
    } finally {
      await barrier.release();
      await run;
    }
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });
});

describe('a member of staff', () => {
  it('gets nothing and nothing is counted; it is paid once they are a player again', async () => {
    const userId = await member();
    await prisma.user.update({ where: { id: userId }, data: { role: 'moderator' } });
    expect(await pay(startsAt, userId)).toEqual({ paid: 0, errors: 0 });
    expect(await given(userId)).toEqual(nothing);

    await prisma.user.update({ where: { id: userId }, data: { role: 'user' } });
    expect(await pay(startsAt, userId)).toEqual({ paid: 1, errors: 0 });
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });
});

describe('when something fails', () => {
  /** Three members in the order the run visits them, so the one in the middle has one either side. */
  const threeMembers = async () => [await member(), await member(), await member()].sort();

  it('a membership that cannot be worked out does not stop the others', async () => {
    const [first, broken, last] = await threeMembers();
    // The database takes it, but no calendar has that month.
    await change(broken, { monthsGiven: maxPostgresInt, tokenPaymentsMade: maxPostgresInt - 1 });

    expect(await pay(startsAt, first, broken, last)).toEqual({ paid: 2, errors: 1 });

    expect(await given(first)).toEqual(once('2027-01-15', 2));
    expect(await given(last)).toEqual(once('2027-01-15', 2));
    expect(await given(broken)).toEqual({ ...nothing, counted: maxPostgresInt - 1 });
  });

  it('a member whose wallet is full keeps the day owed, and the others are paid', async () => {
    const [first, full, last] = await threeMembers();
    const operationKey = 'suiteFill';
    await inTransaction(tx =>
      grantPremiumTokensTx(tx, { userId: full, amount: maxPostgresInt, source: operationKey, operationKey }),
    );

    expect(await pay(startsAt, first, full, last)).toEqual({ paid: 2, errors: 1 });

    expect(await given(full)).toEqual({ ...nothing, tokens: [[operationKey, maxPostgresInt]] });
    expect(await given(last)).toEqual(once('2027-01-15', 2));
  });

  it('a run stopped at one member leaves the others paid, and the next night pays only that one', async () => {
    const [first, stopped, last] = await threeMembers();
    const barrier = await holdLock(barrierClient, playerRow(stopped));
    const run = pay(startsAt, first, stopped, last);
    try {
      await barrier.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      expect(await run).toEqual({ paid: 2, errors: 1 });
    } finally {
      await barrier.release();
    }
    expect(await given(stopped)).toEqual(nothing);

    expect(await pay(later(startsAt, 24 * hourMs), first, stopped, last)).toEqual({ paid: 1, errors: 0 });
    for (const userId of [first, stopped, last]) {
      expect(await given(userId)).toEqual(once('2027-01-15', 2));
    }
  });

  it('a stop after the tokens but before the save leaves nothing, and the next run pays', async () => {
    const userId = await member();
    let answer;
    const stopped = inTransaction(async tx => {
      answer = await payDueMembershipTokensTx(tx, { userId, now: startsAt });
      throw new Error('the server stopped');
    });
    await expect(stopped).rejects.toThrow('the server stopped');
    expect(answer).toEqual({
      granted: 2,
      notices: [{ userId, type: 'premiumTokens', payload: { tokens: 2, from: 'membership' } }],
    });
    expect(await given(userId)).toEqual(nothing);

    await pay(startsAt, userId);
    expect(await given(userId)).toEqual(once('2027-01-15', 2));
  });

  it('refuses the root client, which would save each step by itself', async () => {
    const userId = await member();
    await expect(payDueMembershipTokensTx(prisma, { userId, now: startsAt })).rejects.toThrow('transaction');
    // Also when nothing is due.
    await expect(payDueMembershipTokensTx(prisma, { userId, now: justBefore(startsAt) })).rejects.toThrow(
      'transaction',
    );
    expect(await given(userId)).toEqual(nothing);
  });
});

describe('dueTokenDays', () => {
  const run = { startsAt, monthsGiven: 3, tokenPaymentsMade: 0, endedAt: null };
  const [, february, march] = [startsAt, new Date('2027-02-15T05:00:00Z'), new Date('2027-03-15T04:00:00Z')];

  it('lists the unpaid days that have come, oldest first', () => {
    expect(dueTokenDays(run, justBefore(startsAt))).toEqual([]);
    expect(dueTokenDays(run, startsAt)).toEqual([startsAt]);
    expect(dueTokenDays(run, march)).toEqual([startsAt, february, march]);
    expect(dueTokenDays({ ...run, tokenPaymentsMade: 1 }, march)).toEqual([february, march]);
    expect(dueTokenDays({ ...run, tokenPaymentsMade: 3 }, march)).toEqual([]);
    expect(dueTokenDays({ ...run, endedAt: february }, march)).toEqual([]);
  });

  it.each([
    ['no moment', run, undefined],
    ['a moment that is no date', run, new Date('not a date')],
    ['no start', { ...run, startsAt: undefined }, march],
    ['no months given', { ...run, monthsGiven: undefined }, march],
    ['no count', { ...run, tokenPaymentsMade: undefined }, march],
    ['no word on whether it was ended', { ...run, endedAt: undefined }, march],
    ['no row', null, march],
  ])('throws rather than answer "nothing due" for %s', (_what, row, now) => {
    expect(() => dueTokenDays(row, now)).toThrow(TypeError);
  });
});
// Equoria-hoawb.3: throwaway run by name
