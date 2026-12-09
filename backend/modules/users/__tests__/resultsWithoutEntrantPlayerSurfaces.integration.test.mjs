/**
 * A result with no recorded entrant is the horse owner's on the profile
 * stats, the prize history and While You Were Away (Equoria-wkcia, owner
 * ruling Q-DESK-537 A), the same rule My Results and the hub already use
 * (resultsOfPlayer, Equoria-jea5a). A row with a recorded entrant never
 * reaches the horse's current owner.
 *
 * Real app, real auth, real Prisma against equoria_test; cleanup is registered
 * before seeding and scoped to the ids created here.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const rand = () => randomBytes(6).toString('hex');

describe('Results with no recorded entrant on stats, prize history and While You Were Away (Equoria-wkcia)', () => {
  const cleanup = createCleanupTracker();
  const resultIds = [];
  const showIds = [];
  const horseIds = [];
  const userIds = [];

  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { id: { in: resultIds } } }), 'competitionResults');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  let owner;
  let ownerToken;
  let other;
  let otherToken;
  let noEntrantResult;

  async function makeUser(label) {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `wkcia-${label}-${rand()}@test.com`,
        username: `wkcia${label}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'No',
        lastName: 'Entrant',
        money: 5000,
      },
    });
    userIds.push(user.id);
    return user;
  }

  const get = (path, token) => request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    owner = await makeUser('owner');
    other = await makeUser('other');

    const ownerHorse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-wkcia-horse-${rand()}`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: gameCalendarDate(new Date(), -6 * 365),
        healthStatus: 'Excellent',
        userId: owner.id,
      },
      horseIds,
    );

    const show = await prisma.show.create({
      data: {
        name: `TestFixture-wkcia-show-${rand()}`,
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 999,
        entryFee: 100,
        prize: 1000,
        runDate: new Date(Date.now() - 60 * 60 * 1000),
        status: 'completed',
        openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        closeDate: new Date(Date.now() - 60 * 60 * 1000),
      },
    });
    showIds.push(show.id);

    // A legacy row: no recorded entrant, on a horse the owner holds.
    noEntrantResult = await prisma.competitionResult.create({
      data: {
        horseId: ownerHorse.id,
        showId: show.id,
        entrantUserId: null,
        score: 88.5,
        placement: 1,
        discipline: show.discipline,
        runDate: show.runDate,
        showName: show.name,
        prizeWon: 500,
      },
    });
    resultIds.push(noEntrantResult.id);

    ownerToken = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    otherToken = generateTestToken({ id: other.id, email: other.email, role: 'user' });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  describe('profile stats', () => {
    it('counts the no-entrant result for the horse owner', async () => {
      const res = await get(`/api/v1/users/${owner.id}/competition-stats`, ownerToken);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ totalCompetitions: 1, totalWins: 1, totalPrizeMoney: 500 });
    });

    it('never counts it for another player', async () => {
      const res = await get(`/api/v1/users/${other.id}/competition-stats`, otherToken);
      expect(res.status).toBe(200);
      expect(res.body.totalCompetitions).toBe(0);
    });
  });

  describe('prize history', () => {
    it('lists the no-entrant result for the horse owner', async () => {
      const res = await get(`/api/v1/users/${owner.id}/prize-history`, ownerToken);
      expect(res.status).toBe(200);
      expect(res.body.data.pagination.total).toBe(1);
      expect(res.body.data.prizeHistory.map(r => r.competitionResultId)).toEqual([noEntrantResult.id]);
    });

    it('never lists it for another player', async () => {
      const res = await get(`/api/v1/users/${other.id}/prize-history`, otherToken);
      expect(res.status).toBe(200);
      expect(res.body.data.pagination.total).toBe(0);
      expect(res.body.data.prizeHistory).toEqual([]);
    });
  });

  describe('While You Were Away', () => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const resultItems = res => res.body.data.items.filter(item => item.type === 'competition-result');

    it('reports the no-entrant result to the horse owner', async () => {
      const res = await get(`/api/v1/while-you-were-gone?since=${encodeURIComponent(since)}`, ownerToken);
      expect(res.status).toBe(200);
      expect(resultItems(res)).toHaveLength(1);
    });

    it('never reports it to another player', async () => {
      const res = await get(`/api/v1/while-you-were-gone?since=${encodeURIComponent(since)}`, otherToken);
      expect(res.status).toBe(200);
      expect(resultItems(res)).toHaveLength(0);
    });
  });

  describe('a horse sold after a show with a recorded entrant', () => {
    // The seller entered the show (entrantUserId = seller); the horse then
    // passed to the buyer. The result is the entrant's on every surface and
    // never reaches the horse's current owner (resultsOfPlayer).
    let seller;
    let buyer;
    let sellerToken;
    let buyerToken;
    let soldResult;

    beforeAll(async () => {
      seller = await makeUser('seller');
      buyer = await makeUser('buyer');
      sellerToken = generateTestToken({ id: seller.id, email: seller.email, role: 'user' });
      buyerToken = generateTestToken({ id: buyer.id, email: buyer.email, role: 'user' });

      const soldHorse = await createTestHorse(
        prisma,
        {
          name: `TestFixture-wkcia-sold-${rand()}`,
          sex: 'Mare',
          age: 6,
          dateOfBirth: gameCalendarDate(new Date(), -6 * 365),
          healthStatus: 'Excellent',
          userId: seller.id,
        },
        horseIds,
      );

      const show = await prisma.show.create({
        data: {
          name: `TestFixture-wkcia-sold-show-${rand()}`,
          discipline: 'Dressage',
          levelMin: 1,
          levelMax: 999,
          entryFee: 100,
          prize: 1000,
          runDate: new Date(Date.now() - 60 * 60 * 1000),
          status: 'completed',
          openDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
          closeDate: new Date(Date.now() - 60 * 60 * 1000),
        },
      });
      showIds.push(show.id);

      soldResult = await prisma.competitionResult.create({
        data: {
          horseId: soldHorse.id,
          showId: show.id,
          entrantUserId: seller.id,
          score: 91.0,
          placement: 1,
          discipline: show.discipline,
          runDate: show.runDate,
          showName: show.name,
          prizeWon: 500,
        },
      });
      resultIds.push(soldResult.id);

      // The sale: the horse now belongs to the buyer; the entrant does not change.
      await prisma.horse.update({ where: { id: soldHorse.id }, data: { userId: buyer.id } });
    }, 60000);

    describe('profile stats', () => {
      it('keeps the result on the entrant stats', async () => {
        const res = await get(`/api/v1/users/${seller.id}/competition-stats`, sellerToken);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ totalCompetitions: 1, totalWins: 1, totalPrizeMoney: 500 });
      });

      it('does not count it for the new owner', async () => {
        const res = await get(`/api/v1/users/${buyer.id}/competition-stats`, buyerToken);
        expect(res.status).toBe(200);
        expect(res.body.totalCompetitions).toBe(0);
      });
    });

    describe('prize history', () => {
      it('keeps the result in the entrant prize history', async () => {
        const res = await get(`/api/v1/users/${seller.id}/prize-history`, sellerToken);
        expect(res.status).toBe(200);
        expect(res.body.data.pagination.total).toBe(1);
        expect(res.body.data.prizeHistory.map(r => r.competitionResultId)).toEqual([soldResult.id]);
      });

      it('does not list it for the new owner', async () => {
        const res = await get(`/api/v1/users/${buyer.id}/prize-history`, buyerToken);
        expect(res.status).toBe(200);
        expect(res.body.data.pagination.total).toBe(0);
        expect(res.body.data.prizeHistory).toEqual([]);
      });
    });

    describe('While You Were Away', () => {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const resultItems = res => res.body.data.items.filter(item => item.type === 'competition-result');

      it('reports the result to the entrant', async () => {
        const res = await get(`/api/v1/while-you-were-gone?since=${encodeURIComponent(since)}`, sellerToken);
        expect(res.status).toBe(200);
        expect(resultItems(res)).toHaveLength(1);
      });

      it('does not report it to the new owner', async () => {
        const res = await get(`/api/v1/while-you-were-gone?since=${encodeURIComponent(since)}`, buyerToken);
        expect(res.status).toBe(200);
        expect(resultItems(res)).toHaveLength(0);
      });
    });
  });
});
