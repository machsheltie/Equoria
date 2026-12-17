/**
 * Sparse mane and tail on new horses of the five spotted breeds (owner rulings
 * Q-DESK-552 A and Q-DESK-830 A, Equoria-41k97): the real creation paths store
 * the feature in the horse's markings (phenotype.advancedMarkings) for those
 * breeds only; no other breed ever gets it.
 *
 * Paths covered: createHorseFromRequest (the POST /horses founder path) and a
 * bred foal (createFoalFromPregnancy); the registration starter horse is in
 * auth/__tests__/starterHorseSparseManeAndTail.integration.test.mjs. Real database (equoria_test lane), real
 * services, no mocks. Fixtures are test-owned and removed by id, fail-loud.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const spottedBreeds = ['Appaloosa', 'AraAppaloosa', 'Knabstrupper', 'Colorado Ranger', 'British Spotted Pony'];
const horseIds = [];
const userIds = [];
const cleanup = createCleanupTracker();
const breeds = {};
let owner;

const sparse = horse => horse.phenotype.advancedMarkings.sparseManeTailPresent;

async function createFounder(breedName, index) {
  const res = await createHorseFromRequest(
    {
      name: `Sparse ${tag} ${breedName.slice(0, 6)} ${index}`,
      breedId: breeds[breedName].id,
      age: 4,
      sex: 'Mare',
      gender: 'Mare',
    },
    owner.id,
  );
  expect(res.status).toBe(201);
  horseIds.push(res.body.data.id);
  return prisma.horse.findUniqueOrThrow({ where: { id: res.body.data.id } });
}

async function inFoalDam(breedName, label) {
  const profile = breeds[breedName].breedGeneticProfile;
  const sire = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `Sparse Sire ${label} ${tag}`,
      sex: 'Stallion',
      age: 6,
      breedId: breeds[breedName].id,
      userId: owner.id,
      colorGenotype: generateGenotype(profile),
    }),
  });
  horseIds.push(sire.id);
  const dam = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `Sparse Dam ${label} ${tag}`,
      sex: 'Mare',
      age: 6,
      breedId: breeds[breedName].id,
      userId: owner.id,
      colorGenotype: generateGenotype(profile),
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
    }),
  });
  horseIds.push(dam.id);
  return dam;
}

beforeAll(async () => {
  for (const name of [...spottedBreeds, 'Thoroughbred']) {
    const row = await prisma.breed.findUnique({ where: { name } });
    if (!row) {
      throw new Error(`Seeded breed "${name}" is missing; run npm run seed:breeds.`);
    }
    breeds[name] = row;
  }
  owner = await prisma.user.create({
    data: {
      email: `sparse-${tag}@test.invalid`,
      username: `sparse${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Sparse',
      lastName: 'Mane',
      emailVerified: true,
    },
  });
  userIds.push(owner.id);
}, 30000);

afterAll(async () => {
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
  cleanup.add(
    () => prisma.horse.deleteMany({ where: { OR: [{ id: { in: horseIds } }, { userId: { in: userIds } }] } }),
    'horses',
  );
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
  await prisma.$disconnect();
}, 60000);

describe('founders made through the real creation path', () => {
  it('every spotted-breed horse records the feature as a yes or no', async () => {
    for (const name of spottedBreeds) {
      const horse = await createFounder(name, 0);
      expect(typeof sparse(horse)).toBe('boolean');
    }
  }, 60000);

  it('Appaloosa horses get it some of the time (60 horses; a miss is 0.75^60, about 3e-8)', async () => {
    let count = 0;
    for (let i = 1; i <= 60; i++) {
      if (sparse(await createFounder('Appaloosa', i))) {
        count++;
      }
    }
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(60);
  }, 120000);

  it('a Thoroughbred never has the key at all', async () => {
    for (let i = 0; i < 10; i++) {
      const horse = await createFounder('Thoroughbred', i);
      expect(horse.phenotype.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
    }
  }, 60000);
});

describe('bred foals roll it from their own breed, never from their parents', () => {
  it('an Appaloosa foal (roll held at 0) has it; a Thoroughbred foal never does', async () => {
    const spottedDam = await inFoalDam('Appaloosa', 'a');
    const { foal: spottedFoal } = await createFoalFromPregnancy({
      damId: spottedDam.id,
      options: { userId: owner.id, rng: () => 0, sex: 'Filly' },
    });
    horseIds.push(spottedFoal.id);
    const storedSpotted = await prisma.horse.findUniqueOrThrow({ where: { id: spottedFoal.id } });
    expect(sparse(storedSpotted)).toBe(true);

    const plainDam = await inFoalDam('Thoroughbred', 't');
    const { foal: plainFoal } = await createFoalFromPregnancy({
      damId: plainDam.id,
      options: { userId: owner.id, rng: () => 0, sex: 'Filly' },
    });
    horseIds.push(plainFoal.id);
    const storedPlain = await prisma.horse.findUniqueOrThrow({ where: { id: plainFoal.id } });
    expect(storedPlain.phenotype.advancedMarkings).not.toHaveProperty('sparseManeTailPresent');
  }, 60000);

  it('an Appaloosa foal (roll held high) lacks it even when both parents have it', async () => {
    const dam = await inFoalDam('Appaloosa', 'p');
    const sire = await prisma.horse.findUniqueOrThrow({ where: { id: dam.pregnancySireId } });
    for (const parent of [sire, dam]) {
      await prisma.horse.update({
        where: { id: parent.id },
        data: {
          phenotype: {
            faceMarking: 'none',
            legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
            advancedMarkings: { sparseManeTailPresent: true },
            modifiers: {},
          },
        },
      });
    }
    const { foal } = await createFoalFromPregnancy({
      damId: dam.id,
      options: { userId: owner.id, rng: () => 0.99, sex: 'Filly' },
    });
    horseIds.push(foal.id);
    const stored = await prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
    expect(sparse(stored)).toBe(false);
  }, 60000);
});
