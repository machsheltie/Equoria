/**
 * Breed color batch 5 against the real database: Konik (Equoria-hvo8m) and Fjord horse (Equoria-zswzv).
 *
 * Owner ruling Q-DESK-964 A (2026-12-21): where a studbook names a sex, face white is limited by sex, so only mares and
 * fillies of these two breeds can have a small star (Konik: or snip). Q-DESK-853 A: neither rolls leg white.
 *
 * Old contract: one face table for both sexes, and a small chance of leg white. New contract: markingBias.faceBySex gives
 * males a table of their own, and a foal's inherited face follows the table of its sex. The old values are typed here,
 * never derived from today's seed.
 *
 * Real database (equoria_test or a private lane), real SQL, real services, no mocks of Equoria code: Math.random is held
 * at one value where a creation path takes no generator. Fixtures are test-owned and removed by id, fail-loud.
 */
import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261222940000_breed_color_batch_5/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

const plainFace = { none: 1, star: 0, strip: 0, blaze: 0, snip: 0 };
const konikLegTypes = { coronet: 0.5, pastern: 0.3, sock: 0.1, stocking: 0.1 };
const fjordLegTypes = { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 };

// What each row held before the migration.
const oldMarkings = {
  Konik: {
    face: { none: 0.83, star: 0.09, strip: 0.04, blaze: 0, snip: 0.04 },
    legsGeneralProbability: 0.08,
    legSpecificProbabilities: konikLegTypes,
    maxLegsMarked: 2,
  },
  'Fjord horse': {
    face: { none: 0.75, star: 0.16, strip: 0.04, blaze: 0.02, snip: 0.03 },
    legsGeneralProbability: 0.05,
    legSpecificProbabilities: fjordLegTypes,
    maxLegsMarked: 2,
  },
};
const newMarkings = {
  Konik: {
    face: { none: 0.87, star: 0.09, strip: 0, blaze: 0, snip: 0.04 },
    faceBySex: { male: plainFace },
    legsGeneralProbability: 0,
    legSpecificProbabilities: konikLegTypes,
    maxLegsMarked: 0,
  },
  'Fjord horse': {
    face: { none: 0.84, star: 0.16, strip: 0, blaze: 0, snip: 0 },
    faceBySex: { male: plainFace },
    legsGeneralProbability: 0,
    legSpecificProbabilities: fjordLegTypes,
    maxLegsMarked: 2,
  },
};

const breeds = Object.keys(oldMarkings);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));
const priorProfile = breed => ({ ...seeds[breed].profile, markingBias: oldMarkings[breed] });
const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const horseIds = [];
const userIds = [];
const breedIds = [];
const cleanup = createCleanupTracker();
const noLegWhite = { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' };
const starred = { colorName: 'Grulla', faceMarking: 'star', legMarkings: noLegWhite };
let rows;
let konik;
let allStarBreed;
let owner;

beforeAll(async () => {
  rows = await prisma.breed.findMany({
    where: { name: { in: breeds } },
    select: { id: true, name: true, breedGeneticProfile: true },
  });
  konik = rows.find(({ name }) => name === 'Konik');
  allStarBreed = await prisma.breed.create({
    data: {
      name: `TestFixture-FaceBySex ${tag}`,
      breedGeneticProfile: {
        ...seeds.Konik.profile,
        markingBias: { ...seeds.Konik.profile.markingBias, face: { ...plainFace, none: 0, star: 1 } },
      },
    },
  });
  breedIds.push(allStarBreed.id);
  owner = await prisma.user.create({
    data: {
      email: `facebysex-${tag}@test.invalid`,
      username: `facebysex${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Face',
      lastName: 'White',
      emailVerified: true,
    },
  });
  userIds.push(owner.id);
}, 60000);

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

async function starredKonik(label, sex, extra = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `FaceBySex ${label} ${tag}`,
      sex,
      age: 6,
      breedId: konik.id,
      userId: owner.id,
      colorGenotype: generateGenotype(konik.breedGeneticProfile),
      phenotype: starred,
      ...extra,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

describe('breed color batch 5 data', () => {
  it('has one committed statement, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(statements[0]).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, with the approved markings', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.breedGeneticProfile.markingBias).toEqual(newMarkings[breed]);
  });

  it('turns the two old rows into the seeds, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [...breeds.map(breed => [breed, priorProfile(breed)]), ['Another Breed', priorProfile('Konik')]];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: seeds[name].profile })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Konik') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
      }
    });
  }, 60000);

  it('leaves rows without a profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Konik', NULL), (2, 'Konik', 'null'::jsonb), (3, 'Konik', '[]'::jsonb), (4, 'Konik', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });

  it('leaves the star of a living stallion alone when the migration changes his breed', async () => {
    const stallion = await starredKonik('Living Stallion', 'Stallion');
    await prisma.$transaction(async tx => {
      // The row goes back to its old value and the migration returns it to the seed, so the breed ends as it began.
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(priorProfile('Konik'))}::jsonb WHERE "id" = ${konik.id}`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(1);
      const after = await tx.horse.findUnique({ where: { id: stallion.id } });
      expect(after).toEqual(stallion);
      const breed = await tx.breed.findUnique({ where: { id: konik.id } });
      expect(breed.breedGeneticProfile).toEqual(seeds.Konik.profile);
    });
  });
});

