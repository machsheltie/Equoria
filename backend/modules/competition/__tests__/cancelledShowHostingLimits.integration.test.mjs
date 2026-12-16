/**
 * A show the game owner cancels gives its hosting slot back (Equoria-5lphl,
 * Q-DESK-818 A, 2026-12-16): it counts toward no hosting limit - the player
 * host's weekly shows, the club's 10 a week, the club Showcase every 14 days
 * and the club Championship once a month.
 *
 * Real database, no mocks: the real create route, the real club show service
 * and the real owner cancel.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { createClubShow } from '../shows/clubShowService.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import { basicWeeklyShowCreationLimit } from '../rules/showHostingLimits.mjs';
import { clubWeeklyShowLimit } from '../rules/clubShowRules.mjs';

const prefix = 'TestFixture-5lphl';
const uid = () => randomBytes(5).toString('hex');

const cleanup = createCleanupTracker();
const userIds = [];
const clubIds = [];
const showIds = [];
let host;
let token;
let csrf;

const createShowRequest = body =>
  request(app)
    .post('/api/v1/shows/create')
    .set('Origin', 'http://localhost:3000')
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set('Authorization', `Bearer ${token}`)
    .send(body);

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Cancel',
      lastName: 'Limits',
      money: 1000,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeClub() {
  const president = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'cancelled show limits test club',
      leaderId: president.id,
      treasuryBalance: 1_000_000,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.create({
    data: { clubId: club.id, userId: president.id, role: 'president' },
  });
  return { club, president };
}

async function createClubShowFor(club, president, kind) {
  const show = await createClubShow({
    clubId: club.id,
    userId: president.id,
    name: `${prefix}-${uid()}`,
    discipline: 'Dressage',
    level: 1,
    entryFee: 0,
    ...(kind ? { kind } : {}),
  });
  showIds.push(show.id);
  return show;
}

async function codeOfRefusal(promise) {
  try {
    await promise;
    return null;
  } catch (error) {
    return error.code;
  }
}

beforeAll(async () => {
  host = await makeUser();
  token = generateTestToken({ id: host.id, email: host.email, role: 'user' });
  csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
}, 30000);

afterAll(async () => {
  const playerShows = await prisma.show.findMany({
    where: { createdByUserId: { in: userIds } },
    select: { id: true },
  });
  const allShowIds = [...showIds, ...playerShows.map(show => show.id)];
  cleanup.add(() => releaseShowEscrow(allShowIds), 'releaseShowEscrow');
  cleanup.add(
    () =>
      prisma.staffActionLog.deleteMany({
        where: { targetType: 'show', targetId: { in: allShowIds.map(String) } },
      }),
    'staffActionLog',
  );
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: allShowIds } } }), 'show');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}, 60000);

describe('a cancelled show gives its hosting slot back (Q-DESK-818 A)', () => {
  it("player host's weekly limit: a cancelled show no longer counts", async () => {
    const created = [];
    for (let i = 0; i < basicWeeklyShowCreationLimit; i += 1) {
      const res = await createShowRequest({
        name: `${prefix}-p-${uid()}`,
        discipline: 'Dressage',
        entryFee: 0,
      });
      expect(res.status).toBe(201);
      created.push(res.body.data.show.id);
    }
    const full = await createShowRequest({ name: `${prefix}-p-${uid()}`, discipline: 'Dressage', entryFee: 0 });
    expect(full.status).toBe(409);

    await cancelShowByOwner(created[0]);

    const again = await createShowRequest({ name: `${prefix}-p-${uid()}`, discipline: 'Dressage', entryFee: 0 });
    expect(again.status).toBe(201);
  }, 60000);

  it("club's weekly limit: a cancelled club show no longer counts", async () => {
    const { club, president } = await makeClub();
    const created = [];
    for (let i = 0; i < clubWeeklyShowLimit; i += 1) {
      created.push(await createClubShowFor(club, president));
    }
    expect(await codeOfRefusal(createClubShowFor(club, president))).toBe('clubWeeklyShowLimitReached');

    await cancelShowByOwner(created[0].id);

    expect(await codeOfRefusal(createClubShowFor(club, president))).toBeNull();
  }, 60000);

  it('club Showcase: a cancelled Showcase does not hold the 14-day gap', async () => {
    const { club, president } = await makeClub();
    const first = await createClubShowFor(club, president, 'showcase');
    expect(await codeOfRefusal(createClubShowFor(club, president, 'showcase'))).toBe('clubShowcaseNotYet');

    await cancelShowByOwner(first.id);

    expect(await codeOfRefusal(createClubShowFor(club, president, 'showcase'))).toBeNull();
  }, 60000);

  it('club Championship: a cancelled Championship does not use the month', async () => {
    const { club, president } = await makeClub();
    const first = await createClubShowFor(club, president, 'championship');
    expect(await codeOfRefusal(createClubShowFor(club, president, 'championship'))).toBe('clubChampionshipNotYet');

    await cancelShowByOwner(first.id);

    expect(await codeOfRefusal(createClubShowFor(club, president, 'championship'))).toBeNull();
  }, 60000);
});
