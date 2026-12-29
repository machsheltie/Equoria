/**
 * Body ID validation integration tests (Equoria-rmmu4).
 *
 * Proves on the real Express app + real PostgreSQL database that every target
 * route using body ID checks:
 *   1. Accepts a numeric string ("5") identically to a number (5).
 *   2. Refuses lists ([5], ["5"]) and values above Postgres Int4 (2147483648)
 *      with HTTP 400 and plain validation words — never 500, never DB error
 *      text, and never charging coins or mutating inventory/rows.
 *   3. Refuses list values for `notes` on rider and trainer assignments.
 *   4. In groomAssignmentController, maps database/Prisma errors to a generic
 *      500 with no database text, while keeping 400 and authored words for
 *      plain refusals and horseRetired.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { createGroomAssignment } from '../../modules/grooms/controllers/groomAssignmentController.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-rmmu4-bodyid';
const abovePostgresInt = 2147483648;
const dbLeakPattern = /prisma|invalid value|expected int|postgres|sqlstate|column "|relation "|p20\d{2}/i;

const uniq = () => randomBytes(4).toString('hex');

function expectPlain400(res) {
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
  expect(typeof res.body.message).toBe('string');
  expect(res.body.message.length).toBeGreaterThan(0);
  expect(res.text).not.toMatch(dbLeakPattern);
}

describe('Body integer ID validation across routes (Equoria-rmmu4)', () => {
  const cleanup = createCleanupTracker();
  const createdHorseIds = [];

  let user;
  let token;
  let session;
  let horseA;
  let horseB;
  let retiredHorse;
  let groom;
  let conformationShow;
  let ownedRider;
  let freeAgentRider;
  let ownedTrainer;
  let trainerOfferId;

  const post = (path, body) =>
    request(app)
      .post(`/api/v1${path}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', session.cookieHeader)
      .set('X-CSRF-Token', session.csrfToken)
      .send(body);

  beforeAll(async () => {
    const tag = uniq();
    const now = new Date();

    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${tag}`,
        email: `${fixturePrefix}-${tag}@example.com`,
        password: 'irrelevant-hash-not-login',
        firstName: 'BodyId',
        lastName: 'Tester',
        level: 10,
        money: 20000,
        settings: {
          inventory: [
            {
              id: `inv-saddle-${tag}`,
              itemId: 'all-purpose-saddle',
              category: 'saddle',
              name: 'All-Purpose Saddle',
              bonus: 2,
              quantity: 1,
              equippedToHorseId: null,
              equippedToHorseName: null,
            },
            {
              id: `inv-glitter-${tag}`,
              itemId: 'glitter-spray',
              category: 'decorative',
              name: 'Glitter Spray',
              quantity: 1,
              equippedToHorseId: null,
              equippedToHorseName: null,
            },
          ],
        },
      },
    });

    token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    session = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });

    horseA = await createTestHorse(
      prisma,
      {
        name: `${fixturePrefix}-horseA-${tag}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(6),
        age: 6,
        userId: user.id,
        healthStatus: 'Excellent',
        lastFedDate: now,
        lastVettedDate: now,
        colorGeneticsTested: false,
        tack: { decorations: ['show-ribbon'] },
      },
      createdHorseIds,
    );

    horseB = await createTestHorse(
      prisma,
      {
        name: `${fixturePrefix}-horseB-${tag}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(5),
        age: 5,
        userId: user.id,
        healthStatus: 'Excellent',
        lastFedDate: now,
        lastVettedDate: now,
        colorGeneticsTested: false,
      },
      createdHorseIds,
    );

    retiredHorse = await createTestHorse(
      prisma,
      {
        name: `${fixturePrefix}-retired-${tag}`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(22),
        age: 22,
        userId: user.id,
        healthStatus: 'Excellent',
        lastFedDate: now,
        lastVettedDate: now,
      },
      createdHorseIds,
    );

    groom = await prisma.groom.create({
      data: {
        name: `${fixturePrefix}-groom-${tag}`,
        personality: 'gentle',
        starLevel: 'rookie',
        userId: user.id,
        isActive: true,
      },
    });

    conformationShow = await prisma.show.create({
      data: {
        name: `${fixturePrefix}-show-${tag}`,
        discipline: 'Conformation',
        levelMin: 1,
        levelMax: 10,
        entryFee: 100,
        prize: 500,
        openDate: new Date(now.getTime() - 3600_000),
        closeDate: new Date(now.getTime() + 7 * 86_400_000),
        runDate: new Date(now.getTime() + 7 * 86_400_000),
        showType: 'conformation',
        status: 'open',
      },
    });

    ownedRider = await prisma.rider.create({
      data: {
        firstName: 'Owned',
        lastName: `Rider-${tag}`,
        personality: 'methodical',
        starLevel: 'rookie',
        userId: user.id,
        hiredAt: new Date(now.getTime() - 86_400_000),
      },
    });

    freeAgentRider = await prisma.rider.create({
      data: {
        firstName: 'Pool',
        lastName: `Rider-${tag}`,
        personality: 'methodical',
        starLevel: 'rookie',
        userId: null,
        retired: false,
        hiredAt: new Date(now.getTime() - 86_400_000),
        freeAgentSince: new Date(now.getTime() - 3600_000),
      },
    });

    ownedTrainer = await prisma.trainer.create({
      data: {
        firstName: 'Owned',
        lastName: `Trainer-${tag}`,
        personality: 'focused',
        starLevel: 'rookie',
        speciality: 'Dressage',
        userId: user.id,
      },
    });

    trainerOfferId = `offer-${tag}`;
    await prisma.staffMarketplaceState.create({
      data: {
        userId: user.id,
        staffType: 'trainer',
        offers: [
          {
            marketplaceId: trainerOfferId,
            firstName: 'Market',
            lastName: `Trainer-${tag}`,
            personality: 'focused',
            starLevel: 'rookie',
            speciality: 'Dressage',
            sessionRate: 100,
            bio: 'Fixture trainer offer',
          },
        ],
        refreshCount: 0,
      },
    });

    // Scoped fail-loud cleanup in FK order
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'userTransaction');
    cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: { userId: user.id } }), 'riderSalaryPayment');
    cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: createdHorseIds } } }), 'trainingLog');
    cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: conformationShow.id } }), 'showEntry');
    cleanup.add(() => prisma.show.deleteMany({ where: { id: conformationShow.id } }), 'show');
    cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { userId: user.id } }), 'groomAssignment');
    cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { userId: user.id } }), 'riderAssignment');
    cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { userId: user.id } }), 'trainerAssignment');
    cleanup.add(
      () => prisma.horseRiderRelationship.deleteMany({ where: { horseId: { in: createdHorseIds } } }),
      'horseRiderRelationship',
    );
    cleanup.add(
      () => prisma.horseTrainerRelationship.deleteMany({ where: { horseId: { in: createdHorseIds } } }),
      'horseTrainerRelationship',
    );
    cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: user.id } }), 'marketplaceState');
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom.id } }), 'groom');
    cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: [ownedRider.id, freeAgentRider.id] } } }), 'riders');
    cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
    cleanup.add(() => cleanupTestHorses(prisma, createdHorseIds), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  }, 60_000);

  afterAll(() => cleanup.run(), 60_000);

  const moneyOf = async () => (await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } })).money;

  describe('Farrier POST /farrier/shoe-horse', () => {
    it.each([
      ['number list', () => [horseA.id]],
      ['string list', () => [String(horseA.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('refuses %s with 400 and leaves coins and horse unchanged', async (_label, makeId) => {
      const beforeMoney = await moneyOf();
      const res = await post('/farrier/shoe-horse', { horseId: makeId() });
      expectPlain400(res);
      expect(await moneyOf()).toBe(beforeMoney);
      const fresh = await prisma.horse.findUnique({ where: { id: horseA.id }, select: { lastShod: true } });
      expect(fresh.lastShod).toBeNull();
    });

    it('accepts numeric string horseId identically to number', async () => {
      const beforeMoney = await moneyOf();
      const res = await post('/farrier/shoe-horse', { horseId: String(horseA.id) });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(await moneyOf()).toBe(beforeMoney - 50);
      const fresh = await prisma.horse.findUnique({ where: { id: horseA.id }, select: { lastShod: true } });
      expect(fresh.lastShod).not.toBeNull();
    });
  });

  describe('Vet POST /vet/book-appointment', () => {
    it.each([
      ['number list', () => [horseA.id]],
      ['string list', () => [String(horseA.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('refuses %s with 400 and leaves coins and horse unchanged', async (_label, makeId) => {
      const beforeMoney = await moneyOf();
      const res = await post('/vet/book-appointment', {
        horseId: makeId(),
        serviceId: 'genetic-testing',
        price: 500,
      });
      expectPlain400(res);
      expect(await moneyOf()).toBe(beforeMoney);
      const fresh = await prisma.horse.findUnique({
        where: { id: horseA.id },
        select: { colorGeneticsTested: true },
      });
      expect(fresh.colorGeneticsTested).toBe(false);
    });

    it('accepts numeric string horseId identically to number', async () => {
      const beforeMoney = await moneyOf();
      const res = await post('/vet/book-appointment', {
        horseId: String(horseA.id),
        serviceId: 'genetic-testing',
        price: 500,
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(await moneyOf()).toBe(beforeMoney - 500);
      const fresh = await prisma.horse.findUnique({
        where: { id: horseA.id },
        select: { colorGeneticsTested: true },
      });
      expect(fresh.colorGeneticsTested).toBe(true);
    });
  });

  describe('Tack shop POST /tack-shop/unequip-decoration', () => {
    it.each([
      ['number list', () => [horseA.id]],
      ['string list', () => [String(horseA.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('refuses %s with 400 and leaves tack unchanged', async (_label, makeId) => {
      const res = await post('/tack-shop/unequip-decoration', {
        horseId: makeId(),
        itemId: 'show-ribbon',
      });
      expectPlain400(res);
      const fresh = await prisma.horse.findUnique({ where: { id: horseA.id }, select: { tack: true } });
      expect(fresh.tack.decorations).toContain('show-ribbon');
    });

    it('accepts numeric string horseId identically to number', async () => {
      const res = await post('/tack-shop/unequip-decoration', {
        horseId: String(horseA.id),
        itemId: 'show-ribbon',
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const fresh = await prisma.horse.findUnique({ where: { id: horseA.id }, select: { tack: true } });
      expect(fresh.tack.decorations).not.toContain('show-ribbon');
    });
  });

  describe('Inventory POST /inventory/equip and /inventory/apply-glitter-spray', () => {
    const saddleItemId = async () => {
      const u = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
      return u.settings.inventory.find(i => i.itemId === 'all-purpose-saddle').id;
    };
    const glitterItemId = async () => {
      const u = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
      return u.settings.inventory.find(i => i.itemId === 'glitter-spray').id;
    };

    it.each([
      ['number list', () => [horseA.id]],
      ['string list', () => [String(horseA.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('equip refuses %s with 400 and leaves inventory and tack unchanged', async (_label, makeId) => {
      const invId = await saddleItemId();
      const res = await post('/inventory/equip', { inventoryItemId: invId, horseId: makeId() });
      expectPlain400(res);
      const fresh = await prisma.horse.findUnique({ where: { id: horseA.id }, select: { tack: true } });
      expect(fresh.tack.saddle).toBeUndefined();
    });

    it('equip accepts numeric string horseId identically to number', async () => {
      const invId = await saddleItemId();
      const res = await post('/inventory/equip', {
        inventoryItemId: invId,
        horseId: String(horseA.id),
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const fresh = await prisma.horse.findUnique({ where: { id: horseA.id }, select: { tack: true } });
      expect(fresh.tack.saddle).toBe('all-purpose-saddle');
    });

    it.each([
      ['number list', () => [horseA.id]],
      ['string list', () => [String(horseA.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('apply-glitter-spray refuses %s with 400 and keeps spray in inventory', async (_label, makeId) => {
      const invId = await glitterItemId();
      const res = await post('/inventory/apply-glitter-spray', {
        inventoryItemId: invId,
        horseId: makeId(),
      });
      expectPlain400(res);
      expect(await glitterItemId()).toBe(invId);
    });

    it('apply-glitter-spray accepts numeric string horseId identically to number', async () => {
      const invId = await glitterItemId();
      const res = await post('/inventory/apply-glitter-spray', {
        inventoryItemId: invId,
        horseId: String(horseA.id),
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const u = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
      expect(u.settings.inventory.find(i => i.itemId === 'glitter-spray')).toBeUndefined();
    });
  });

  describe('Groom assignment POST /groom-assignments and controller error handling', () => {
    it.each([
      ['groomId number list', () => ({ groomId: [groom.id], horseId: horseA.id })],
      ['groomId string list', () => ({ groomId: [String(groom.id)], horseId: horseA.id })],
      ['groomId above Postgres Int', () => ({ groomId: abovePostgresInt, horseId: horseA.id })],
      ['horseId number list', () => ({ groomId: groom.id, horseId: [horseA.id] })],
      ['horseId string list', () => ({ groomId: groom.id, horseId: [String(horseA.id)] })],
      ['horseId above Postgres Int', () => ({ groomId: groom.id, horseId: abovePostgresInt })],
    ])('refuses %s with 400 and writes no assignment', async (_label, makeBody) => {
      const res = await post('/groom-assignments', makeBody());
      expectPlain400(res);
      const count = await prisma.groomAssignment.count({
        where: { userId: user.id, foalId: horseA.id, isActive: true },
      });
      expect(count).toBe(0);
    });

    it('accepts numeric strings for groomId and horseId identically to numbers', async () => {
      const res = await post('/groom-assignments', {
        groomId: String(groom.id),
        horseId: String(horseA.id),
      });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const count = await prisma.groomAssignment.count({
        where: { userId: user.id, groomId: groom.id, foalId: horseA.id, isActive: true },
      });
      expect(count).toBe(1);
    });

    it('keeps 400 and authored words for plain refusals and horseRetired', async () => {
      const dup = await post('/groom-assignments', { groomId: groom.id, horseId: horseA.id });
      expect(dup.status).toBe(400);
      expect(dup.body.message).toMatch(/already assigned/i);

      const retired = await post('/groom-assignments', {
        groomId: groom.id,
        horseId: retiredHorse.id,
      });
      expect(retired.status).toBe(400);
      expect(retired.body.code).toBe('horseRetired');
      expect(retired.body.message).toMatch(/retired/i);
    });

    it('maps Prisma database errors in createGroomAssignment to generic 500 without DB text', async () => {
      const response = {
        statusCode: null,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
      };
      // Real PrismaClientValidationError triggered by non-int value reaching Prisma directly.
      await createGroomAssignment(
        { user: { id: user.id }, body: { groomId: 'not-an-int', horseId: horseA.id } },
        response,
      );
      expect(response.statusCode).toBe(500);
      expect(response.body.success).toBe(false);
      expect(JSON.stringify(response.body)).not.toMatch(dbLeakPattern);
    });
  });

  describe('Conformation show POST /competition/conformation/enter', () => {
    it.each([
      ['horseId list', () => ({ horseId: [horseA.id], groomId: groom.id, showId: conformationShow.id })],
      ['horseId string list', () => ({ horseId: [String(horseA.id)], groomId: groom.id, showId: conformationShow.id })],
      [
        'horseId above Postgres Int',
        () => ({ horseId: abovePostgresInt, groomId: groom.id, showId: conformationShow.id }),
      ],
      ['groomId list', () => ({ horseId: horseA.id, groomId: [groom.id], showId: conformationShow.id })],
      ['groomId string list', () => ({ horseId: horseA.id, groomId: [String(groom.id)], showId: conformationShow.id })],
      [
        'groomId above Postgres Int',
        () => ({ horseId: horseA.id, groomId: abovePostgresInt, showId: conformationShow.id }),
      ],
      ['showId list', () => ({ horseId: horseA.id, groomId: groom.id, showId: [conformationShow.id] })],
      ['showId string list', () => ({ horseId: horseA.id, groomId: groom.id, showId: [String(conformationShow.id)] })],
      ['showId above Postgres Int', () => ({ horseId: horseA.id, groomId: groom.id, showId: abovePostgresInt })],
    ])('refuses %s with 400 and leaves coins and entries unchanged', async (_label, makeBody) => {
      const beforeMoney = await moneyOf();
      const res = await post('/competition/conformation/enter', makeBody());
      expectPlain400(res);
      expect(await moneyOf()).toBe(beforeMoney);
      const count = await prisma.showEntry.count({ where: { showId: conformationShow.id } });
      expect(count).toBe(0);
    });

    it('accepts numeric strings for horseId, groomId, and showId', async () => {
      const beforeMoney = await moneyOf();
      const res = await post('/competition/conformation/enter', {
        horseId: String(horseA.id),
        groomId: String(groom.id),
        showId: String(conformationShow.id),
      });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(await moneyOf()).toBe(beforeMoney - 100);
      const count = await prisma.showEntry.count({
        where: { showId: conformationShow.id, horseId: horseA.id },
      });
      expect(count).toBe(1);
    });
  });

  describe('Rider routes: POST /riders/assignments and POST /riders/free-agents/hire', () => {
    it.each([
      ['riderId number list', () => ({ riderId: [ownedRider.id], horseId: horseA.id })],
      ['riderId string list', () => ({ riderId: [String(ownedRider.id)], horseId: horseA.id })],
      ['riderId above Postgres Int', () => ({ riderId: abovePostgresInt, horseId: horseA.id })],
      ['horseId number list', () => ({ riderId: ownedRider.id, horseId: [horseA.id] })],
      ['horseId string list', () => ({ riderId: ownedRider.id, horseId: [String(horseA.id)] })],
      ['horseId above Postgres Int', () => ({ riderId: ownedRider.id, horseId: abovePostgresInt })],
      ['notes list of strings', () => ({ riderId: ownedRider.id, horseId: horseA.id, notes: ['note'] })],
      ['notes list of numbers', () => ({ riderId: ownedRider.id, horseId: horseA.id, notes: [5] })],
    ])('assignment refuses %s with 400 and writes nothing', async (_label, makeBody) => {
      const res = await post('/riders/assignments', makeBody());
      expectPlain400(res);
      const count = await prisma.riderAssignment.count({ where: { userId: user.id } });
      expect(count).toBe(0);
    });

    it('assignment accepts numeric strings for riderId and horseId', async () => {
      const res = await post('/riders/assignments', {
        riderId: String(ownedRider.id),
        horseId: String(horseA.id),
        notes: 'Steady ride',
      });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const count = await prisma.riderAssignment.count({
        where: { userId: user.id, riderId: ownedRider.id, horseId: horseA.id, isActive: true },
      });
      expect(count).toBe(1);
    });

    it.each([
      ['number list', () => [freeAgentRider.id]],
      ['string list', () => [String(freeAgentRider.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('free-agent hire refuses %s with 400 and leaves coins and pool unchanged', async (_label, makeId) => {
      const beforeMoney = await moneyOf();
      const res = await post('/riders/free-agents/hire', { riderId: makeId() });
      expectPlain400(res);
      expect(await moneyOf()).toBe(beforeMoney);
      const fresh = await prisma.rider.findUnique({
        where: { id: freeAgentRider.id },
        select: { userId: true },
      });
      expect(fresh.userId).toBeNull();
    });

    it('free-agent hire accepts numeric string riderId', async () => {
      const beforeMoney = await moneyOf();
      const res = await post('/riders/free-agents/hire', { riderId: String(freeAgentRider.id) });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(await moneyOf()).toBe(beforeMoney - 100);
      const fresh = await prisma.rider.findUnique({
        where: { id: freeAgentRider.id },
        select: { userId: true },
      });
      expect(fresh.userId).toBe(user.id);
    });
  });

  describe('Trainer routes: POST /trainers/assignments and POST /trainers/marketplace/hire', () => {
    it.each([
      ['trainerId number list', () => ({ trainerId: [ownedTrainer.id], horseId: horseA.id })],
      ['trainerId string list', () => ({ trainerId: [String(ownedTrainer.id)], horseId: horseA.id })],
      ['trainerId above Postgres Int', () => ({ trainerId: abovePostgresInt, horseId: horseA.id })],
      ['horseId number list', () => ({ trainerId: ownedTrainer.id, horseId: [horseA.id] })],
      ['horseId string list', () => ({ trainerId: ownedTrainer.id, horseId: [String(horseA.id)] })],
      ['horseId above Postgres Int', () => ({ trainerId: ownedTrainer.id, horseId: abovePostgresInt })],
      ['notes list of strings', () => ({ trainerId: ownedTrainer.id, horseId: horseA.id, notes: ['note'] })],
      ['notes list of numbers', () => ({ trainerId: ownedTrainer.id, horseId: horseA.id, notes: [5] })],
    ])('assignment refuses %s with 400 and writes nothing', async (_label, makeBody) => {
      const res = await post('/trainers/assignments', makeBody());
      expectPlain400(res);
      const count = await prisma.trainerAssignment.count({ where: { userId: user.id } });
      expect(count).toBe(0);
    });

    it('assignment accepts numeric strings for trainerId and horseId', async () => {
      const res = await post('/trainers/assignments', {
        trainerId: String(ownedTrainer.id),
        horseId: String(horseA.id),
        notes: 'Dressage focus',
      });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const count = await prisma.trainerAssignment.count({
        where: { userId: user.id, trainerId: ownedTrainer.id, horseId: horseA.id, isActive: true },
      });
      expect(count).toBe(1);
    });

    it.each([
      ['number list', () => [horseB.id]],
      ['string list', () => [String(horseB.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('marketplace hire refuses horseId %s with 400 and hires nobody', async (_label, makeId) => {
      const beforeCount = await prisma.trainer.count({ where: { userId: user.id } });
      const res = await post('/trainers/marketplace/hire', {
        marketplaceId: trainerOfferId,
        horseId: makeId(),
      });
      expectPlain400(res);
      expect(await prisma.trainer.count({ where: { userId: user.id } })).toBe(beforeCount);
    });

    it('marketplace hire accepts numeric string horseId', async () => {
      const res = await post('/trainers/marketplace/hire', {
        marketplaceId: trainerOfferId,
        horseId: String(horseB.id),
      });
      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      const assigned = await prisma.trainerAssignment.count({
        where: { userId: user.id, horseId: horseB.id, isActive: true },
      });
      expect(assigned).toBe(1);
    });
  });

  describe('Training routes: POST /training/check-eligibility and POST /training/train', () => {
    it.each([
      ['number list', () => [horseA.id]],
      ['string list', () => [String(horseA.id)]],
      ['above Postgres Int', () => abovePostgresInt],
    ])('train refuses %s with 400 and leaves coins and logs unchanged', async (_label, makeId) => {
      const beforeMoney = await moneyOf();
      const res = await post('/training/train', {
        horseId: makeId(),
        discipline: 'Dressage',
        price: 100,
      });
      expectPlain400(res);
      expect(await moneyOf()).toBe(beforeMoney);
      const logs = await prisma.trainingLog.count({ where: { horseId: horseA.id } });
      expect(logs).toBe(0);
    });

    it('check-eligibility accepts numeric string horseId', async () => {
      const res = await post('/training/check-eligibility', {
        horseId: String(horseA.id),
        discipline: 'Dressage',
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.eligible).toBe(true);
    });

    it('train accepts numeric string horseId identically to number', async () => {
      const beforeMoney = await moneyOf();
      const res = await post('/training/train', {
        horseId: String(horseA.id),
        discipline: 'Dressage',
        price: 100,
      });
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(await moneyOf()).toBe(beforeMoney - 100);
      const logs = await prisma.trainingLog.count({ where: { horseId: horseA.id } });
      expect(logs).toBe(1);
    });
  });
});
