/**
 * What the Premium office tests share (Equoria-hoawb.3): accounts of every role with a real sign-in
 * token and emailed staff check-in cookie, requests with a real CSRF token, seeded membership rows
 * and what a request left behind. Real Express app and test database.
 */

import { expect } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../../../../../app.mjs';
import prisma from '../../../../../../packages/database/prismaClient.mjs';
import { createBarrierClient } from '../../../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../../../__tests__/helpers/schemaRows.mjs';
import { generateTestToken } from '../../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../../../tests/helpers/staffDeviceFixture.mjs';

const origin = 'http://localhost:3000';
export const officeBase = '/api/v1/admin/premium-memberships';
export const dayMs = 86_400_000;

export const daysFromNow = days => new Date(Date.now() + days * dayMs);

export function premiumOffice(prefix) {
  const rows = schemaRows(prefix);
  const barrierClient = createBarrierClient();
  const accounts = {};

  const setRole = (id, role) => prisma.user.update({ where: { id }, data: { role } });

  async function account(role = 'user', { checkedIn = true } = {}) {
    const user = await rows.player();
    await setRole(user.id, role);
    const token = generateTestToken({ id: user.id, email: user.email, role });
    const cookies = [`accessToken=${token}`];
    if (checkedIn && role !== 'user') {
      cookies.push(await checkedInDeviceCookie(user.id));
    }
    return { ...user, token, cookies };
  }

  async function setUp() {
    for (const role of ['user', 'moderator', 'admin', 'owner']) {
      accounts[role] = await account(role);
    }
    accounts.uncheckedOwner = await account('owner', { checkedIn: false });
  }

  async function tearDown() {
    await prisma.staffActionLog.deleteMany({ where: { actorId: { in: rows.ids.users } } });
    await barrierClient.$disconnect();
    await rows.cleanUp();
  }

  async function send(who, method, url, { body, withCsrf = true } = {}) {
    const csrf = withCsrf ? await fetchCsrf(app, { origin, extraCookies: who.cookies }) : null;
    const agent = request(app);
    const call = agent[method](url)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${who.token}`)
      .set('Cookie', csrf?.cookieHeader ?? who.cookies);
    if (csrf) {
      call.set('X-CSRF-Token', csrf.csrfToken);
    }
    return body === undefined ? call : call.send(body);
  }

  const post = (userId, action, body, who = accounts.owner, extra = {}) =>
    send(who, 'post', `${officeBase}/${userId}/${action}`, { body, ...extra });
  const look = (userId, who = accounts.owner) => send(who, 'get', `${officeBase}/${userId}`);

  /** What the page would send back: the run and its newest change exactly as the office answered them. */
  async function seenOf(userId, who) {
    const { membership } = (await look(userId, who)).body.data;
    if (membership === null) {
      return null;
    }
    const { level, startsAt, endsAt, lastChangeId } = membership;
    return { level, startsAt, endsAt, lastChangeId };
  }

  /** A new player (or `role`) holding the run `run`. */
  async function member(run = {}, role = 'user') {
    const { id: userId } = await rows.player();
    await setRole(userId, role);
    await prisma.premiumMembership.create({
      data: {
        userId,
        level: 1,
        startsAt: daysFromNow(-10),
        endsAt: daysFromNow(20),
        monthsGiven: 1,
        tokenPaymentsMade: 1,
        ...run,
      },
    });
    return userId;
  }

  /** The row and everything a change writes beside it. */
  async function left(userId) {
    const [row, entries, logs, notices] = await Promise.all([
      prisma.premiumMembership.findUnique({ where: { userId } }),
      prisma.premiumTokenEntry.findMany({ where: { userId }, orderBy: { entryNumber: 'asc' } }),
      prisma.staffActionLog.findMany({ where: { targetId: userId }, orderBy: { id: 'asc' } }),
      prisma.notification.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
    ]);
    return {
      row,
      tokens: entries.map(({ source, change, details }) => [source, change, details.level]),
      logged: logs.map(({ capability, after }) => [capability, after.action]),
      notices: notices.map(({ type, payload }) => [type, payload]),
      logs,
    };
  }

  /** Nothing was written: the row is what it was, with no tokens, record or notice. */
  async function expectUntouched(userId, row) {
    expect(await left(userId)).toEqual({ row, tokens: [], logged: [], notices: [], logs: [] });
  }

  const rowOf = userId => prisma.premiumMembership.findUnique({ where: { userId } });

  // FOR UPDATE, not the weaker lock the office takes: a request that forgot its own still queues.
  const playerLock = userId => tx =>
    tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

  return {
    rows,
    barrierClient,
    accounts,
    account,
    setRole,
    setUp,
    tearDown,
    send,
    post,
    look,
    seenOf,
    member,
    left,
    expectUntouched,
    rowOf,
    playerLock,
    newId: () => randomUUID(),
  };
}

export const refusedAs = (res, status, code) => {
  expect([res.status, res.body.success, res.body.data?.code]).toEqual([status, false, code]);
};

/** For jest.useFakeTimers: only the clock is set by hand, so the database and its locks still run. */
export const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

export const tokenNotice = tokens => ['premiumTokens', { tokens, from: 'membership' }];

// The staff record needs the actor's role, and is written last. Matched as an object: Prisma's error
// comes from another realm, where toThrow does not take it for an error.
export const noRoleRefusal = { message: expect.stringMatching(/actorRole/) };
