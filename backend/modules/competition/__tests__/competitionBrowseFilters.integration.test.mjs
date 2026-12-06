/**
 * GET /api/v1/competition — server-side browsing filters & pagination (Equoria-c9tbd, BF-08).
 *
 * Verifies real-DB filtering for:
 * - unenteredOnly=true (excludes shows the authenticated player already entered)
 * - discipline (canonical name or slug, case-insensitive)
 * - dateRange (closing, today, week, month — Eastern game clock, closeDate fallback to runDate)
 * - entryFee (free, under100, range, over500)
 * - prize (none, under1000, range, over5000)
 * - showType (ridden, conformation)
 * - multi-page pagination (page, limit, totalRecords, totalPages, hasNextPage, hasPrevPage)
 * - 400 validation on unknown / malformed filter values
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const tag = randomBytes(4).toString('hex');
const cleanup = createCleanupTracker();

let token;
let user;
let otherUser;
let userHorse;
let otherHorse;
const createdShowIds = [];

let enteredShow;
let otherEnteredShow;
let jumpingFreeShow;
let reiningHighFeeShow;
let conformationShow;
let closingSoonShow;
let closingTodayShow;
let pastCloseShow;
const paginationShows = [];

const get = query =>
  request(app).get(`/api/v1/competition${query}`).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

async function collectAllIds(query) {
  const ids = new Set();
  for (let page = 1; page <= 200; page += 1) {
    const sep = query ? '&' : '';
    const res = await get(`?${query}${sep}limit=100&page=${page}`);
    expect(res.status).toBe(200);
    res.body.data.forEach(item => ids.add(item.id));
    if (!res.body.pagination.hasNextPage) {
      break;
    }
  }
  return ids;
}

beforeAll(async () => {
  cleanup.add(
    () =>
      createdShowIds.length > 0 ? prisma.show.deleteMany({ where: { id: { in: createdShowIds } } }) : Promise.resolve(),
    'shows',
  );
  cleanup.add(
    () =>
      prisma.horse.deleteMany({
        where: { id: { in: [userHorse?.id, otherHorse?.id].filter(Boolean) } },
      }),
    'horses',
  );
  cleanup.add(
    () =>
      prisma.user.deleteMany({
        where: { id: { in: [user?.id, otherUser?.id].filter(Boolean) } },
      }),
    'users',
  );

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `browse-filter-u1-${tag}@test.com`,
      username: `bfu1${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Browse',
      lastName: 'One',
      money: 50000,
    },
  });
  otherUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `browse-filter-u2-${tag}@test.com`,
      username: `bfu2${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Browse',
      lastName: 'Two',
      money: 50000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  userHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-BF-U1Horse-${tag}`,
      sex: 'Mare',
      dateOfBirth: new Date('2021-01-01'),
      age: 4,
      userId: user.id,
    }),
  });
  otherHorse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-BF-U2Horse-${tag}`,
      sex: 'Stallion',
      dateOfBirth: new Date('2021-01-01'),
      age: 4,
      userId: otherUser.id,
    }),
  });

  const now = new Date();
  const in2Hours = new Date(now.getTime() + 2 * 3_600_000);
  const endOfTodayEastern = new Date(startOfGameDayIndex(gameDayIndex(now) + 1).getTime() - 1000);
  const todayTarget = endOfTodayEastern.getTime() > now.getTime() + 5000 ? endOfTodayEastern : null;
  const in3Days = new Date(startOfGameDayIndex(gameDayIndex(now) + 3).getTime() + 12 * 3_600_000);
  const in14Days = new Date(startOfGameDayIndex(gameDayIndex(now) + 14).getTime() + 12 * 3_600_000);
  const in45Days = new Date(startOfGameDayIndex(gameDayIndex(now) + 45).getTime() + 12 * 3_600_000);
  const pastClose = new Date(now.getTime() - 2 * 3_600_000);

  const createShow = async data => {
    const row = await prisma.show.create({ data });
    createdShowIds.push(row.id);
    return row;
  };

  enteredShow = await createShow({
    name: `TestFixture-BF-Entered-${tag}`,
    discipline: 'Dressage',
    showType: 'ridden',
    levelMin: 4,
    levelMax: 4,
    status: 'open',
    entryFee: 50,
    prize: 500,
    runDate: in3Days,
    closeDate: in3Days,
  });

  otherEnteredShow = await createShow({
    name: `TestFixture-BF-OtherEntered-${tag}`,
    discipline: 'Dressage',
    showType: 'ridden',
    levelMin: 4,
    levelMax: 4,
    status: 'open',
    entryFee: 250,
    prize: 2500,
    runDate: in3Days,
    closeDate: in3Days,
  });

  jumpingFreeShow = await createShow({
    name: `TestFixture-BF-JumpingFree-${tag}`,
    discipline: 'Show Jumping',
    showType: 'ridden',
    levelMin: 6,
    levelMax: 6,
    status: 'open',
    entryFee: 0,
    prize: 0,
    runDate: in14Days,
    closeDate: null,
  });

  reiningHighFeeShow = await createShow({
    name: `TestFixture-BF-ReiningHigh-${tag}`,
    discipline: 'Reining',
    showType: 'ridden',
    levelMin: 9,
    levelMax: 9,
    status: 'open',
    entryFee: 800,
    prize: 8000,
    runDate: in45Days,
    closeDate: in45Days,
  });

  conformationShow = await createShow({
    name: `TestFixture-BF-Conformation-${tag}`,
    discipline: 'Dressage',
    showType: 'conformation',
    levelMin: 1,
    levelMax: 20,
    status: 'open',
    entryFee: 100,
    prize: 1000,
    runDate: in3Days,
    closeDate: in3Days,
  });

  closingSoonShow = await createShow({
    name: `TestFixture-BF-ClosingSoon-${tag}`,
    discipline: 'Endurance',
    showType: 'ridden',
    levelMin: 5,
    levelMax: 5,
    status: 'open',
    entryFee: 75,
    prize: 750,
    runDate: in2Hours,
    closeDate: in2Hours,
  });

  if (todayTarget) {
    closingTodayShow = await createShow({
      name: `TestFixture-BF-ClosingToday-${tag}`,
      discipline: 'Endurance',
      showType: 'ridden',
      levelMin: 5,
      levelMax: 5,
      status: 'open',
      entryFee: 75,
      prize: 750,
      runDate: todayTarget,
      closeDate: todayTarget,
    });
  }

  pastCloseShow = await createShow({
    name: `TestFixture-BF-PastClose-${tag}`,
    discipline: 'Endurance',
    showType: 'ridden',
    levelMin: 5,
    levelMax: 5,
    status: 'open',
    entryFee: 75,
    prize: 750,
    runDate: pastClose,
    closeDate: pastClose,
  });

  // 5 dedicated shows for clean multi-page pagination assertions (unique level 19 + discipline Vaulting)
  for (let i = 0; i < 5; i += 1) {
    const runDate = new Date(in14Days.getTime() + (i + 1) * 60_000);
    const s = await createShow({
      name: `TestFixture-BF-Page-${i + 1}-${tag}`,
      discipline: 'Vaulting',
      showType: 'ridden',
      levelMin: 19,
      levelMax: 19,
      status: 'open',
      entryFee: 120,
      prize: 1200,
      runDate,
      closeDate: runDate,
    });
    paginationShows.push(s);
  }

  await prisma.showEntry.create({
    data: { showId: enteredShow.id, horseId: userHorse.id, userId: user.id, feePaid: 50 },
  });
  await prisma.showEntry.create({
    data: { showId: otherEnteredShow.id, horseId: otherHorse.id, userId: otherUser.id, feePaid: 250 },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('GET /api/v1/competition server-side filters and pagination (Equoria-c9tbd)', () => {
  it('filters out shows the player already entered when unenteredOnly=true', async () => {
    const unenteredIds = await collectAllIds('unenteredOnly=true&level=4&discipline=dressage');
    expect(unenteredIds.has(enteredShow.id)).toBe(false);
    expect(unenteredIds.has(otherEnteredShow.id)).toBe(true);

    const allIds = await collectAllIds('unenteredOnly=false&level=4&discipline=dressage');
    expect(allIds.has(enteredShow.id)).toBe(true);
    expect(allIds.has(otherEnteredShow.id)).toBe(true);
  });

  it('filters by discipline using either slug or canonical name', async () => {
    const slugIds = await collectAllIds('discipline=show-jumping');
    expect(slugIds.has(jumpingFreeShow.id)).toBe(true);
    expect(slugIds.has(reiningHighFeeShow.id)).toBe(false);

    const nameIds = await collectAllIds('discipline=Show%20Jumping');
    expect(nameIds.has(jumpingFreeShow.id)).toBe(true);
    expect(nameIds.has(enteredShow.id)).toBe(false);
  });

  it('filters by entryFee and prize buckets with exact non-overlapping bounds', async () => {
    const freeIds = await collectAllIds('entryFee=free&discipline=show-jumping');
    expect(freeIds.has(jumpingFreeShow.id)).toBe(true);
    expect(freeIds.has(enteredShow.id)).toBe(false);

    const under100Ids = await collectAllIds('entryFee=under100&level=4');
    expect(under100Ids.has(enteredShow.id)).toBe(true);
    expect(under100Ids.has(otherEnteredShow.id)).toBe(false);

    const rangeIds = await collectAllIds('entryFee=range&prize=range&level=4');
    expect(rangeIds.has(otherEnteredShow.id)).toBe(true);
    expect(rangeIds.has(enteredShow.id)).toBe(false);

    const highIds = await collectAllIds('entryFee=over500&prize=over5000');
    expect(highIds.has(reiningHighFeeShow.id)).toBe(true);
    expect(highIds.has(otherEnteredShow.id)).toBe(false);

    const noPrizeIds = await collectAllIds('prize=none&discipline=show-jumping');
    expect(noPrizeIds.has(jumpingFreeShow.id)).toBe(true);
    expect(noPrizeIds.has(reiningHighFeeShow.id)).toBe(false);

    const under1000PrizeIds = await collectAllIds('prize=under1000&level=4');
    expect(under1000PrizeIds.has(enteredShow.id)).toBe(true);
    expect(under1000PrizeIds.has(otherEnteredShow.id)).toBe(false);
  });

  it('filters by dateRange on closeDate (with runDate fallback) and excludes already-closed shows', async () => {
    const closingIds = await collectAllIds('dateRange=closing&discipline=endurance');
    expect(closingIds.has(closingSoonShow.id)).toBe(true);
    expect(closingIds.has(pastCloseShow.id)).toBe(false);

    const todayIds = await collectAllIds('dateRange=today&discipline=endurance');
    expect(todayIds.has(pastCloseShow.id)).toBe(false);
    if (closingTodayShow) {
      expect(todayIds.has(closingTodayShow.id)).toBe(true);
    }
    const todayDressageIds = await collectAllIds('dateRange=today&discipline=dressage');
    expect(todayDressageIds.has(enteredShow.id)).toBe(false);

    const weekIds = await collectAllIds('dateRange=week&discipline=dressage');
    expect(weekIds.has(enteredShow.id)).toBe(true);
    expect(weekIds.has(otherEnteredShow.id)).toBe(true);

    // jumpingFreeShow has closeDate: null and runDate in 14 days -> excluded from week, included in month
    const jumpingWeekIds = await collectAllIds('dateRange=week&discipline=show-jumping');
    expect(jumpingWeekIds.has(jumpingFreeShow.id)).toBe(false);

    const jumpingMonthIds = await collectAllIds('dateRange=month&discipline=show-jumping');
    expect(jumpingMonthIds.has(jumpingFreeShow.id)).toBe(true);

    // reiningHighFeeShow is 45 days out -> excluded from month
    const reiningMonthIds = await collectAllIds('dateRange=month&discipline=reining');
    expect(reiningMonthIds.has(reiningHighFeeShow.id)).toBe(false);
  });

  it('filters by showType so ridden and conformation tabs paginate cleanly', async () => {
    const riddenIds = await collectAllIds('showType=ridden&discipline=dressage&level=4');
    expect(riddenIds.has(enteredShow.id)).toBe(true);
    expect(riddenIds.has(conformationShow.id)).toBe(false);

    const confIds = await collectAllIds('showType=conformation&discipline=dressage');
    expect(confIds.has(conformationShow.id)).toBe(true);
    expect(confIds.has(enteredShow.id)).toBe(false);
  });

  it('pages filtered results across multiple pages with accurate pagination metadata', async () => {
    const query = 'showType=ridden&discipline=vaulting&level=19&entryFee=range&prize=range';
    const seenIds = new Set();
    let totalReturned = 0;
    let firstPageMeta = null;
    let secondPageMeta = null;

    for (let page = 1; page <= 50; page += 1) {
      const res = await get(`?${query}&limit=2&page=${page}`);
      expect(res.status).toBe(200);
      if (page === 1) {
        firstPageMeta = res.body.pagination;
        expect(res.body.data).toHaveLength(2);
      } else if (page === 2) {
        secondPageMeta = res.body.pagination;
        expect(res.body.data).toHaveLength(2);
      }
      for (const row of res.body.data) {
        expect(seenIds.has(row.id)).toBe(false);
        seenIds.add(row.id);
        totalReturned += 1;
      }
      if (!res.body.pagination.hasNextPage) {
        break;
      }
    }

    expect(firstPageMeta.currentPage).toBe(1);
    expect(firstPageMeta.pageSize).toBe(2);
    expect(firstPageMeta.totalRecords).toBeGreaterThanOrEqual(5);
    expect(firstPageMeta.totalPages).toBeGreaterThanOrEqual(3);
    expect(firstPageMeta.hasNextPage).toBe(true);
    expect(firstPageMeta.hasPrevPage).toBe(false);

    expect(secondPageMeta.currentPage).toBe(2);
    expect(secondPageMeta.hasPrevPage).toBe(true);

    expect(seenIds.size).toBe(totalReturned);
    for (const s of paginationShows) {
      expect(seenIds.has(s.id)).toBe(true);
    }
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/v1/competition?unenteredOnly=true').set('Origin', ORIGIN);
    expect(res.status).toBe(401);
  });

  it.each([
    'discipline=made-up-sport',
    'discipline=dressage&discipline=reining',
    'dateRange=decade',
    'entryFee=cheap',
    'prize=millions',
    'showType=rodeo-only',
    'unenteredOnly=maybe',
  ])('returns 400 for invalid filter query "%s"', async query => {
    const res = await get(`?${query}`);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
