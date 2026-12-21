/**
 * The game's own Parade of a month's seasonal event is reachable in the running game
 * (Equoria-ni6lx; owner rulings Q-DESK-487, 524, 801).
 *
 * createEventParade had no caller. The owner-only admin route
 * POST /api/v1/admin/shows/event-parade is now that caller: Stacey names the Parade,
 * picks its discipline and sets its entry fee once the month's theme is published.
 * Nothing else decides a count, a date or a fee. No admin, moderator or player can
 * open one, and while the theme is not published nothing is created.
 *
 * Real Express app, real JWT, real CSRF, real staff check-in, real database. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-ni6lx';
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const showIds = [];
const themeIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } }), 'seasonalTheme');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}, 60000);

async function makeAccount(role) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${tag}`.slice(0, 30),
      email: `${prefix}-${role}-${tag}@test.local`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Parade',
      lastName: role,
      role,
      money: 0,
      settings: {},
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const device = await checkedInDeviceCookie(user.id);
  return { user, token, device };
}

async function openParadeAs(account, body) {
  const csrf = await fetchCsrf(app, {
    origin,
    extraCookies: [`accessToken=${account.token}`, account.device],
  });
  return request(app)
    .post('/api/v1/admin/shows/event-parade')
    .set('Authorization', `Bearer ${account.token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const paradeCount = () => prisma.show.count({ where: { showType: 'parade', name: { startsWith: prefix } } });

describe('the owner opens a seasonal-event Parade (Q-DESK-487, Q-DESK-524)', () => {
  const accounts = {};
  const monthKey = gameMonthKey(new Date());

  beforeAll(async () => {
    for (const role of ['moderator', 'admin', 'owner', 'user']) {
      accounts[role] = await makeAccount(role);
    }
    const existing = await prisma.seasonalTheme.findUnique({ where: { monthKey } });
    expect(existing).toBeNull();
    const theme = await prisma.seasonalTheme.create({ data: { monthKey, name: `${prefix} theme`, status: 'draft' } });
    themeIds.push(theme.id);
  }, 60000);

  it('refuses while the month theme is only a draft (409) and creates nothing', async () => {
    const before = await paradeCount();
    const res = await openParadeAs(accounts.owner, {
      name: `${prefix}-draft-${uid()}`,
      discipline: 'Dressage',
      entryFee: 50,
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('themeNotPublished');
    expect(await paradeCount()).toBe(before);
  });

  it('refuses an admin, a moderator and a player, and creates nothing', async () => {
    await prisma.seasonalTheme.update({ where: { monthKey }, data: { status: 'published', publishedAt: new Date() } });
    const before = await paradeCount();
    for (const role of ['admin', 'moderator', 'user']) {
      const res = await openParadeAs(accounts[role], {
        name: `${prefix}-${role}-${uid()}`,
        discipline: 'Dressage',
        entryFee: 50,
      });
      expect(res.status).toBe(403);
    }
    expect(await paradeCount()).toBe(before);
  });

  it('creates the Parade with the fee Stacey set: no host, no club, no prize of its own, open for a week', async () => {
    const name = `${prefix}-open-${uid()}`;
    const res = await openParadeAs(accounts.owner, { name, discipline: 'Dressage', level: 3, entryFee: 75 });
    expect(res.status).toBe(201);
    const { show } = res.body.data;
    showIds.push(show.id);
    const row = await prisma.show.findUnique({ where: { id: show.id } });
    expect(row.name).toBe(name);
    expect(row.showType).toBe('parade');
    expect(row.entryFee).toBe(75);
    expect(row.levelMin).toBe(3);
    expect(row.levelMax).toBe(3);
    expect(row.status).toBe('open');
    expect(row.prize).toBe(0);
    expect(row.createdByUserId).toBeNull();
    expect(row.createdByClubId).toBeNull();
    expect(row.runDate.getTime() - row.openDate.getTime()).toBe(7 * 24 * 3_600_000);
  });

  it('refuses a missing fee or a fee over 100,000 (400); the game never defaults a fee', async () => {
    const before = await paradeCount();
    const noFee = await openParadeAs(accounts.owner, { name: `${prefix}-nofee-${uid()}`, discipline: 'Dressage' });
    expect(noFee.status).toBe(400);
    expect(noFee.body.code).toBe('invalidEventParade');
    const tooBig = await openParadeAs(accounts.owner, {
      name: `${prefix}-big-${uid()}`,
      discipline: 'Dressage',
      entryFee: 100_001,
    });
    expect(tooBig.status).toBe(400);
    expect(await paradeCount()).toBe(before);
  });

  it('refuses a second Parade with a name already taken (409)', async () => {
    const name = `${prefix}-dup-${uid()}`;
    const first = await openParadeAs(accounts.owner, { name, discipline: 'Dressage', entryFee: 10 });
    expect(first.status).toBe(201);
    showIds.push(first.body.data.show.id);
    const second = await openParadeAs(accounts.owner, { name, discipline: 'Dressage', entryFee: 10 });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('showNameTaken');
  });
});
