/**
 * The Owner gives a player Premium Tokens and takes them back (Equoria-li9s4.2; owner rulings
 * Q-DESK-468, 618, 619, 622): /api/v1/admin/premium-tokens.
 *
 * Real Express app, sign-in token, CSRF, emailed staff check-in cookie and test database. The race
 * tests hold the player's row with a second client, so every request is really waiting before any
 * of them may go on.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { maxPostgresInt } from '../../../../constants/postgresInt.mjs';
import { subscribeUserEvents } from '../../../../services/eventBus.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../../tests/helpers/staffDeviceFixture.mjs';
import { grantPremiumTokensTx, spendPremiumTokensTx } from '../../services/premiumTokenLedgerService.mjs';
import { givePremiumTokens, takeBackPremiumTokens } from '../services/premiumTokenGifts.mjs';

const origin = 'http://localhost:3000';
const base = '/api/v1/admin/premium-tokens';
const rows = schemaRows('premiumTokenGifts');
const barrierClient = createBarrierClient();
const accounts = {};

const setRole = (id, role) => prisma.user.update({ where: { id }, data: { role } });

async function makeAccount(role, { checkedIn = true } = {}) {
  const user = await rows.player();
  await setRole(user.id, role);
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const cookies = [`accessToken=${token}`];
  if (checkedIn && role !== 'user') {
    cookies.push(await checkedInDeviceCookie(user.id));
  }
  return { ...user, token, cookies };
}

beforeAll(async () => {
  for (const role of ['user', 'moderator', 'admin', 'owner']) {
    accounts[role] = await makeAccount(role);
  }
  accounts.uncheckedOwner = await makeAccount('owner', { checkedIn: false });
}, 60000);

afterAll(async () => {
  await prisma.staffActionLog.deleteMany({ where: { actorId: { in: rows.ids.users } } });
  await barrierClient.$disconnect();
  await rows.cleanUp();
}, 60000);

async function send(account, method, path, { body, requestId, withCsrf = true } = {}) {
  const csrf = withCsrf ? await fetchCsrf(app, { origin, extraCookies: account.cookies }) : null;
  const agent = request(app);
  const call = agent[method](`${base}${path}`)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Cookie', csrf?.cookieHeader ?? account.cookies);
  if (csrf) {
    call.set('X-CSRF-Token', csrf.csrfToken);
  }
  if (requestId !== undefined) {
    call.set('Idempotency-Key', requestId);
  }
  return body === undefined ? call : call.send(body);
}

const give = (userId, body, requestId = randomUUID(), account = accounts.owner) =>
  send(account, 'post', `/${userId}/gifts`, { body: { lastGiftId: null, ...body }, requestId });
const takeBack = (userId, entryId, account = accounts.owner) =>
  send(account, 'post', `/${userId}/gifts/${entryId}/take-back`, { body: {} });
const look = (userId, account = accounts.owner) => send(account, 'get', `/${userId}`);

const inTransaction = work => prisma.$transaction(work, { maxWait: 20000, timeout: 60000 });
const spend = (userId, price) =>
  inTransaction(tx => spendPremiumTokensTx(tx, { userId, price, source: 'giftTest', operationKey: randomUUID() }));
const monthly = (userId, amount) =>
  inTransaction(tx => grantPremiumTokensTx(tx, { userId, amount, source: 'membership', operationKey: randomUUID() }));

/** Everything a gift or a take-back leaves behind for this player. */
async function left(userId) {
  const [entries, logs, notices] = await Promise.all([
    prisma.premiumTokenEntry.findMany({ where: { userId }, orderBy: { entryNumber: 'asc' } }),
    prisma.staffActionLog.findMany({ where: { targetId: userId }, orderBy: { id: 'asc' } }),
    prisma.notification.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
  ]);
  return {
    changes: entries.map(entry => [entry.type, entry.change]),
    logged: logs.map(({ capability, after }) => [capability, after.action, after.tokens]),
    notices: notices.map(({ type, payload }) => [type, payload]),
  };
}
const nothing = { changes: [], logged: [], notices: [] };
const notice = tokens => ['premiumTokens', { tokens, from: 'gift' }];
const oneGift = tokens => ({
  changes: [['grant', tokens]],
  logged: [['premium.tokens', 'gave', tokens]],
  notices: [notice(tokens)],
});
// The staff record needs the giver's role, and is written last.
const noRole = { message: expect.stringMatching(/actorRole/) };
const refusedAs = (res, status, code) => {
  expect([res.status, res.body.success, res.body.data?.code]).toEqual([status, false, code]);
};

