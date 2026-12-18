/**
 * starterHorseBirthWriteAtomic.integration.test.mjs (Equoria-8xxnf.16, Codex r36)
 *
 * INVARIANT: the registration starter horse and its birth-fixed appearance
 * (colour genotype, genome, phenotype and the hidden tendency record with its
 * hair block, owner ruling Q-DESK-643 A: hair is fixed at birth) are written in
 * ONE transaction. If the appearance write fails, no horse is left behind: the
 * starter-horse step fails closed exactly as a missing starter breed does
 * (Equoria-2wjp7), registration still succeeds, and the onboarding wizard's
 * no-existing-starter-horse branch creates the horse from the chosen breed.
 *
 * Before the fix the horse was committed first and the appearance written by a
 * separate UPDATE whose failure was logged and swallowed, leaving a horse with
 * no tendency record (so no hair block) and a NULL phenotype.
 *
 * NO MOCKS. The appearance write is refused by the real database: the test adds
 * a CHECK constraint (NOT VALID, so no existing row is checked) that rejects a
 * tendency record carrying a hair block for this test's own user only, and drops
 * it again whatever happens. Runs on a private lane database.
 *
 * Scoped cleanup: only the ids this suite created, in dependency order.
 *
 * ALTER TABLE horses takes a table-level lock, so this file holds the game-wide
 * suite lock exclusively; no other file's row-lock barrier sees it queued.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createStarterHorseForNewUser } from '../services/onboardingService.mjs';

const constraintName = 'starterHairWriteRefused';

const createdUserIds = [];
const cleanup = createCleanupTracker();
cleanup.add(
  () => prisma.$executeRawUnsafe(`ALTER TABLE horses DROP CONSTRAINT IF EXISTS "${constraintName}"`),
  'constraint',
);
cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: createdUserIds } } }), 'horse');
cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } }), 'refreshToken');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }), 'user');

afterAll(() => cleanup.run(), 60000);

async function makeFixtureUser() {
  const username = `atomicStarter${randomBytes(6).toString('hex')}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username,
      email: `${username}@test.invalid`,
      password: 'not-a-real-hash-fixture-only',
      firstName: 'Atomic',
      lastName: 'Starter',
    },
    select: { id: true, username: true },
  });
  createdUserIds.push(user.id);
  return user;
}

/** The database refuses any hair-bearing tendency record on this user's horses. */
async function refuseHairWritesFor(userId) {
  // DDL takes no bind parameters; the id is a database-generated uuid, checked here.
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    throw new Error('unexpected user id shape');
  }
  await prisma.$executeRawUnsafe(
    `ALTER TABLE horses ADD CONSTRAINT "${constraintName}" CHECK (
       "userId" IS DISTINCT FROM '${userId}'
       OR "appearanceTendencies" IS NULL
       OR NOT jsonb_exists("appearanceTendencies", 'hair')
     ) NOT VALID`,
  );
}

async function dropRefusal() {
  await prisma.$executeRawUnsafe(`ALTER TABLE horses DROP CONSTRAINT IF EXISTS "${constraintName}"`);
}

describe('INTEGRATION: registration starter horse and its birth-fixed appearance are one write', () => {
  it('leaves NO horse when the appearance write fails, and registration is not broken', async () => {
    const user = await makeFixtureUser();
    await refuseHairWritesFor(user.id);
    try {
      // Non-fatal by contract: registration continues whatever happens here.
      await expect(createStarterHorseForNewUser(user)).resolves.toBeUndefined();
    } finally {
      await dropRefusal();
    }

    const horses = await prisma.horse.findMany({
      where: { userId: user.id },
      select: { id: true, appearanceTendencies: true, phenotype: true },
    });
    // Before the fix: one horse with appearanceTendencies null and phenotype null.
    expect(horses).toEqual([]);
  }, 60000);

  it('a successful registration still gives the starter horse its hair block', async () => {
    const user = await makeFixtureUser();
    await createStarterHorseForNewUser(user);

    const horses = await prisma.horse.findMany({
      where: { userId: user.id },
      select: { appearanceTendencies: true, phenotype: true, colorGenotype: true },
    });
    expect(horses).toHaveLength(1);
    expect(horses[0].appearanceTendencies?.status).toBe('current');
    expect(horses[0].appearanceTendencies?.hair).toEqual(expect.any(Object));
    expect(horses[0].phenotype).toEqual(expect.any(Object));
    expect(horses[0].colorGenotype).toEqual(expect.any(Object));
  }, 60000);
});
