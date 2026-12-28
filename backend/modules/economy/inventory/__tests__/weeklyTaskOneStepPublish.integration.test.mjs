/**
 * One-step theme publication and the local release gate (Equoria-m1wpx, slice 9).
 *
 * Design K-08 / E-14: publishing a theme creates every week's set in ONE transaction, so a
 * refusal anywhere leaves the theme a draft with no set. Design T-12 / T-07: until the
 * shared release gate exists, the local gate must refuse a piece that does not score
 * today (decorations wait for the parade scorer).
 *
 * Real Express app for the route cases, real equoria_test, no mocks. Suite-owned far-future
 * month 2099-11, removed by id, fail loud.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../../tests/helpers/staffDeviceFixture.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { weeklyTaskWeekKeysForMonth } from '../../../events/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import {
  publishThemeWithWeeks,
  releaseGateProblem,
  WeeklyTaskPublishingError,
} from '../services/weeklyTaskPublishing.mjs';

const ORIGIN = 'http://localhost:3000';
const monthKey = '2099-11';
const weekKeys = weeklyTaskWeekKeysForMonth(monthKey);
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const base = '/api/v1/admin/weekly-tasks';

const scoring = allTackItems().filter(item => !item.comingSoon && !item.isCosmetic);
const pieceOne = scoring.find(item => item.category === 'saddle');
const pieceTwo = scoring.find(item => item.category === 'bridle');
const parade = allTackItems().find(item => item.id === 'snowflake-parade-tack');

const cleanup = createCleanupTracker();
const accounts = {};
let themeId;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeAccount(role) {
  const tag = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-m1wpx-onestep-${role}-${tag}@example.com`,
      username: `TestFixture-w9-${tag}${role[0]}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'OneStep',
      lastName: role,
      role,
      settings: {},
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const device = role === 'user' ? null : await checkedInDeviceCookie(user.id);
  return { user, token, device };
}

async function send(method, path, account, body) {
  const extraCookies = [`accessToken=${account.token}`, ...(account.device ? [account.device] : [])];
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies });
  const call = request(app)[method](path);
  return call
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const actor = () => ({ id: accounts.owner.user.id, role: 'owner' });
const everyWeek = (rewardItemId = pieceOne.id) => weekKeys.map(weekKey => ({ weekKey, rewardItemId }));
const setsInMonth = () => prisma.weeklyTaskSet.findMany({ where: { weekKey: { in: weekKeys } } });
const themeStatus = async () => (await prisma.seasonalTheme.findUnique({ where: { monthKey } })).status;

async function removeMonth() {
  const sets = await setsInMonth();
  await prisma.staffActionLog.deleteMany({ where: { actorId: accounts.owner.user.id } });
  await removeWeeklyFixtures(prisma, { setIds: sets.map(set => set.id), themeMonthKey: monthKey });
}

beforeAll(async () => {
  expect(pieceOne && pieceTwo && parade).toBeTruthy();
  expect(weekKeys.length).toBeGreaterThanOrEqual(4);
  await removeLeftoverWeeklyFixtures(prisma, monthKey);
  accounts.owner = await makeAccount('owner');
  accounts.player = await makeAccount('user');
  const ids = Object.values(accounts).map(account => account.user.id);
  cleanup.add(async () => {
    await removeMonth();
    await deleteUsersInLockOrder(ids);
  }, 'one-step fixtures');
}, 60000);

beforeEach(async () => {
  const theme = await prisma.seasonalTheme.create({ data: { monthKey, name: 'Harvest Fair' } });
  themeId = theme.id;
  await prisma.seasonalThemeItem.createMany({
    data: [pieceOne.id, pieceTwo.id].map(itemId => ({ themeId, itemId })),
  });
});

afterEach(removeMonth);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

async function refusal(promise) {
  const error = await promise.then(
    () => null,
    caught => caught,
  );
  expect(error).toBeInstanceOf(WeeklyTaskPublishingError);
  return error;
}

describe('one-step publish: theme and every week together', () => {
  it('publishes the theme and creates a set for every week of the month', async () => {
    const result = await publishThemeWithWeeks({
      actor: actor(),
      monthKey,
      weeks: everyWeek(),
      now: new Date('2099-10-01T12:00:00-04:00'),
    });
    expect(result.status).toBe('published');
    expect(result.omittedWeeks).toEqual([]);
    expect(result.weeks).toHaveLength(weekKeys.length);
    const sets = await prisma.weeklyTaskSet.findMany({
      where: { weekKey: { in: weekKeys } },
      include: { tasks: true },
    });
    expect(sets.map(set => set.weekKey).sort()).toEqual([...weekKeys].sort());
    for (const set of sets) {
      expect(set.themeId).toBe(themeId);
      expect(set.rewardItemId).toBe(pieceOne.id);
      expect(set.tasks).toHaveLength(5);
    }
    expect(await themeStatus()).toBe('published');
  });

  it('refuses a missing week and publishes nothing', async () => {
    const error = await refusal(
      publishThemeWithWeeks({
        actor: actor(),
        monthKey,
        weeks: everyWeek().slice(1),
        now: new Date('2099-10-01T12:00:00-04:00'),
      }),
    );
    expect(error.code).toBe('weekMissing');
    expect(await themeStatus()).toBe('draft');
    expect(await setsInMonth()).toHaveLength(0);
  });

  it('refuses a reward the gate refuses, before anything is written', async () => {
    const weeks = everyWeek();
    weeks[1] = { ...weeks[1], rewardItemId: parade.id };
    const error = await refusal(
      publishThemeWithWeeks({
        actor: actor(),
        monthKey,
        weeks,
        now: new Date('2099-10-01T12:00:00-04:00'),
      }),
    );
    expect(error.code).toBe('rewardRefused');
    expect(await themeStatus()).toBe('draft');
    expect(await setsInMonth()).toHaveLength(0);
  });

  it('rolls back every earlier week when the last week fails inside the transaction', async () => {
    const weeks = everyWeek();
    // A piece that scores but is not one of this theme's pieces: judged only under the lock.
    const outsider = scoring.find(item => ![pieceOne.id, pieceTwo.id].includes(item.id));
    weeks[weeks.length - 1] = { ...weeks.at(-1), rewardItemId: outsider.id };
    const error = await refusal(
      publishThemeWithWeeks({
        actor: actor(),
        monthKey,
        weeks,
        now: new Date('2099-10-01T12:00:00-04:00'),
      }),
    );
    expect(error.code).toBe('rewardNotInTheme');
    expect(await themeStatus()).toBe('draft');
    expect(await setsInMonth()).toHaveLength(0);
    expect(await prisma.staffActionLog.count({ where: { actorId: accounts.owner.user.id } })).toBe(0);
  });

  it('never creates a week that has already started and names it', async () => {
    const now = new Date(`${weekKeys[1]}T12:00:00-05:00`);
    const result = await publishThemeWithWeeks({
      actor: actor(),
      monthKey,
      weeks: everyWeek().slice(2),
      now,
    });
    expect(result.omittedWeeks).toEqual([weekKeys[0], weekKeys[1]]);
    expect((await setsInMonth()).map(set => set.weekKey).sort()).toEqual(weekKeys.slice(2));
    expect(await themeStatus()).toBe('published');
  });

  it('refuses a week that does not start in the month and a repeated week', async () => {
    for (const weeks of [
      [...everyWeek(), { weekKey: '2099-01-05', rewardItemId: pieceOne.id }],
      [...everyWeek(), everyWeek()[0]],
    ]) {
      const error = await refusal(publishThemeWithWeeks({ actor: actor(), monthKey, weeks }));
      expect(error.code).toBe('weeks');
    }
    expect(await themeStatus()).toBe('draft');
  });

  it('is owner-only over HTTP and publishes once', async () => {
    const path = `${base}/themes/${monthKey}/publish-with-weeks`;
    const denied = await send('post', path, accounts.player, { weeks: everyWeek() });
    expect([401, 403, 404]).toContain(denied.status);
    expect(await themeStatus()).toBe('draft');

    const ok = await send('post', path, accounts.owner, { weeks: everyWeek() });
    expect(ok.status).toBe(200);
    expect(ok.body.data.weeks).toHaveLength(weekKeys.length);
    expect(await themeStatus()).toBe('published');

    const again = await send('post', path, accounts.owner, { weeks: everyWeek() });
    expect(again.status).toBe(409);
    expect(await setsInMonth()).toHaveLength(weekKeys.length);
  });
});

describe('the local release gate (design T-12, until the shared gate exists)', () => {
  it('refuses every decoration, every piece that does not score, and an unknown id', () => {
    for (const item of allTackItems()) {
      const problem = releaseGateProblem(item.id);
      if (item.category === 'decorative' || item.comingSoon || item.isCosmetic) {
        expect(problem).toEqual(expect.any(String));
      } else {
        expect(problem).toBeNull();
      }
    }
    expect(releaseGateProblem('noSuchPiece')).toEqual(expect.any(String));
  });
});
