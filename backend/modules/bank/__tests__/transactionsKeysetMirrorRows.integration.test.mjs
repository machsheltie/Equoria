/**
 * GET /api/v1/users/transactions keyset walk with the game-side mirror rows
 * hidden (Equoria-uwa53, on Equoria-qyhir).
 *
 * The Bank history hides a game-side row only when it mirrors a player row of
 * the same move. The hiding happens in the query's `where`, before the keyset
 * page is cut, so a walk by cursor must give every page full (until the last),
 * each visible row once, and never a hidden mirror row. Real backend, real
 * auth, real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { walkPages } from '../../../__tests__/helpers/keysetWalk.mjs';

const RUN = randomBytes(5).toString('hex');
const cleanup = createCleanupTracker();
const minute = 60_000;
const start = new Date('2026-03-02T09:00:00.000Z').getTime();

let user;
let token;
let gameSideIds;

const get = query =>
  request(app).get('/api/v1/users/transactions').set('Authorization', `Bearer ${token}`).query(query);

beforeAll(async () => {
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'transactions');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `txmirror-${RUN}@test.com`,
      username: `txmirror${RUN}`,
      password: 'irrelevant-hash',
      firstName: 'Tx',
      lastName: 'Mirror',
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  // 30 plain credits, and 20 shop purchases that each wrote the player's debit AND
  // the game's burn credit in the same instant. Interleaved, one minute apart.
  const data = [];
  for (let i = 0; i < 50; i += 1) {
    const createdAt = new Date(start + i * minute);
    if (i % 5 < 2) {
      data.push({
        userId: user.id,
        type: 'debit',
        amount: 100,
        category: 'horseTraderPurchase',
        description: `TestFixture-Mirror-player-${i}`,
        createdAt,
        metadata: {},
      });
      data.push({
        userId: user.id,
        type: 'credit',
        amount: 100,
        category: 'storeHorsePurchaseBurn',
        description: `TestFixture-Mirror-game-${i}`,
        createdAt,
        metadata: { systemAccount: 'burn', systemAccountSide: 'credit' },
      });
    } else {
      data.push({
        userId: user.id,
        type: 'credit',
        amount: 10,
        category: 'test',
        description: `TestFixture-Mirror-plain-${i}`,
        createdAt,
        metadata: {},
      });
    }
  }
  await prisma.userTransaction.createMany({ data });
  const game = await prisma.userTransaction.findMany({
    where: { userId: user.id, category: 'storeHorsePurchaseBurn' },
    select: { id: true },
  });
  gameSideIds = new Set(game.map(r => r.id));
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('transactions keyset walk with mirror rows hidden (Equoria-uwa53)', () => {
  it('fills every page, shows each player-side row once, newest first, and never a hidden mirror row', async () => {
    expect(gameSideIds.size).toBe(20);
    const { ids, sizes } = await walkPages({
      fetchPage: async cursor => {
        const res = await get({ pageSize: 12, ...(cursor ? { cursor } : {}) });
        expect(res.status).toBe(200);
        return res.body.data;
      },
      idsOf: data => data.transactions.map(t => t.id),
      pageInfoOf: data => data.pageInfo,
    });
    expect(sizes).toEqual([12, 12, 12, 12, 2]);
    expect(new Set(ids).size).toBe(50);
    expect(ids.some(id => gameSideIds.has(id))).toBe(false);
    expect([...ids].sort((a, b) => b - a)).toEqual(ids);
  }, 60_000);
});
