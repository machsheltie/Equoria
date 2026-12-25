/**
 * Old contract: hire by private offer ID. Q-DESK-873 B: hire by shared pool rider ID.
 *
 * POST /api/v1/riders/free-agents/hire — refusals carry a machine-readable code
 * (Equoria-dosig) and the charge is ONE week's pay (owner ruling 2026-10-22,
 * Equoria-yw6w1).
 *
 * A full roster and an unaffordable hire both answer 400, so the hire dialog
 * could not say which one stopped the player. Each now carries a `code`
 * (rosterCapReached / insufficientFunds) beside the existing message and
 * data. The pool response carries maxAllowed or required; the old offer
 * currentCount and available fields are retired.
 * Real app, real DB, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../../../../packages/database/prismaClient.mjs';
import config from '../../../config/config.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

import { hire, makeWaitingRider } from './helpers/riderPayFixtures.mjs';

const fixturePrefix = 'TestFixture-dosig-rider';
const offerRate = 100; // Rookie price for one week.

const createdUserIds = [];
const cleanup = createCleanupTracker();

async function makeUser({ level, money }) {
  const tag = randomBytes(4).toString('hex');
  const pw = await bcrypt.hash('TestPassword123!', 1);
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${tag}`,
      email: `${fixturePrefix}-${tag}@example.com`,
      password: pw,
      firstName: 'Code',
      lastName: 'Buyer',
      level,
      money,
    },
  });
  createdUserIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

async function seedRiders(userId, active) {
  for (let i = 0; i < active; i++) {
    await prisma.rider.create({
      data: {
        userId,
        firstName: 'Seed',
        lastName: `Rider${randomBytes(3).toString('hex')}`,
        personality: 'calm',
      },
    });
  }
}

async function moneyOf(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  return Number(row.money);
}

beforeAll(() => {
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.rider.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    return undefined;
  }, 'rider');
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.userTransaction.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    return undefined;
  }, 'userTransaction');
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    return undefined;
  }, 'user');
});

afterAll(() => cleanup.run(), 30000);

describe('POST /api/v1/riders/free-agents/hire — refusal codes (Equoria-dosig)', () => {
  it('a full roster answers 400 with code rosterCapReached and the cap', async () => {
    const { user, token } = await makeUser({ level: 1, money: 1000 });
    await seedRiders(user.id, 2); // level 1 -> cap 2
    const rider = await makeWaitingRider(cleanup);

    const res = await hire({ token }, rider);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('rosterCapReached');
    expect(res.body.data).toEqual({ maxAllowed: 2 });
    expect(await moneyOf(user.id)).toBe(1000);
  });

  it('an unaffordable hire answers 400 with code insufficientFunds and no debit', async () => {
    const { user, token } = await makeUser({ level: 1, money: offerRate - 1 });
    const rider = await makeWaitingRider(cleanup);

    const res = await hire({ token }, rider);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('insufficientFunds');
    expect(res.body.data).toEqual({ required: offerRate });
    expect(await moneyOf(user.id)).toBe(offerRate - 1);
    expect(await prisma.rider.count({ where: { userId: user.id } })).toBe(0);
  });

  it('a racing hire that loses the last slot still carries rosterCapReached', async () => {
    const { user, token } = await makeUser({ level: 1, money: 1000 });
    await seedRiders(user.id, 1); // one slot left, two competing hires
    const riders = await Promise.all([makeWaitingRider(cleanup), makeWaitingRider(cleanup)]);

    const results = await Promise.all(riders.map(rider => hire({ token }, rider)));
    const rejected = results.filter(r => r.status === 400);

    expect(results.filter(r => r.status === 201)).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].body.code).toBe('rosterCapReached');
  });

  it('one week of pay is enough: a player holding exactly the weekly rate can hire', async () => {
    const { user, token } = await makeUser({ level: 1, money: offerRate });
    const rider = await makeWaitingRider(cleanup);

    const res = await hire({ token }, rider);

    expect(res.status).toBe(201);
    expect(res.body.data.cost).toBe(offerRate);
    expect(await moneyOf(user.id)).toBe(0);
  });
});
