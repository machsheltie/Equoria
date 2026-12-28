/**
 * Staff can read a horse's Prestige ledger (Equoria-eonrf).
 *
 * GET /api/v1/admin/horses/:id/prestige-ledger is read-only, behind the admin
 * router's gate (Owner and Admins, checked in). A moderator, a player and an
 * anonymous caller are refused; an unknown horse is 404 and a bad id is 400.
 *
 * Real Express app, real JWT, real staff check-in, real DB, rows written by the
 * real settlement writer. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { recordHorsePrestigeTx } from '../../horses/index.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-eonrf';
const tag = () => randomBytes(4).toString('hex');

async function makeAccount(role) {
  const t = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${role}-${t}@example.com`,
      username: `${fixturePrefix}-${role}-${t}`.slice(0, 30),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Ledger',
      lastName: role,
      role,
      money: 0,
      settings: {},
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const device = await checkedInDeviceCookie(user.id);
  return { user, token, device };
}

const getAs = (account, path) =>
  request(app)
    .get(path)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Origin', origin)
    .set('Cookie', [`accessToken=${account.token}`, account.device]);

describe('GET /api/v1/admin/horses/:id/prestige-ledger', () => {
  const cleanup = createCleanupTracker();
  const horseIds = [];
  const showIds = [];
  const accounts = {};
  let horse;
  let emptyHorse;

  beforeAll(async () => {
    for (const role of ['user', 'moderator', 'admin', 'owner']) {
      accounts[role] = await makeAccount(role);
    }
    const userIds = Object.values(accounts).map(a => a.user.id);
    cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
    cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'fixture horses');
    cleanup.add(() => deleteUsersInLockOrder(userIds), 'accounts');

    horse = await createTestHorse(prisma, { name: `${fixturePrefix}-horse-${tag()}`, sex: 'Mare' }, horseIds);
    emptyHorse = await createTestHorse(prisma, { name: `${fixturePrefix}-empty-${tag()}`, sex: 'Mare' }, horseIds);

    // Settled out of creation order: the ledger is read oldest first by settlement time.
    const settle = async (discipline, placement, settledAt) => {
      const show = await prisma.show.create({
        data: {
          name: `${fixturePrefix}-${discipline}-${tag()}`,
          discipline,
          entryFee: 0,
          levelMin: 1,
          levelMax: 1,
          prize: 0,
          runDate: new Date(),
          status: 'completed',
        },
      });
      showIds.push(show.id);
      const field = [{ horseId: horse.id, ownerId: 'ownerA', placement }];
      for (let i = 1; i < 5; i++) {
        field.push({ horseId: -i, ownerId: `owner${i}`, placement: i < placement ? i : i + 1 });
      }
      await prisma.$transaction(tx =>
        recordHorsePrestigeTx(tx, { show, field, horseId: horse.id, settledAt: new Date(settledAt) }),
      );
    };
    await settle('Dressage', 2, '2026-12-22T12:00:00Z');
    await settle('Dressage', 1, '2026-12-20T12:00:00Z');
    await settle('Racing', 4, '2026-12-21T12:00:00Z');
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it.each([['admin'], ['owner']])('a checked-in %s reads the rows oldest first with their inputs', async role => {
    const res = await getAs(accounts[role], `/api/v1/admin/horses/${horse.id}/prestige-ledger`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ horseId: horse.id, total: 3, limit: 50, offset: 0 });
    expect(res.body.data.rows.map(r => r.settledAt)).toEqual([
      '2026-12-20T12:00:00.000Z',
      '2026-12-21T12:00:00.000Z',
      '2026-12-22T12:00:00.000Z',
    ]);
    expect(res.body.data.rows.map(r => r.placement)).toEqual([1, 4, 2]);
    expect(res.body.data.rows[0]).toMatchObject({
      discipline: 'Dressage',
      fieldSize: 5,
      distinctOwnerCount: 5,
      prestigeValid: true,
      prestigeAwarded: 10,
      rulesVersion: expect.any(String),
    });
    expect(typeof res.body.data.rows[0].levelWeight).toBe('number');
    expect(res.body.data.rows[0].showName).toMatch(/^TestFixture-eonrf-Dressage/);
  });

  it('pages with limit and offset and reports the full count', async () => {
    const res = await getAs(accounts.admin, `/api/v1/admin/horses/${horse.id}/prestige-ledger?limit=1&offset=1`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ total: 3, limit: 1, offset: 1 });
    expect(res.body.data.rows).toHaveLength(1);
    expect(res.body.data.rows[0].placement).toBe(4);
  });

  it('a horse with no ledger rows answers 200 with an empty list', async () => {
    const res = await getAs(accounts.admin, `/api/v1/admin/horses/${emptyHorse.id}/prestige-ledger`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ total: 0, rows: [] });
  });

  it.each([['user'], ['moderator']])('refuses a %s with 403', async role => {
    const res = await getAs(accounts[role], `/api/v1/admin/horses/${horse.id}/prestige-ledger`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.data).toBeUndefined();
  });

  it('refuses an anonymous caller with 401', async () => {
    const res = await request(app).get(`/api/v1/admin/horses/${horse.id}/prestige-ledger`).set('Origin', origin);

    expect(res.status).toBe(401);
  });

  it('answers 404 for a horse that does not exist', async () => {
    const res = await getAs(accounts.admin, '/api/v1/admin/horses/2000000000/prestige-ledger');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it.each([['abc'], ['0'], ['-3'], ['1.5'], ['99999999999']])('answers 400 for the id %s', async badId => {
    const res = await getAs(accounts.admin, `/api/v1/admin/horses/${badId}/prestige-ledger`);

    expect(res.status).toBe(400);
  });

  it.each([['limit=0'], ['limit=201'], ['limit=x'], ['offset=-1']])('answers 400 for %s', async query => {
    const res = await getAs(accounts.admin, `/api/v1/admin/horses/${horse.id}/prestige-ledger?${query}`);

    expect(res.status).toBe(400);
  });
});
