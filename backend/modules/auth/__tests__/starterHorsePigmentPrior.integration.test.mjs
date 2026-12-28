/**
 * Equoria-8xxnf.23 (review fix): a starter horse is a founder of its breed, so its
 * hidden pigment block starts at the breed's sourced prior (pigmentPriorScores)
 * exactly as a store or admin horse does; a breed without a prior stays neutral.
 * Covers the registration starter and both wizard paths. The prior never
 * appears in a response. Real app, real database; the one breed row this test
 * edits is restored in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { createStarterHorseForNewUser } from '../services/onboardingService.mjs';

const ORIGIN = 'http://localhost:3000';
const userIds = [];
const cleanup = createCleanupTracker();
let priorBreed;
let priorBreedOriginalProfile;
let neutralBreed;

// Equoria-8xxnf.36. Old contract: every axis of a starter followed its breed's prior, whatever it showed. New: an
// axis the horse's own color states is fitted to that color. No color states the hue, so the prior is set there.
const priorScores = {
  pheomelaninHue: { value: 700, status: 'gameplayEstimate', source: 'TestFixture prior' },
};

async function makeUser(label, settings = {}, role = 'user') {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `pigprior-${label}-${suffix}@test.invalid`,
      username: `pigprior${label}${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Starter',
      lastName: 'Prior',
      emailVerified: true,
      settings,
      role,
    },
  });
  userIds.push(user.id);
  return { user, token: generateTestToken({ id: user.id, email: user.email, role }) };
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

async function pigmentAxes(userId) {
  const horses = await prisma.horse.findMany({ where: { userId }, select: { appearanceTendencies: true } });
  expect(horses).toHaveLength(1);
  return horses[0].appearanceTendencies.pigment.provenance.axes;
}

beforeAll(async () => {
  priorBreed = await prisma.breed.findFirst({ where: { name: { startsWith: 'Noriker' } } });
  neutralBreed = await prisma.breed.findUnique({ where: { name: 'Morgan' } });
  if (!priorBreed || !neutralBreed) {
    throw new Error('Seeded breeds Noriker and Morgan are required; run npm run seed:breeds.');
  }
  priorBreedOriginalProfile = priorBreed.breedGeneticProfile;
  await prisma.breed.update({
    where: { id: priorBreed.id },
    data: { breedGeneticProfile: { ...priorBreedOriginalProfile, pigmentPriorScores: priorScores } },
  });
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'users');
  cleanup.add(
    () =>
      prisma.breed.update({
        where: { id: priorBreed.id },
        data: { breedGeneticProfile: priorBreedOriginalProfile },
      }),
    'breedProfile',
  );
  await cleanup.run();
}, 60000);

describe('starter horses start at the breed pigment prior (Equoria-8xxnf.23)', () => {
  it('the registration starter of a breed with a prior gets breedEvidence on that axis only', async () => {
    const { user } = await makeUser('reg');
    await createStarterHorseForNewUser(user, { breedName: priorBreed.name });
    const axes = await pigmentAxes(user.id);
    expect(axes.pheomelaninHue).toBe('breedEvidence');
    expect(axes.maneTailContrast).toBe('populationDefault');
  });

  it('the registration starter of a breed without a prior stays neutral', async () => {
    const { user } = await makeUser('regneutral');
    await createStarterHorseForNewUser(user, { breedName: neutralBreed.name });
    expect(Object.values(await pigmentAxes(user.id))).not.toContain('breedEvidence');
  });

  it('the wizard starter of a breed with a prior gets it, and no response carries it', async () => {
    const { user, token } = await makeUser('wiz', { completedOnboarding: false, onboardingStep: 0 });
    const res = await advanceOnboarding(token, {
      horseName: 'Prior Colt',
      breedId: priorBreed.id,
      gender: 'Stallion',
    });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/pigmentPrior|breedEvidence|pheomelaninDepth|pheomelaninHue/);
    expect((await pigmentAxes(user.id)).pheomelaninHue).toBe('breedEvidence');
  });

  it('the wizard starter of a breed without a prior stays neutral', async () => {
    const { user, token } = await makeUser('wizneutral', { completedOnboarding: false, onboardingStep: 0 });
    const res = await advanceOnboarding(token, {
      horseName: 'Neutral Colt',
      breedId: neutralBreed.id,
      gender: 'Stallion',
    });
    expect(res.status).toBe(200);
    expect(Object.values(await pigmentAxes(user.id))).not.toContain('breedEvidence');
  });

  it('the game admin sees the joined breed profile without pigmentPriorScores', async () => {
    const { user, token } = await makeUser('admin', {}, 'admin');
    await createStarterHorseForNewUser(user, { breedName: priorBreed.name });
    const horse = await prisma.horse.findFirst({ where: { userId: user.id }, select: { id: true } });
    const stored = await prisma.breed.findUnique({ where: { id: priorBreed.id } });
    expect(stored.breedGeneticProfile.pigmentPriorScores).toBeDefined();
    const res = await request(app)
      .get(`/api/v1/horses/${horse.id}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    expect(res.body.data.breed.breedGeneticProfile).toBeDefined();
    expect(JSON.stringify(res.body)).not.toContain('pigmentPriorScores');
  });
});