// FOR UPDATE, not the weaker lock the wallet takes: a request that forgot its own lock still queues.
const playerRow = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

describe('who may give and take back tokens', () => {
  it.each([
    ['a player', 'user'],
    ['a moderator', 'moderator'],
    ['an admin', 'admin'],
    ['the Owner on a browser that is not checked in', 'uncheckedOwner'],
  ])('refuses %s every route', async (_who, name) => {
    const { id: userId } = await rows.player();
    const { entry } = await monthly(userId, 2);
    const answers = [
      await look(userId, accounts[name]),
      await give(userId, { tokens: 5 }, randomUUID(), accounts[name]),
      await takeBack(userId, entry.id, accounts[name]),
    ];
    expect(answers.map(res => res.status)).toEqual([403, 403, 403]);
    expect(await left(userId)).toEqual({ ...nothing, changes: [['grant', 2]] });
  });

  it('refuses a player who gives tokens to themselves', async () => {
    const res = await give(accounts.user.id, { tokens: 5 }, randomUUID(), accounts.user);
    expect(res.status).toBe(403);
    expect(await left(accounts.user.id)).toEqual(nothing);
  });

  it('refuses the Owner without the CSRF token', async () => {
    const { id: userId } = await rows.player();
    const { entry } = await monthly(userId, 2);
    const gift = { body: { tokens: 5, lastGiftId: null }, requestId: randomUUID(), withCsrf: false };
    expect((await send(accounts.owner, 'post', `/${userId}/gifts`, gift)).status).toBe(403);
    const back = `/${userId}/gifts/${entry.id}/take-back`;
    expect((await send(accounts.owner, 'post', back, { body: {}, withCsrf: false })).status).toBe(403);
    expect((await left(userId)).changes).toEqual([['grant', 2]]);
  });
});

