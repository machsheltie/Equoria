/**
 * Starter horses are foundation horses: each gets its breed's hidden
 * appearance tendencies in the same write as its colour genotype (genetics
 * slice 4; owner rulings q417, q439).
 *
 * The three onboarding writes: the registration starter (createStarterHorseForNewUser,
 * a raw UPDATE, starter breed), the wizard's brand-new horse and the wizard's
 * re-roll of the registration placeholder (both POST /api/v1/auth/advance-onboarding,
 * chosen breed). Each must leave a current breed-seeded record whose black
 * distribution sits in the band of the horse's legacy Agouti allele (or, for a bay founder with dominant A,
 * the rare Wild Bay band, Q-DESK-624); the
 * wizard's response never carries it.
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
import { appearanceTendencyTraits, canDrawWildBay, readAppearanceTendencyRecord } from '../../horses/index.mjs';

const ORIGIN = 'http://localhost:3000';
const bands = { 'A+': [0, 349], A: [350, 650], At: [651, 1000] };

const userIds = [];
const cleanup = createCleanupTracker();
let wizardBreed;

async function makeUser(label, settings = {}) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `s4tend-${label}-${suffix}@test.invalid`,
      username: `s4tend${label}${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Starter',
      lastName: 'Tendency',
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
    select: { id: true, breedId: true, colorGenotype: true, appearanceTendencies: true },
  });
  expect(horses).toHaveLength(1);
  return horses[0];
}

/** A current breed-seeded record; an A+/A/At horse's black distribution is in its band. */
function expectBreedSeeded(horse) {
  const read = readAppearanceTendencyRecord(horse.appearanceTendencies);
  expect(read.state).toBe('current');
  expect(read.record.provenance).toEqual({ kind: 'breedSeed' });
  for (const trait of appearanceTendencyTraits) {
    expect(read.record.values[trait]).toBeGreaterThanOrEqual(0);
    expect(read.record.values[trait]).toBeLessThanOrEqual(1000);
  }
  const alleles = String(horse.colorGenotype.A_Agouti).split('/');
  const anchor = ['A+', 'A', 'At'].find(allele => alleles.includes(allele));
  if (anchor) {
    // Q-DESK-624 (Equoria-8xxnf.27): a bay founder with dominant A and an explicit
    // Extension rarely draws restricted points, which sit in the A+ band. Only that
    // coat may; every other horse stays in its own anchor band.
    const allowed = [anchor];
    if (canDrawWildBay(horse.colorGenotype, anchor)) {
      allowed.push('A+');
    }
    const value = read.record.values.bayBlackDistribution;
    expect(allowed.some(band => value >= bands[band][0] && value <= bands[band][1])).toBe(true);
  }
  return read.record;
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

describe('starter horses carry their hidden tendencies (genetics slice 4)', () => {
  it('the registration starter gets a breed-seeded record in its colour UPDATE', async () => {
    const { user } = await makeUser('reg');
    await createStarterHorseForNewUser(user);
    expectBreedSeeded(await onlyHorseOf(user.id));
  });

  it('the wizard’s brand-new horse gets one, and the response does not carry it', async () => {
    const { user, token } = await makeUser('new', { completedOnboarding: false, onboardingStep: 0 });
    const res = await advanceOnboarding(token, {
      horseName: 'Tendency Colt',
      breedId: wizardBreed.id,
      gender: 'Stallion',
    });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('appearanceTendencies');
    const horse = await onlyHorseOf(user.id);
    expect(horse.breedId).toBe(wizardBreed.id);
    expectBreedSeeded(horse);
  });

  it('re-rolling the registration placeholder seeds it again from the chosen breed', async () => {
    const { user, token } = await makeUser('reroll', { completedOnboarding: false, onboardingStep: 0 });
    await createStarterHorseForNewUser(user);
    const before = await onlyHorseOf(user.id);
    expectBreedSeeded(before);
    const res = await advanceOnboarding(token, {
      horseName: 'Tendency Reroll',
      breedId: wizardBreed.id,
      gender: 'Mare',
    });
    expect(res.status).toBe(200);
    const after = await onlyHorseOf(user.id);
    expect(after.id).toBe(before.id);
    expect(after.breedId).toBe(wizardBreed.id);
    expectBreedSeeded(after);
  });
});
