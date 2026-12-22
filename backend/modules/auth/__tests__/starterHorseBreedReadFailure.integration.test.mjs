/**
 * A failed read of the chosen breed stops the first horse from being saved with a
 * coat its breed cannot have (Equoria-it6qe).
 *
 * Defect: advanceOnboarding caught the failed read, rolled the coat with no breed
 * rules, and saved the horse as that breed. The step can be done once, so the player
 * could never redo it. Now the request fails before anything is written and the
 * player presses again. The read stays outside the transaction (Equoria-vbrc4).
 *
 * The failure is real: the read queues behind a table lock held on a second
 * connection and PostgreSQL cancels it (pg_cancel_backend). Real database, real
 * HTTP, real CSRF, no mocks.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): holds LOCK TABLE on breeds.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createStarterHorseForNewUser } from '../services/onboardingService.mjs';

const ORIGIN = 'http://localhost:3000';
const horseName = 'Quiet Harbor';
const cleanup = createCleanupTracker();
const userIds = [];
let barrierClient;
let friesian;

async function newPlayer() {
  const suffix = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `it6qe-${suffix}@test.invalid`,
      username: `it6qe${suffix}`,
      password: 'irrelevant-hash',
      firstName: 'First',
      lastName: 'Horse',
      emailVerified: true,
      settings: { completedOnboarding: false, onboardingStep: 0 },
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return {
    user,
    chooseFriesian: () =>
      request(app)
        .post('/api/v1/auth/advance-onboarding')
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ horseName, breedId: friesian.id, gender: 'Mare' }),
  };
}

const stateOf = async userId => ({
  settings: (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).settings,
  horses: await prisma.horse.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
});

/** Press the button and have PostgreSQL cancel the breed's coat-colour read. */
async function pressWithFailedBreedRead(player) {
  const barrier = await holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE "breeds" IN ACCESS EXCLUSIVE MODE`);
  const pressed = Promise.allSettled([player.chooseFriesian()]);
  try {
    await barrier.waitForQueued(1);
    const pids = await blockedSessionPids(barrierClient, barrier.pid);
    expect(pids).toHaveLength(1);
    const [{ query }] = await barrierClient.$queryRaw`
      SELECT "query" FROM pg_stat_activity WHERE pid = ${pids[0]}::int`;
    expect(query).toMatch(/SELECT name, "breedGeneticProfile"\s+FROM breeds/);
    await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pids[0]}::int) AS cancelled`;
  } finally {
    await barrier.release();
    await pressed;
  }
  const [outcome] = await pressed;
  if (outcome.status === 'rejected') {
    throw outcome.reason;
  }
  return outcome.value;
}

/** Every gene is one the breed allows. */
function expectFriesianCoat(horse) {
  const { allowedAlleles } = friesian.breedGeneticProfile;
  for (const [locus, allowed] of Object.entries(allowedAlleles)) {
    expect({ locus, allowed, pair: horse.colorGenotype[locus] }).toEqual({
      locus,
      allowed: expect.arrayContaining([horse.colorGenotype[locus]]),
      pair: expect.any(String),
    });
  }
}

beforeAll(async () => {
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  friesian = await prisma.breed.findUniqueOrThrow({ where: { name: 'Friesian' } });
  // Without coat rules the breed could not show the fault.
  expect(friesian.breedGeneticProfile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
}, 30000);

afterAll(() => cleanup.run(), 60000);

describe('first horse: the chosen breed cannot be read (Equoria-it6qe)', () => {
  it.each([
    ['the registration horse is left as it was', true],
    ['no horse is created for a player without one', false],
  ])(
    '%s, the step does not move, and pressing again works',
    async (_label, hasRegistrationHorse) => {
      const player = await newPlayer();
      if (hasRegistrationHorse) {
        await createStarterHorseForNewUser(player.user);
      }
      const before = await stateOf(player.user.id);
      expect(before.horses).toHaveLength(hasRegistrationHorse ? 1 : 0);

      const refused = await pressWithFailedBreedRead(player);

      expect({ status: refused.status, message: refused.body.message }).toEqual({
        status: 500,
        message: 'Failed to advance onboarding.',
      });
      expect(await stateOf(player.user.id)).toEqual(before);

      const accepted = await player.chooseFriesian();
      expect(accepted.status).toBe(200);
      const after = await stateOf(player.user.id);
      expect(after.settings.onboardingStep).toBe(1);
      expect(after.horses).toHaveLength(1);
      expect(after.horses[0]).toMatchObject({ name: horseName, breedId: friesian.id });
      if (hasRegistrationHorse) {
        expect(after.horses[0].id).toBe(before.horses[0].id);
      }
      expectFriesianCoat(after.horses[0]);
    },
    60000,
  );
});