describe('founders rolled from the two seeds', () => {
  const rolls = 100000;

  it.each([
    ['Konik', 'Stallion', { none: 1 }, 96401],
    ['Konik', 'Mare', { none: 0.87, star: 0.09, snip: 0.04 }, 96402],
    ['Fjord horse', 'Stallion', { none: 1 }, 96403],
    ['Fjord horse', 'Mare', { none: 0.84, star: 0.16 }, 96404],
  ])('%s, %s: face marks and no leg white over 100,000 rolls', (breed, sex, shares, seed) => {
    const rng = seededRng(seed);
    const faces = {};
    let legWhite = 0;
    for (let i = 0; i < rolls; i++) {
      const { faceMarking, legMarkings } = generateMarkings(seeds[breed].profile, 'Grulla', rng, null, sex);
      faces[faceMarking] = (faces[faceMarking] ?? 0) + 1;
      legWhite += Object.values(legMarkings).some(leg => leg !== 'none') ? 1 : 0;
    }
    expect(legWhite).toBe(0);
    expect(Object.keys(faces).sort()).toEqual(Object.keys(shares).sort());
    for (const [face, share] of Object.entries(shares)) {
      // 4.2 sampling deviations: at most 0.49 points here.
      expect(Math.abs(faces[face] / rolls - share)).toBeLessThanOrEqual(4.2 * Math.sqrt((share * (1 - share)) / rolls));
    }
  });
});

describe('every path that creates a horse follows the face table of its sex', () => {
  it.each([
    ['Mare', 'star'],
    ['mare', 'star'],
    ['Filly', 'star'],
    ['Stallion', 'none'],
    ['stallion', 'none'],
    ['Colt', 'none'],
  ])('createHorse: a founder sent as %j has face %s', async (sex, face) => {
    const horse = await createHorse(
      {
        name: `FaceBySex ${sex} ${tag}`,
        sex,
        age: 4,
        dateOfBirth: birthDateForAge(4),
        breedId: allStarBreed.id,
        userId: owner.id,
        temperament: 'Calm',
        gaitScores: { walk: 50, trot: 50, canter: 50, gallop: 50, gaiting: null },
      },
      prisma,
    );
    horseIds.push(horse.id);
    const stored = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(stored.phenotype.faceMarking).toBe(face);
  });

  // The foaling generator is held at 0, so the foal always takes its sire's star.
  it.each([
    ['Colt', 'Colt', 'none'],
    ['Filly', 'Filly', 'star'],
    [undefined, 'Filly', 'star'],
  ])('createFoalFromPregnancy: a foal given sex %j is a %s with face %s', async (sex, bornSex, face) => {
    const sire = await starredKonik(`Sire ${sex}`, 'Stallion');
    const dam = await starredKonik(`Dam ${sex}`, 'Mare', {
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
    });
    const { foal } = await createFoalFromPregnancy({
      damId: dam.id,
      options: { userId: owner.id, rng: () => 0, ...(sex ? { sex } : {}) },
    });
    horseIds.push(foal.id);
    const stored = await prisma.horse.findUnique({ where: { id: foal.id } });
    expect([stored.sex, stored.phenotype.faceMarking]).toEqual([bornSex, face]);
  });

  // Held at 0.1 a foal takes its sire's star; held at 0.95 a horse with one parent rolls a star from the breed's table.
  it.each([
    ['both parents', 0.1, 'Colt', 'none'],
    ['both parents', 0.1, 'Filly', 'star'],
    ['its sire only', 0.95, 'Colt', 'none'],
    ['its sire only', 0.95, 'Filly', 'star'],
  ])('createHorseFromRequest: with %s known, held at %d, a %s has face %s', async (parents, held, sex, face) => {
    const sire = await starredKonik(`Request Sire ${held} ${sex}`, 'Stallion');
    const dam = await starredKonik(`Request Dam ${held} ${sex}`, 'Mare');
    const random = jest.spyOn(Math, 'random').mockReturnValue(held);
    let response;
    try {
      response = await createHorseFromRequest(
        {
          name: `FaceBySex Request ${held} ${sex} ${tag}`,
          breedId: konik.id,
          age: 0,
          sex,
          sireId: sire.id,
          ...(parents === 'both parents' ? { damId: dam.id } : {}),
        },
        owner.id,
      );
    } finally {
      random.mockRestore();
    }
    expect(response.status).toBe(201);
    horseIds.push(response.body.data.id);
    const stored = await prisma.horse.findUnique({ where: { id: response.body.data.id } });
    expect([stored.sex, stored.phenotype.faceMarking]).toEqual([sex, face]);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
