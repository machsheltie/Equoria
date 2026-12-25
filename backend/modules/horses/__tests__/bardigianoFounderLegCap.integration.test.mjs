/**
 * Bardigiano white-leg limit by sex through the real creation paths (Equoria-9f1hr, Q-DESK-701 B:
 * at most one low white leg on males, two on mares). Review 1 found the sex could reach the limit
 * in a casing the engine did not read ('mare' kept the male limit), and that no test drove a
 * creation path, so a dropped sex argument at a call site would stay green.
 *
 * - createHorse (the generic founder path) on a test-owned breed whose profile is the real
 *   Bardigiano row with every leg rolling white, so the limit alone decides how many legs are
 *   white: a mare or filly in any casing gets exactly two, a stallion or colt exactly one.
 * - createFoalFromPregnancy on the real Bardigiano breed, with parents that have no markings, so
 *   the foal's markings are rolled from the breed like a founder's. The foaling rng is held at 0,
 *   so every leg rolls white; the foal's sex (given, or drawn by the job) decides the limit.
 *
 * Real database (equoria_test lane), real services, no mocks. Fixtures are test-owned and removed
 * by id, fail-loud.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const horseIds = [];
const userIds = [];
const breedIds = [];
const cleanup = createCleanupTracker();
let bardigiano;
let allWhiteBreed;
let owner;

const markedLegs = horse => Object.values(horse.phenotype.legMarkings).filter(leg => leg !== 'none').length;

beforeAll(async () => {
  bardigiano = await prisma.breed.findUnique({ where: { name: 'Bardigiano' } });
  if (!bardigiano?.breedGeneticProfile?.markingBias?.maxLegsMarkedBySex) {
    throw new Error('Seeded breed "Bardigiano" with its leg limits by sex is missing.');
  }
  const profile = bardigiano.breedGeneticProfile;
  allWhiteBreed = await prisma.breed.create({
    data: {
      name: `TestFixture-FounderLegCap ${tag}`,
      breedGeneticProfile: {
        ...profile,
        markingBias: { ...profile.markingBias, legsGeneralProbability: 1 },
      },
    },
  });
  breedIds.push(allWhiteBreed.id);
  owner = await prisma.user.create({
    data: {
      email: `founderlegcap-${tag}@test.invalid`,
      username: `founderlegcap${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Founder',
      lastName: 'Legs',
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
  cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  await cleanup.run();
}, 60000);

describe('createHorse gives a Bardigiano founder the white-leg limit of its sex', () => {
  it.each([
    ['Mare', 2],
    ['mare', 2],
    ['MARE', 2],
    ['Filly', 2],
    ['filly', 2],
    ['Stallion', 1],
    ['stallion', 1],
    ['Colt', 1],
  ])('a founder sent as %j has %i white legs', async (sex, limit) => {
    const horse = await createHorse(
      {
        name: `FounderLegCap ${sex} ${tag}`,
        sex,
        age: 4,
        dateOfBirth: birthDateForAge(4),
        breedId: allWhiteBreed.id,
        userId: owner.id,
        temperament: 'Calm',
        gaitScores: { walk: 50, trot: 50, canter: 50, gallop: 50, gaiting: null },
      },
      prisma,
    );
    horseIds.push(horse.id);
    const stored = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(markedLegs(stored)).toBe(limit);
  });
});

describe('a Bardigiano foal whose parents have no markings rolls them like a founder', () => {
  async function inFoalPair(label) {
    const profile = bardigiano.breedGeneticProfile;
    const sire = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `FounderLegCap Sire ${label} ${tag}`,
        sex: 'Stallion',
        age: 6,
        breedId: bardigiano.id,
        userId: owner.id,
        colorGenotype: generateGenotype(profile),
      }),
    });
    horseIds.push(sire.id);
    const dam = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `FounderLegCap Dam ${label} ${tag}`,
        sex: 'Mare',
        age: 6,
        breedId: bardigiano.id,
        userId: owner.id,
        colorGenotype: generateGenotype(profile),
        inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: {},
      }),
    });
    horseIds.push(dam.id);
    expect(sire.phenotype).toBeNull();
    expect(dam.phenotype).toBeNull();
    return dam;
  }

  it.each([
    ['filly', 'Filly', 2],
    ['Colt', 'Colt', 1],
    [undefined, 'Filly', 2],
  ])('a foal given sex %j is a %s with %i white legs', async (sex, expectedSex, limit) => {
    const dam = await inFoalPair(String(sex));
    const { foal } = await createFoalFromPregnancy({
      damId: dam.id,
      options: { userId: owner.id, rng: () => 0, ...(sex ? { sex } : {}) },
    });
    horseIds.push(foal.id);
    const stored = await prisma.horse.findUnique({ where: { id: foal.id } });
    expect(stored.sex).toBe(expectedSex);
    expect(markedLegs(stored)).toBe(limit);
  });
});
