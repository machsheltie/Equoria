/**
 * Equoria-8xxnf.13, review round 1 M-3: the two onboarding writes make the
 * same live starter horse whatever the dark ordinary-white draws come out as.
 *
 * Both onboarding builders draw the hidden tendency record (tendencies,
 * pigment, ordinary white, developmental seed and masks) from the OS random
 * source, and every live roll from Math.random. Each case makes two starter
 * horses with Math.random replaced by the same seeded sequence: their dark
 * records differ (different developmental seeds), and every live column -
 * genotype, colour, markings, portrait, temperament, physique, traits - is the
 * same. So the dark draws take nothing from any live roll, and each starter's
 * saved masks read as exactly the markings it was given.
 *
 * The registration starter (createStarterHorseForNewUser, a raw UPDATE) and
 * the wizard's brand-new horse (POST /api/v1/auth/advance-onboarding).
 *
 * Real database, real HTTP, real CSRF. Math.random is replaced only so the
 * two horses can be compared roll for roll. Fixtures removed by id.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { createStarterHorseForNewUser } from '../../modules/auth/services/onboardingService.mjs';
import { readAppearanceTendencyRecord } from '../../modules/horses/index.mjs';
import { seededTendencyRandom } from '../../modules/horses/services/appearanceTendencyModel.mjs';
import { ordinaryWhiteLabelsOf } from '../../modules/horses/services/appearanceMarkingRecord.mjs';
import { legRegions } from '../../modules/horses/services/appearanceMarkingGeometry.mjs';

const ORIGIN = 'http://localhost:3000';
const userIds = [];
const cleanup = createCleanupTracker();
let wizardBreed;

async function makeUser(label, settings = {}) {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `owstart-${label}-${suffix}@test.invalid`,
      username: `owstart${label}${suffix}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Starter',
      lastName: 'White',
      emailVerified: true,
      settings,
    },
  });
  userIds.push(user.id);
  return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function withSeededMath(seed, action) {
  const mathRandom = jest.spyOn(Math, 'random').mockImplementation(seededTendencyRandom(seed, 'owStarterPaired'));
  try {
    return await action();
  } finally {
    mathRandom.mockRestore();
  }
}

async function onlyHorseOf(userId) {
  const horses = await prisma.horse.findMany({ where: { userId } });
  expect(horses).toHaveLength(1);
  return horses[0];
}

/**
 * Every column except identity, owner, name, the hidden tendency record and
 * the wall-clock times of the two creations (birth date and the arrival-care
 * feed and vet times, horseArrivalCare).
 */
function liveColumns(row) {
  const {
    id: _id,
    userId: _user,
    name: _name,
    createdAt: _created,
    updatedAt: _updated,
    dateOfBirth: _born,
    hungerSince: _hunger,
    lastFedDate: _fed,
    lastVettedDate: _vetted,
    appearanceTendencies: _tendencies,
    ...live
  } = row;
  return live;
}

/** The current dark record, whose saved masks read as the horse's live markings. */
function darkRecordShowingLiveWords(row) {
  const read = readAppearanceTendencyRecord(row.appearanceTendencies);
  expect(read.state).toBe('current');
  expect(read.record.ordinaryWhite.status).toBe('current');
  expect(read.record.ordinaryWhite.provenance.conditionedOn).toBe('liveMarkings');
  const labels = ordinaryWhiteLabelsOf(read.record.development);
  expect(labels.face.legacyTerm).toBe(row.phenotype.faceMarking);
  for (const leg of legRegions) {
    expect(labels.legs[leg].legacyTerm).toBe(row.phenotype.legMarkings[leg]);
  }
  return read.record;
}

function expectSameLiveHorseDifferentDarkDraws(first, second) {
  expect(liveColumns(first)).toEqual(liveColumns(second));
  expect(first.phenotype.faceMarking).toEqual(expect.any(String));
  const a = darkRecordShowingLiveWords(first);
  const b = darkRecordShowingLiveWords(second);
  expect(a.development.seed).not.toBe(b.development.seed);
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

describe('starter horses with different dark ordinary-white draws are the same live horse', () => {
  it('the registration starter', async () => {
    const horses = [];
    for (const label of ['regA', 'regB']) {
      const { user } = await makeUser(label);
      await withSeededMath('registration', () => createStarterHorseForNewUser(user));
      horses.push(await onlyHorseOf(user.id));
    }
    expectSameLiveHorseDifferentDarkDraws(...horses);
  });

  it('the wizard’s brand-new horse', async () => {
    const horses = [];
    for (const label of ['newA', 'newB']) {
      const { user, token } = await makeUser(label, { completedOnboarding: false, onboardingStep: 0 });
      const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
      const res = await withSeededMath('wizard', () =>
        request(app)
          .post('/api/v1/auth/advance-onboarding')
          .set('Origin', ORIGIN)
          .set('Authorization', `Bearer ${token}`)
          .set('Cookie', csrf.cookieHeader)
          .set('X-CSRF-Token', csrf.csrfToken)
          .send({ horseName: 'Paired Colt', breedId: wizardBreed.id, gender: 'Stallion' }),
      );
      expect(res.status).toBe(200);
      horses.push(await onlyHorseOf(user.id));
    }
    expectSameLiveHorseDifferentDarkDraws(...horses);
  });
});
