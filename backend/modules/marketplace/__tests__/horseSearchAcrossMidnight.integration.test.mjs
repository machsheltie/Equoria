/**
 * One moment for one search (Equoria-aqxv4.4, Codex qrkmj-r110).
 *
 * Who stands at stud and who passes an age filter depends on the Eastern date. A search that
 * asks the clock once for its count, again for its page and again for its rows gives answers
 * that do not fit together when Eastern midnight falls between them.
 *
 * Real database rows, real queries; only Date is set by hand, and it is moved past midnight
 * between two reads. The HTTP cases hold a real table lock so that the request is still
 * reading when the day ends.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, jest, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { horseSearchPage, parseHorseSearch } from '../services/horseSearchQuery.mjs';

const PREFIX = 'TestFixture-aqxv44-midnight';

const tag = () => randomBytes(6).toString('hex');

describe('the sale catalog across Eastern midnight (Equoria-aqxv4.4)', () => {
  const barrierClient = createBarrierClient();
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  const breedIds = [];
  let breed;
  let viewer;
  let seller;
  let run;

  async function player(role) {
    const suffix = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${PREFIX}-${role}-${suffix}`,
        email: `${PREFIX}-${role}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Midnight',
        lastName: role,
        money: 1000,
      },
    });
    userIds.push(user.id);
    return { user, token: () => generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  beforeEach(async () => {
    userIds.length = 0;
    horseIds.length = 0;
    breedIds.length = 0;
    run = tag();
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
    cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
    breed = await prisma.breed.create({
      data: { name: `${PREFIX}-${run}`, description: 'midnight fixture breed' },
    });
    breedIds.push(breed.id);
    viewer = await player('viewer');
    seller = await player('seller');
  });

  afterEach(async () => {
    await cleanup.run();
  });

  afterAll(async () => {
    await barrierClient.$disconnect();
  });

  /** A horse born so that it is `ageYears` old on the date of `on`. */
  async function horse(label, ageYears, on, overrides) {
    const h = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `${PREFIX}-${run}-${label}`,
        sex: 'Stallion',
        dateOfBirth: birthDateForAge(ageYears, on),
        age: ageYears,
        breedId: breed.id,
        userId: seller.user.id,
        healthStatus: 'Good',
        lastFedDate: on,
        phenotype: { colorName: 'Standard Bay' },
        ...overrides,
      }),
    });
    horseIds.push(h.id);
    return h;
  }

  /** A stallion who is 20 before the midnight and 21 after it: at stud only before. */
  const lastDayStallion = (night, overrides) =>
    horse('lastDay', 21, night.afterMidnight, {
      age: 20,
      studStatus: studStatuses.public,
      ...overrides,
    });

  const forSale = salePrice => ({ forSale: true, salePrice });

  /** The real client; the day ends as soon as the matches have been counted. */
  const endingAfterCount = night =>
    prisma.$extends({
      query: {
        async $allOperations({ operation, args, query }) {
          const answer = await query(args);
          if (operation === 'count') {
            jest.setSystemTime(night.afterMidnight);
          }
          return answer;
        },
      },
    });

  async function searchAcross(night, query) {
    const { items, total } = await horseSearchPage(parseHorseSearch({ name: run, ...query }), viewer.user.id, {
      client: endingAfterCount(night),
    });
    // The day did end between the reads.
    expect(Date.now()).toBe(night.afterMidnight.getTime());
    return { ids: items.map(h => h.id), total };
  }

  const allOffers = { forSale: 'true', atStud: 'true', sort: 'priceAsc' };

  it(
    'repeats no horse on the last page when a stallion turns 21 between the count and the page',
    nearMidnight(barrierClient, async night => {
      for (let i = 1; i <= 9; i += 1) {
        await horse(`sale${i}`, 5, night.beforeMidnight, forSale(i * 100));
      }
      const stallion = await lastDayStallion(night, { studFee: 1000 });

      const fourth = await searchAcross(night, { ...allOffers, limit: '3', page: '4' });

      expect(fourth).toEqual({ ids: [stallion.id], total: 10 });
    }),
  );

  it(
    'reads the age filters of the price order on the day it counted them',
    nearMidnight(barrierClient, async night => {
      // 4 before the midnight and 5 after it.
      await horse('turnsFive', 5, night.afterMidnight, { age: 4, ...forSale(1) });
      const six = await horse('six', 6, night.beforeMidnight, forSale(100));
      // 8 before the midnight and 9 after it.
      const turnsNine = await horse('turnsNine', 9, night.afterMidnight, {
        age: 8,
        ...forSale(200),
      });

      const page = await searchAcross(night, { ...allOffers, minAge: '5', maxAge: '8' });

      expect(page).toEqual({ ids: [six.id, turnsNine.id], total: 2 });
    }),
  );

  it(
    'places a stallion by the offers he stood for on the day of the search',
    nearMidnight(barrierClient, async night => {
      const stallion = await lastDayStallion(night, { studFee: 1, ...forSale(900) });
      const other = await horse('other', 5, night.beforeMidnight, forSale(500));

      const page = await searchAcross(night, allOffers);

      expect(page).toEqual({ ids: [stallion.id, other.id], total: 2 });
    }),
  );

  const get = path => request(app).get(path).set('Authorization', `Bearer ${viewer.token()}`);

  it(
    'answers an at-stud search with the stud terms it matched, though the day ends before the rows are made',
    nearMidnight(barrierClient, async night => {
      const stallion = await lastDayStallion(night, { studFee: 300, lastVettedDate: night.beforeMidnight });

      // The shortlist is read after the search, so the request waits there.
      const res = await night.waitPastMidnight(
        tx => tx.$executeRaw`LOCK TABLE "horse_shortlists" IN ACCESS EXCLUSIVE MODE`,
        () => get(`/api/v1/marketplace/search?name=${run}&atStud=true`),
      );

      expect(res.status).toBe(200);
      expect(res.body.data.horses.map(h => [h.id, h.stud])).toEqual([[stallion.id, { mode: 'public', fee: 300 }]]);
      // At stud and retired would contradict each other on one row.
      expect(res.body.data.horses[0].displayedHealth).toBe('Excellent');
    }),
  );

  it(
    'answers My listings with the stud terms it listed, though the day ends before the rows are made',
    nearMidnight(barrierClient, async night => {
      const stallion = await lastDayStallion(night, { studFee: 300, userId: viewer.user.id });

      // Each listing names its breed, so the request waits there with the horses chosen.
      const res = await night.waitPastMidnight(
        tx => tx.$executeRaw`LOCK TABLE "breeds" IN ACCESS EXCLUSIVE MODE`,
        () => get('/api/v1/marketplace/my-listings?page=1'),
      );

      expect(res.status).toBe(200);
      expect(res.body.pagination.total).toBe(1);
      expect(res.body.data.map(h => [h.id, h.stud])).toEqual([[stallion.id, { mode: 'public', fee: 300 }]]);
    }),
  );
});
