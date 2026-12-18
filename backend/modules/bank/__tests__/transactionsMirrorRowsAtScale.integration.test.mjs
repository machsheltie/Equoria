/**
 * Bank history for an account with a very long history of mirrored money moves
 * (Equoria-fbb96, follow-up to Equoria-qyhir).
 *
 * The history hides the game's side of a move when it mirrors a player row. The
 * list of hidden rows used to grow with the account (one bind variable per row,
 * a quadratic match): around 33,000 pairs Prisma refused the query, so that
 * account's Bank history broke for good. Real backend, real auth, real database;
 * 40,000 shop purchases each wrote the player's debit and the game's burn credit.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { walkPages } from '../../../__tests__/helpers/keysetWalk.mjs';

const RUN = randomBytes(5).toString('hex');
const cleanup = createCleanupTracker();
const pairCount = 40_000;
const plainEvery = 400;
const plainCount = pairCount / plainEvery;
const pairGapSeconds = 10;
const maxPageMs = 3000;
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;

let user;
let token;

const get = query =>
  request(app).get('/api/v1/users/transactions').set('Authorization', `Bearer ${token}`).query(query);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

beforeAll(async () => {
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'transactions');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `txscale-${RUN}@test.com`,
      username: `txscale${RUN}`,
      password: 'irrelevant-hash',
      firstName: 'Tx',
      lastName: 'Scale',
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  // Seed in batches of 10,000 pairs with set-based inserts: the player's debit and
  // the game's burn credit share one instant, pairs ten seconds apart.
  const batch = 10_000;
  for (let from = 0; from < pairCount; from += batch) {
    await prisma.$executeRaw`
      INSERT INTO "user_transactions" ("userId", "type", "amount", "category", "description", "metadata", "createdAt")
      SELECT ${user.id}, s.type, 100, s.category, 'TestFixture-Scale',
             s.metadata::jsonb, TIMESTAMP '2026-01-01 00:00:00' + (g * ${pairGapSeconds} || ' seconds')::interval
      FROM generate_series(${from}::int, ${from + batch - 1}::int) AS g,
           (VALUES ('debit', 'horseTraderPurchase', '{}'),
                   ('credit', 'storeHorsePurchaseBurn', '{"systemAccount":"burn","systemAccountSide":"credit"}'))
             AS s(type, category, metadata)`;
  }
  await prisma.$executeRaw`
    INSERT INTO "user_transactions" ("userId", "type", "amount", "category", "description", "metadata", "createdAt")
    SELECT ${user.id}, 'credit', 10, 'test', 'TestFixture-Scale-plain', '{}'::jsonb,
           TIMESTAMP '2026-01-01 00:00:05' + (g * ${plainEvery * pairGapSeconds} || ' seconds')::interval
    FROM generate_series(0, ${plainCount - 1}::int) AS g`;
}, 240_000);

afterAll(() => cleanup.run(), 120_000);

describe('transactions with 40,000 mirrored pairs (Equoria-fbb96)', () => {
  it('reads a page without error, in bounded time, with the right total', async () => {
    const startedAt = Date.now();
    const res = await get({ pageSize: 25 });
    const elapsedMs = Date.now() - startedAt;
    expect(res.status).toBe(200);
    expect(res.body.data.transactions).toHaveLength(25);
    expect(res.body.data.total).toBe(pairCount + plainCount);
    expect(res.body.data.transactions.some(t => t.category === 'storeHorsePurchaseBurn')).toBe(false);
    expect(elapsedMs).toBeLessThan(maxPageMs);
  }, 60_000);

  it('walks pages by cursor without skipping or repeating a row or showing a mirror row', async () => {
    const { ids, sizes } = await walkPages({
      fetchPage: async cursor => {
        const res = await get({ pageSize: 25, ...(cursor ? { cursor } : {}) });
        expect(res.status).toBe(200);
        return res.body.data;
      },
      idsOf: data => data.transactions.map(t => t.id),
      pageInfoOf: data => data.pageInfo,
      maxPages: 8,
    });
    expect(sizes.slice(0, 8).every(size => size === 25)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort((a, b) => b - a)).toEqual(ids);
    const shown = await prisma.userTransaction.findMany({
      where: { id: { in: ids } },
      select: { category: true },
    });
    expect(shown.some(row => row.category === 'storeHorsePurchaseBurn')).toBe(false);
  }, 60_000);
});