describe('a gift', () => {
  it('reaches the player once, with one ledger entry, one staff record and one notice', async () => {
    const player = await rows.player();
    const heard = [];
    const stop = subscribeUserEvents(player.id, event => heard.push([event.type, event.payload]));
    const res = await give(player.id, { tokens: 5 }).finally(stop);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ entryId: expect.any(Number), tokens: 5 });
    expect(await left(player.id)).toEqual(oneGift(5));
    expect(heard).toEqual([notice(5)]);
    expect(await prisma.premiumTokenEntry.findFirst({ where: { userId: player.id } })).toMatchObject({
      id: res.body.data.entryId,
      source: 'gift',
      balanceAfter: 5,
      details: {},
    });
    expect(await prisma.staffActionLog.findFirst({ where: { targetId: player.id } })).toMatchObject({
      actorId: accounts.owner.id,
      actorRole: 'owner',
      targetType: 'player',
      outcome: 'succeeded',
      after: { action: 'gave', tokens: 5, username: player.username },
    });
  });

  it('never touches coins', async () => {
    const { id: userId, money } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    await takeBack(userId, body.data.entryId);
    expect((await prisma.user.findUnique({ where: { id: userId } })).money).toBe(money);
    expect(await prisma.userTransaction.count({ where: { userId } })).toBe(0);
  });

  it('gives once when the same request comes again after a lost answer', async () => {
    const { id: userId } = await rows.player();
    const requestId = randomUUID();
    const first = await give(userId, { tokens: 5 }, requestId);
    // The page has read the list again by then, so it names the gift it now sees.
    const again = await give(userId, { tokens: 5, lastGiftId: first.body.data.entryId }, requestId);
    expect([again.status, again.body]).toEqual([200, first.body]);
    expect(await left(userId)).toEqual(oneGift(5));
  });

  it('gives once when the same request comes twice at the same moment', async () => {
    const { id: userId } = await rows.player();
    const requestId = randomUUID();
    const press = () => give(userId, { tokens: 5 }, requestId);
    const answers = await raceBehindLock(barrierClient, playerRow(userId), [press, press]);
    expect(answers.map(res => res.status)).toEqual([200, 200]);
    expect(answers[0].body).toEqual(answers[1].body);
    expect(await left(userId)).toEqual(oneGift(5));
  });

  it('gives once when two tabs give at the same moment', async () => {
    const { id: userId } = await rows.player();
    const tab = () => give(userId, { tokens: 5 });
    const answers = await raceBehindLock(barrierClient, playerRow(userId), [tab, tab]);
    const refused = answers.filter(res => res.status !== 200);
    expect(refused).toHaveLength(1);
    refusedAs(refused[0], 409, 'changedMeanwhile');
    expect(await left(userId)).toEqual(oneGift(5));
  });

  it('refuses a tab that has not seen the last gift, and gives once it has', async () => {
    const { id: userId } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    refusedAs(await give(userId, { tokens: 5 }), 409, 'changedMeanwhile');
    expect(await left(userId)).toEqual(oneGift(5));

    // A second gift of the same size can be meant. Monthly tokens in between are not a gift.
    await monthly(userId, 2);
    expect((await give(userId, { tokens: 5, lastGiftId: body.data.entryId })).status).toBe(200);
    expect((await left(userId)).changes).toEqual([
      ['grant', 5],
      ['grant', 2],
      ['grant', 5],
    ]);
  });

  it('refuses an edited amount after a lost answer, and the next gift works', async () => {
    const { id: userId } = await rows.player();
    const requestId = randomUUID();
    const first = await give(userId, { tokens: 5 }, requestId);
    const lastGiftId = first.body.data.entryId;
    refusedAs(await give(userId, { tokens: 7, lastGiftId }, requestId), 409, 'operationKeyReused');
    expect(await left(userId)).toEqual(oneGift(5));
    expect((await give(userId, { tokens: 7, lastGiftId })).status).toBe(200);
    expect((await left(userId)).changes).toEqual([
      ['grant', 5],
      ['grant', 7],
    ]);
  });

  it.each([
    ['nothing', undefined],
    ['0', 0],
    ['less than 0', -1],
    ['half a token', 1.5],
    ['words', '5'],
    ['a list', [5]],
    ['more than the database holds', maxPostgresInt + 1],
  ])('refuses %s as the number of tokens', async (_label, tokens) => {
    const { id: userId } = await rows.player();
    refusedAs(await give(userId, { tokens }), 400, 'invalidRequest');
    expect(await left(userId)).toEqual(nothing);
  });

  it.each([
    ['an extra field', { tokens: 5, source: 'membership' }],
    ['a last gift that is not an entry number', { tokens: 5, lastGiftId: '7' }],
    ['no word on the last gift seen', { tokens: 5, lastGiftId: undefined }],
  ])('refuses %s', async (_label, body) => {
    const { id: userId } = await rows.player();
    expect((await give(userId, body)).status).toBe(400);
    expect(await left(userId)).toEqual(nothing);
  });

  it('refuses a request without an id, or with one that is too long', async () => {
    const { id: userId } = await rows.player();
    const body = { tokens: 5, lastGiftId: null };
    refusedAs(await send(accounts.owner, 'post', `/${userId}/gifts`, { body }), 428, 'invalidRequest');
    refusedAs(await give(userId, body, 'x'.repeat(101)), 428, 'invalidRequest');
    expect(await left(userId)).toEqual(nothing);
  });

  it.each(['moderator', 'admin', 'owner'])('refuses a gift to the %s', async role => {
    const { id: userId } = await rows.player();
    await setRole(userId, role);
    refusedAs(await give(userId, { tokens: 5 }), 403, 'recipientNotAPlayer');
    expect(await left(userId)).toEqual(nothing);
  });

  it('refuses a player who became staff while the gift waited', async () => {
    const { id: userId } = await rows.player();
    const barrier = await holdLock(barrierClient, tx =>
      tx.user.update({ where: { id: userId }, data: { role: 'moderator' } }),
    );
    const waiting = give(userId, { tokens: 5 });
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    refusedAs(await waiting, 403, 'recipientNotAPlayer');
    expect(await left(userId)).toEqual(nothing);
  });

  it('refuses more than one player can hold, and an unknown player', async () => {
    const { id: userId } = await rows.player();
    await monthly(userId, 1);
    refusedAs(await give(userId, { tokens: maxPostgresInt }), 400, 'walletFull');
    expect((await left(userId)).changes).toEqual([['grant', 1]]);
    refusedAs(await give(randomUUID(), { tokens: 5 }), 404, 'playerNotFound');
  });

  it('leaves nothing when its staff record cannot be written', async () => {
    const { id: userId } = await rows.player();
    const gift = { userId, tokens: 5, requestId: randomUUID(), lastGiftId: null };
    await expect(givePremiumTokens({ ...gift, actor: { id: accounts.owner.id } })).rejects.toMatchObject(noRole);
    expect(await left(userId)).toEqual(nothing);
  });
});

