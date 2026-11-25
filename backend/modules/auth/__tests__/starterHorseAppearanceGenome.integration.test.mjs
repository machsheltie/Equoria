/**
 * Starter horses get their phased appearance genome in the same write as their
 * colour genotype (genetics slice 2, Equoria-8xxnf, owner ruling q396).
 *
 * Three writes of colorGenotype live in onboarding: the registration starter
 * (createStarterHorseForNewUser, a raw UPDATE), the wizard's brand-new horse
 * (POST /api/v1/auth/advance-onboarding with no placeholder) and the wizard's
 * re-roll of the registration placeholder (same route, placeholder present).
 * Each must leave a record built from the genotype and sex the horse now has.
 *
 * Real database, real HTTP, real CSRF. No mocks. Fixtures removed by id.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createStarterHorseForNewUser } from '../services/onboardingService.mjs';
import { readAppearanceGenomeRecord } from '../../horses/index.mjs';

const ORIGIN = 'http://localhost:3000';

const userIds = [];
const cleanup = createCleanupTracker();
let wizardBreed;

async function makeUser(label, settings = {}) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `s2genome-${label}-${suffix}@test.invalid`,
      username: `s2genome${label}${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Starter',
      lastName: 'Genome',
      emailVerified: true,
      settings,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

async function advanceOnboarding(token, body) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/auth/advance-onboarding')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function onlyHorseOf(userId) {
  const horses = await prisma.horse.findMany({
    where: { userId },
    select: { id: true, sex: true, colorGenotype: true, appearanceGenome: true },
  });
  expect(horses).toHaveLength(1);
  return horses[0];
}

function expectCurrentRecord(horse, sexChromosomes) {
  const read = readAppearanceGenomeRecord(horse.appearanceGenome, horse);
  expect(read.state).toBe('current');
  expect(read.record.sexChromosomes).toBe(sexChromosomes);
}

beforeAll(async () => {
  wizardBreed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' }, select: { id: true } });
  if (!wizardBreed) {
    throw new Error('Seeded breed "Morgan USA" is missing; run npm run seed:breeds.');
  }
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
}, 60000);

describe('starter horses carry their appearance genome (genetics slice 2)', () => {
  it('the registration starter mare gets a record of her genotype', async () => {
    const { user } = await makeUser('reg');
    await createStarterHorseForNewUser(user);
    expectCurrentRecord(await onlyHorseOf(user.id), 'XX');
  });

  it('the wizard’s brand-new stallion gets a record of his genotype', async () => {
    const { user, token } = await makeUser('new', { completedOnboarding: false, onboardingStep: 0 });
    const res = await advanceOnboarding(token, {
      horseName: 'Genome Colt',
      breedId: wizardBreed.id,
      gender: 'Stallion',
    });
    expect(res.status).toBe(200);
    expectCurrentRecord(await onlyHorseOf(user.id), 'XY');
  });

  it('re-rolling the registration placeholder rewrites the record with the new genotype and sex', async () => {
    const { user, token } = await makeUser('reroll', { completedOnboarding: false, onboardingStep: 0 });
    await createStarterHorseForNewUser(user);
    const before = await onlyHorseOf(user.id);
    const res = await advanceOnboarding(token, {
      horseName: 'Genome Reroll',
      breedId: wizardBreed.id,
      gender: 'Stallion',
    });
    expect(res.status).toBe(200);
    const after = await onlyHorseOf(user.id);
    expect(after.id).toBe(before.id);
    expect(after.sex).toBe('Stallion');
    expectCurrentRecord(after, 'XY');
  });
});
