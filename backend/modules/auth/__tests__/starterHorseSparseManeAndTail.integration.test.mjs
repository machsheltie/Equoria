/**
 * The registration starter horse of a spotted breed records the sparse mane and
 * tail as a yes or no, and a starter of any other breed has no such key (owner
 * rulings Q-DESK-552 A and Q-DESK-830 A, Equoria-41k97).
 *
 * Real database (equoria_test lane), real service, no mocks. Fixtures are
 * test-owned and removed by id, fail-loud.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createStarterHorseForNewUser } from '../services/onboardingService.mjs';

const tag = randomBytes(4).toString('hex');
const userIds = [];
const cleanup = createCleanupTracker();

async function makeUser(label) {
  const user = await prisma.user.create({
    data: {
      email: `sparse-starter-${label}-${tag}@test.invalid`,
      username: `sparsest${label}${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Sparse',
      lastName: 'Starter',
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  return user;
}

afterAll(async () => {
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
  await prisma.$disconnect();
}, 60000);

describe('registration starter horse and the sparse mane and tail', () => {
  beforeAll(async () => {
    for (const name of ['Appaloosa', 'Thoroughbred']) {
      if (!(await prisma.breed.findUnique({ where: { name } }))) {
        throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
      }
    }
  });

  it('a starter Appaloosa records the feature as a yes or no', async () => {
    const user = await makeUser('a');
    await createStarterHorseForNewUser(user, { breedName: 'Appaloosa' });
    const starter = await prisma.horse.findFirstOrThrow({ where: { userId: user.id } });
    expect(typeof starter.phenotype.advancedMarkings.sparseManeTailPresent).toBe('boolean');
  });

  it('a starter Thoroughbred has no such key', async () => {
    const user = await makeUser('t');
    await createStarterHorseForNewUser(user, { breedName: 'Thoroughbred' });
    const starter = await prisma.horse.findFirstOrThrow({ where: { userId: user.id } });
    expect(starter.phenotype.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
  });
});