describe('taking tokens back', () => {
  it('takes what is left of a gift that was partly spent, writes off the rest, and does it once', async () => {
    const player = await rows.player();
    const { body } = await give(player.id, { tokens: 5 });
    await spend(player.id, 3);

    const first = await takeBack(player.id, body.data.entryId);
    expect([first.status, first.body.data]).toEqual([200, { taken: 2, writtenOff: 3 }]);
    // Later tokens are the player's own (Q-DESK-619): a repeat takes nothing from them.
    await monthly(player.id, 4);
    const again = await takeBack(player.id, body.data.entryId);
    expect([again.status, again.body]).toEqual([200, first.body]);

    expect(await left(player.id)).toEqual({
      changes: [
        ['grant', 5],
        ['spend', -3],
        ['takeBack', -2],
        ['grant', 4],
      ],
      logged: [
        ['premium.tokens', 'gave', 5],
        ['premium.tokens', 'tookBack', 2],
      ],
      notices: [notice(5)],
    });
    const record = await prisma.staffActionLog.findFirst({
      where: { targetId: player.id },
      orderBy: { id: 'desc' },
    });
    expect(record.after).toEqual({ action: 'tookBack', tokens: 2, writtenOff: 3, username: player.username });
  });

  it('takes back once when two tabs press at the same moment', async () => {
    const { id: userId } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    const press = () => takeBack(userId, body.data.entryId);
    const answers = await raceBehindLock(barrierClient, playerRow(userId), [press, press]);
    expect(answers.map(res => [res.status, res.body.data])).toEqual([
      [200, { taken: 5, writtenOff: 0 }],
      [200, { taken: 5, writtenOff: 0 }],
    ]);
    const after = await left(userId);
    expect(after.changes).toEqual([
      ['grant', 5],
      ['takeBack', -5],
    ]);
    expect(after.logged).toHaveLength(2);
  });

  it('closes a gift that was spent to the last token, once, and saves that it did', async () => {
    const { id: userId, username } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    await spend(userId, 5);
    const res = await takeBack(userId, body.data.entryId);
    expect([res.status, res.body.data]).toEqual([200, { taken: 0, writtenOff: 5 }]);

    const closed = () => prisma.premiumTokenEntry.findMany({ where: { userId, type: 'takeBack' } });
    const [row, ...more] = await closed();
    expect(more).toEqual([]);
    expect(row).toMatchObject({ change: 0, balanceAfter: 0, takesBackEntryId: body.data.entryId });
    const records = () => prisma.staffActionLog.findMany({ where: { targetId: userId }, orderBy: { id: 'asc' } });
    const recorded = await records();
    expect(recorded.map(({ actorId, after }) => [actorId, after])).toEqual([
      [accounts.owner.id, { action: 'gave', tokens: 5, username }],
      [accounts.owner.id, { action: 'tookBack', tokens: 0, writtenOff: 5, username }],
    ]);

    // Later tokens are the player's own (Q-DESK-619): a repeat takes nothing from them.
    await monthly(userId, 4);
    const again = await takeBack(userId, body.data.entryId);
    expect([again.status, again.body]).toEqual([200, res.body]);
    expect((await left(userId)).changes).toEqual([
      ['grant', 5],
      ['spend', -5],
      ['takeBack', 0],
      ['grant', 4],
    ]);
    expect(await closed()).toEqual([row]);
    expect(await records()).toEqual(recorded);
    expect((await look(userId)).body.data.balance).toBe(4);
  });

  it("refuses another player's gift, and an entry that is not a gift", async () => {
    const [{ id: userId }, { id: other }] = [await rows.player(), await rows.player()];
    const { body } = await give(other, { tokens: 5 });
    await monthly(userId, 3);
    const { entry } = await spend(userId, 1);
    refusedAs(await takeBack(userId, body.data.entryId), 404, 'grantNotFound');
    refusedAs(await takeBack(userId, entry.id), 404, 'grantNotFound');
    refusedAs(await takeBack(userId, 'soon'), 404, 'grantNotFound');
    refusedAs(await takeBack(userId, maxPostgresInt + 1), 404, 'grantNotFound');
    refusedAs(await takeBack(randomUUID(), body.data.entryId), 404, 'playerNotFound');
    expect((await left(other)).changes).toEqual([['grant', 5]]);
    expect((await left(userId)).logged).toEqual([]);
  });

  // Each of these turns into the gift's own number when it is converted loosely.
  it.each([
    ['an exponent', id => `${id}e0`],
    ['a decimal point', id => `${id}.0`],
    ['a hexadecimal number', id => `0x${id.toString(16)}`],
    ['a leading zero', id => `0${id}`],
    ['a plus sign', id => `%2B${id}`],
    ['a space before it', id => `%20${id}`],
    ['a line break after it', id => `${id}%0A`],
  ])('takes nothing when the entry id is written with %s', async (_how, written) => {
    const { id: userId } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    refusedAs(await takeBack(userId, written(body.data.entryId)), 404, 'grantNotFound');
    expect(await left(userId)).toEqual(oneGift(5));
  });

  it('refuses an extra field', async () => {
    const { id: userId } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    const path = `/${userId}/gifts/${body.data.entryId}/take-back`;
    expect((await send(accounts.owner, 'post', path, { body: { taken: 1 } })).status).toBe(400);
    expect(await left(userId)).toEqual(oneGift(5));
  });

  it('works for monthly tokens, and for a player who has since become staff', async () => {
    const { id: userId } = await rows.player();
    const { entry } = await monthly(userId, 4);
    await setRole(userId, 'moderator');
    const res = await takeBack(userId, entry.id);
    expect([res.status, res.body.data]).toEqual([200, { taken: 4, writtenOff: 0 }]);
  });

  it('leaves the tokens when its staff record cannot be written', async () => {
    const { id: userId } = await rows.player();
    const { body } = await give(userId, { tokens: 5 });
    const { entryId } = body.data;
    const unrecorded = { userId, entryId, actor: { id: accounts.owner.id } };
    await expect(takeBackPremiumTokens(unrecorded)).rejects.toMatchObject(noRole);
    expect(await left(userId)).toEqual(oneGift(5));
  });
});

