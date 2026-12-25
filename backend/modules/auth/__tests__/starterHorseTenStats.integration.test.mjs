/**
 * Every horse a new player gets is rolled by the one ten-stat generator
 * (Equoria-10u77.1; owner rulings Q-DESK-639 and Q-DESK-640 2026-12-14, Q-DESK-948 2026-12-18).
 *
 * Old contract: the registration starter had a flat 17 in every stat, and the
 * onboarding wizard rolled its own twelve stats with a limit of 1 to 100 and a
 * total of at most 200. New: ALL rules that apply to Horse Trader horses apply to
 * signup horses too: ten stats, each a whole number 1 to 20, a natural total of
 * 140 to 180 (around 160), rolled from the breed, no flat all-equal starter.
 *
 * Paths covered: the registration starter, the wizard's brand-new horse, and the
 * wizard filling the registration horse with the chosen breed. The Horse Trader path
 * is covered in modules/marketplace/__tests__/marketplaceController.test.mjs.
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
import { starterStatKeys as statKeys, generateStoreStats, preloadBreedProfiles } from '../../horses/index.mjs';

const ORIGIN = 'http://localhost:3000';

const userIds = [];
const breedIds = [];
const cleanup = createCleanupTracker();
let wizardBreed;

async function makeUser(label, settings = {}) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `10u771-${label}-${suffix}@test.invalid`,
      username: `tenst${label}${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Ten',
      lastName: 'Stats',
      emailVerified: true,
      settings,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

async function advanceWizard(token, breedId = wizardBreed.id) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/auth/advance-onboarding')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseName: 'Ten Stat Foundation', breedId, gender: 'Mare' });
}

async function expectRolledByTheTenStatRule(userId) {
  const horse = await prisma.horse.findFirst({ where: { userId } });
  expect(horse).not.toBeNull();
  const values = statKeys.map(key => horse[key]);
  for (const [index, value] of values.entries()) {
    expect([statKeys[index], Number.isInteger(value), value >= 1, value <= 20]).toEqual([
      statKeys[index],
      true,
      true,
      true,
    ]);
  }
  const total = values.reduce((sum, value) => sum + value, 0);
  expect(total).toBeGreaterThanOrEqual(140);
  expect(total).toBeLessThanOrEqual(180);
  // The old free starter was a flat 17 in every stat; a rolled horse is not all-equal.
  expect(new Set(values).size).toBeGreaterThan(1);
}

beforeAll(async () => {
  wizardBreed = await prisma.breed.findUnique({ where: { name: 'Morgan' }, select: { id: true } });
  if (!wizardBreed) {
    throw new Error('Seeded breed "Morgan" is missing; run npm run seed:breeds.');
  }
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  await cleanup.run();
}, 60000);

describe('signup horses follow the Horse Trader ten-stat rule (Equoria-10u77.1)', () => {
  it('the free registration starter is rolled from its breed, not a flat 17', async () => {
    const { user } = await makeUser('reg');
    await createStarterHorseForNewUser(user);
    await expectRolledByTheTenStatRule(user.id);
  });

  it('the wizard’s brand-new horse is rolled by the same rule', async () => {
    const { user, token } = await makeUser('new', { completedOnboarding: false, onboardingStep: 0 });
    const res = await advanceWizard(token);
    expect(res.status).toBe(200);
    await expectRolledByTheTenStatRule(user.id);
  });

  it('the wizard filling the registration horse with the chosen breed re-rolls it by the same rule', async () => {
    const { user, token } = await makeUser('fill', { completedOnboarding: false, onboardingStep: 0 });
    await createStarterHorseForNewUser(user);
    const res = await advanceWizard(token);
    expect(res.status).toBe(200);
    const horses = await prisma.horse.findMany({ where: { userId: user.id } });
    expect(horses).toHaveLength(1);
    await expectRolledByTheTenStatRule(user.id);
  });

  it('a breed with no approved profile fails loudly and creates no horse', async () => {
    const suffix = randomBytes(6).toString('hex');
    const breedName = `TestFixture-No Profile 10u77 ${suffix}`;
    // The breed has conformation and gait ranges (a copy of the wizard breed's), so the wizard
    // gets past the physique roll (which refuses a breed without ranges with a 422) and reaches
    // the stat roll, the refusal this test is about (Equoria-10u77.1 review-2 minor, fixed in
    // Equoria-10u77.2).
    const rangesFrom = await prisma.breed.findUnique({
      where: { id: wizardBreed.id },
      select: { breedGeneticProfile: true },
    });
    expect(rangesFrom?.breedGeneticProfile?.ratingProfiles?.conformation).toBeTruthy();
    const profileless = await prisma.breed.create({
      data: { name: breedName, breedGeneticProfile: rangesFrom.breedGeneticProfile },
    });
    breedIds.push(profileless.id);
    await preloadBreedProfiles(prisma);

    // The generator itself refuses with a 500 that names the breed.
    let refusal;
    try {
      generateStoreStats(breedName);
    } catch (error) {
      refusal = error;
    }
    expect(refusal?.statusCode).toBe(500);
    expect(refusal?.message).toContain(breedName);

    // The wizard refuses the same breed at the stat roll (the generator's 500, not the
    // physique 422) and no horse is created.
    const { user, token } = await makeUser('none', { completedOnboarding: false, onboardingStep: 0 });
    const res = await advanceWizard(token, profileless.id);
    expect(res.status).toBe(500);
    expect(await prisma.horse.count({ where: { userId: user.id } })).toBe(0);
  }, 60000);
});
