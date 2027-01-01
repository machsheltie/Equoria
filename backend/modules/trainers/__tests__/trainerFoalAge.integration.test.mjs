/**
 * No trainer for a horse under 3 (Equoria-ole5g; owner ruling Q-DESK-864 A).
 * Assign and hire-with-a-horse both refuse at 2 and take at 3; a refused hire makes
 * no trainer and keeps the offer; a foal that already has a trainer can have it removed.
 * Real app, real DB, id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import config from '../../../config/config.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const fixturePrefix = 'TestFixture-ole5g-foal';

const createdUserIds = [];
const createdHorseIds = [];
const cleanup = createCleanupTracker();

async function makeUser({ level = 5 } = {}) {
  const tag = randomBytes(4).toString('hex');
  const pw = await bcrypt.hash('TestPassword123!', 1);
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${tag}`,
      email: `${fixturePrefix}-${tag}@example.com`,
      password: pw,
      firstName: 'Hire',
      lastName: 'Assign',
      level,
      money: 0,
    },
  });
  createdUserIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

// Default: an adult, well under the retirement age of 21 (game years, Eastern).
async function seedHorse(userId, dateOfBirth = birthDateForAge(6)) {
  return createTestHorse(
    prisma,
    {
      name: `${fixturePrefix}-horse-${randomBytes(3).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth,
      userId,
    },
    createdHorseIds,
  );
}

async function seedMarketplace(userId, count) {
  const ids = Array.from({ length: count }, () => `mid-${randomBytes(4).toString('hex')}`);
  const offers = ids.map((marketplaceId, i) => ({
    marketplaceId,
    firstName: 'Offer',
    lastName: `Trainer${i}`,
    personality: 'patient',
    skillLevel: 'expert',
    speciality: 'Dressage',
    sessionRate: 50,
    experience: 5,
    bio: 'hire-and-assign fixture',
  }));
  await prisma.staffMarketplaceState.create({
    data: { userId, staffType: 'trainer', offers, refreshCount: 0 },
  });
  return ids;
}

async function send(token, method, path, body) {
  const csrf = await fetchCsrf(app);
  const agent = request(app);
  return agent[method](path)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const hire = (token, body) => send(token, 'post', '/api/v1/trainers/marketplace/hire', body);
const assign = (token, trainerId, horseId) =>
  send(token, 'post', '/api/v1/trainers/assignments', { trainerId, horseId });

async function seedTrainer(userId) {
  return prisma.trainer.create({
    data: {
      userId,
      firstName: 'Seed',
      lastName: 'Trainer',
      personality: 'patient',
      speciality: 'Dressage',
    },
  });
}

const refusal = 'This horse is too young for a trainer. Horses train from age 3.';

const activeFor = horseId => prisma.trainerAssignment.findMany({ where: { horseId, isActive: true } });

beforeAll(() => {
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.trainerAssignment.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    return undefined;
  }, 'trainerAssignment');
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.trainer.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    return undefined;
  }, 'trainer');
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: createdUserIds } } });
    }
    return undefined;
  }, 'staffMarketplaceState');
  cleanup.add(() => cleanupTestHorses(prisma, createdHorseIds), 'horse');
  cleanup.add(() => {
    if (createdUserIds.length) {
      return prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    return undefined;
  }, 'user');
});

afterAll(() => cleanup.run(), 60000);

describe('no trainer for a horse under 3 (Equoria-ole5g)', () => {
  it('refuses to assign a trainer to a two-year-old and writes nothing', async () => {
    const { user, token } = await makeUser();
    const foal = await seedHorse(user.id, birthDateForAge(2));
    const trainer = await seedTrainer(user.id);

    const res = await assign(token, trainer.id, foal.id);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'horseTooYoungForTrainer', message: refusal });
    expect(await activeFor(foal.id)).toHaveLength(0);
  });

  it('assigns a trainer to a three-year-old', async () => {
    const { user, token } = await makeUser();
    const horse = await seedHorse(user.id, birthDateForAge(3));
    const trainer = await seedTrainer(user.id);

    const res = await assign(token, trainer.id, horse.id);

    expect(res.status).toBe(201);
    expect(await activeFor(horse.id)).toHaveLength(1);
  });

  it('refuses a hire for a two-year-old, makes no trainer and keeps the offer', async () => {
    const { user, token } = await makeUser();
    const foal = await seedHorse(user.id, birthDateForAge(2));
    const [mid] = await seedMarketplace(user.id, 1);

    const res = await hire(token, { marketplaceId: mid, horseId: foal.id });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'horseTooYoungForTrainer', message: refusal });
    expect(await prisma.trainer.count({ where: { userId: user.id } })).toBe(0);
    expect(await activeFor(foal.id)).toHaveLength(0);
    const state = await prisma.staffMarketplaceState.findUnique({
      where: { userIdStaffType: { userId: user.id, staffType: 'trainer' } },
    });
    expect(state.offers.map(o => o.marketplaceId)).toEqual([mid]);
  });

  it('hires a trainer for a three-year-old', async () => {
    const { user, token } = await makeUser();
    const horse = await seedHorse(user.id, birthDateForAge(3));
    const [mid] = await seedMarketplace(user.id, 1);

    const res = await hire(token, { marketplaceId: mid, horseId: horse.id });

    expect(res.status).toBe(201);
    expect(await activeFor(horse.id)).toHaveLength(1);
  });

  // From 00:00 Eastern on a birthday until the nightly job, the stored age is a year behind.
  it('assigns and hires for a horse that is 3 today, though its stored age still says 2', async () => {
    const { user, token } = await makeUser();
    const assigned = await seedHorse(user.id, birthDateForAge(3));
    const hiredFor = await seedHorse(user.id, birthDateForAge(3));
    await prisma.horse.updateMany({
      where: { id: { in: [assigned.id, hiredFor.id] } },
      data: { age: 2 },
    });
    const trainer = await seedTrainer(user.id);
    const [mid] = await seedMarketplace(user.id, 1);

    const assignRes = await assign(token, trainer.id, assigned.id);
    const hireRes = await hire(token, { marketplaceId: mid, horseId: hiredFor.id });

    expect(assignRes.status).toBe(201);
    expect(hireRes.status).toBe(201);
    expect(await activeFor(assigned.id)).toHaveLength(1);
    expect(await activeFor(hiredFor.id)).toHaveLength(1);
  });

  it('still lists and removes a trainer a two-year-old already has', async () => {
    const { user, token } = await makeUser();
    const foal = await seedHorse(user.id, birthDateForAge(2));
    const trainer = await seedTrainer(user.id);
    // A pairing made before the rule: the endpoints no longer make one.
    const row = await prisma.trainerAssignment.create({
      data: { trainerId: trainer.id, horseId: foal.id, userId: user.id, isActive: true },
    });

    const listed = await send(token, 'get', '/api/v1/trainers/assignments');
    expect(listed.status).toBe(200);
    expect(listed.body.data.map(a => a.id)).toContain(row.id);

    const res = await send(token, 'delete', `/api/v1/trainers/assignments/${row.id}`);
    expect(res.status).toBe(200);
    expect(await activeFor(foal.id)).toHaveLength(0);
  });
});