describe('what the Owner sees', () => {
  it('shows the tokens the player has and every gift, newest first', async () => {
    const player = await rows.player();
    const gift = await give(player.id, { tokens: 5 });
    await spend(player.id, 3);
    await takeBack(player.id, gift.body.data.entryId);
    const { entry } = await monthly(player.id, 4);

    const res = await look(player.id);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      username: player.username,
      isPlayer: true,
      balance: 4,
      gifts: [
        { id: entry.id, tokens: 4, from: 'membership', givenAt: expect.any(String), takenBack: null },
        {
          id: gift.body.data.entryId,
          tokens: 5,
          from: 'gift',
          givenAt: expect.any(String),
          takenBack: { taken: 2, writtenOff: 3 },
        },
      ],
    });
  });

  it('shows a player without tokens, a staff account, and says when there is no such player', async () => {
    const player = await rows.player();
    const empty = { username: player.username, balance: 0, gifts: [] };
    expect((await look(player.id)).body.data).toEqual({ ...empty, isPlayer: true });
    await setRole(player.id, 'moderator');
    expect((await look(player.id)).body.data).toEqual({ ...empty, isPlayer: false });
    refusedAs(await look(randomUUID()), 404, 'playerNotFound');
    refusedAs(await look('%00'), 404, 'playerNotFound');
  });
});
// Equoria-hoawb.3: throwaway run by name
