/**
 * POST /api/trainers/assignments: one trainer sent to many horses at once
 * (Equoria-bvddn.8, changed by Equoria-sriba).
 *
 * Old contract: one trainer never ends up active on two horses, so of six requests
 * at once one succeeded and five were refused. Owner ruling 2026-12-25
 * (chat-1225-trainers): "Trainers shouldnt only be able to train one horse." Every
 * request now succeeds, and each horse ends with exactly one active row.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures. No mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const ORIGIN = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-bvddn8-trainer';
const nAttempts = 6;

function tag() {
  return randomBytes(6).toString('hex');
}

async function makeUser() {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-owner-${suffix}`,
      email: `${fixturePrefix}-owner-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Bvddn8',
      lastName: 'TrainerOwner',
      money: 0,
    },
  });
  return {
    id: user.id,
    token: generateTestToken({ id: user.id, email: user.email, role: 'user' }),
  };
}

async function makeHorse(ownerId, label) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-horse-${label}-${tag()}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      userId: ownerId,
      healthStatus: 'Excellent',
    }),
  });
}

async function makeTrainer(ownerId) {
  return prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `Bvddn8-${tag()}`,
      personality: 'focused',
      speciality: 'Dressage',
      userId: ownerId,
    },
  });
}

function assignTrainerRequest(token, trainerId, horseId) {
  return fetchCsrf(app).then(csrf =>
    request(app)
      .post('/api/v1/trainers/assignments')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ trainerId, horseId }),
  );
}

describe('trainer assign concurrency (Equoria-bvddn.8)', () => {
  const cleanup = createCleanupTracker();
  let owner;
  let trainer;
  let horses;

  beforeEach(async () => {
    cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { trainerId: trainer.id } }), 'trainerAssignment');
    cleanup.add(() => prisma.trainer.deleteMany({ where: { id: trainer.id } }), 'trainer');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');

    owner = await makeUser();
    trainer = await makeTrainer(owner.id);
    horses = await Promise.all(Array.from({ length: nAttempts }, (_, i) => makeHorse(owner.id, String(i))));
  }, 30000);

  afterEach(() => cleanup.run(), 30000);

  it('puts the trainer on every horse, once each, when all are assigned at the same moment', async () => {
    const responses = await Promise.all(horses.map(horse => assignTrainerRequest(owner.token, trainer.id, horse.id)));

    expect(responses.map(r => r.status)).toEqual(Array(nAttempts).fill(201));

    const activeRows = await prisma.trainerAssignment.findMany({
      where: { trainerId: trainer.id, isActive: true },
      orderBy: { horseId: 'asc' },
    });
    expect(activeRows.map(row => row.horseId)).toEqual(horses.map(horse => horse.id).sort((a, b) => a - b));
  }, 60000);
});
