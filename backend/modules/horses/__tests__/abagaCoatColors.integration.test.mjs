/**
 * Abaga coat colors against the real database (owner ruling 2026-12-10,
 * Equoria-5okvg): one breed data set. The database profile of Abaga is its seed
 * file, and rolling new horses from the database profile reaches only the real
 * breed's colors: Nonfading Black, Fading Black and six Seal Brown shades (seven with Sealskin until
 * the owner ruling of 2026-12-22, Equoria-j6cg4, which authorises this change: Sealskin needs cream).
 *
 * Real DB (equoria_test), real generator, seeded RNG, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { createHorseFromRequest } from '../services/createHorseService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261217780000_abaga_markings_modifiers',
    'migration.sql',
  ),
  'utf8',
);
const allowedNames = [
  'Nonfading Black',
  'Fading Black',
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
].sort();

describe('Abaga coat colors in the real database (Equoria-5okvg)', () => {
  let breedId;
  let dbProfile;
  let seedProfile;
  const userIds = [];
  const horseIds = [];
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const row = await prisma.breed.findUnique({
      where: { name: 'Abaga' },
      select: { id: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Seeded breed "Abaga" is missing; run npm run seed:breeds.');
    }
    breedId = row.id;
    dbProfile = row.breedGeneticProfile;
    seedProfile = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Abaga.txt'), 'utf8'),
      'Abaga.txt',
    ).profile;
  }, 60000);

  afterAll(async () => {
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
    await cleanup.run();
    await prisma.$disconnect();
  }, 60000);

  it('the database profile is the seed file', () => {
    expect(dbProfile).toEqual(seedProfile);
  });

  it('rolling from the database profile reaches only the real breed colors', () => {
    const rng = seededRng(20261211);
    const names = new Set();
    for (let i = 0; i < 20000; i++) {
      names.add(calculateBreedPhenotype(generateGenotype(dbProfile, rng), dbProfile, rng).colorName);
    }
    expect([...names].sort()).toEqual(allowedNames);
  });

  it('rolling markings from the database profile yields only none/star face, low leg white, and zero modifiers or ticking (Q-DESK-646 B)', () => {
    expect(Object.keys(dbProfile.markingBias.face).sort()).toEqual(['none', 'star']);
    expect(Object.keys(dbProfile.markingBias.legSpecificProbabilities).sort()).toEqual(['coronet', 'pastern', 'sock']);
    expect(dbProfile.booleanModifiersPrevalence).toEqual({
      sooty: 0,
      flaxen: 0,
      pangare: 0,
      rabicano: 0,
    });
    expect(dbProfile.advancedMarkingsBias).toEqual({
      bloodyShoulderProbabilityMultiplier: 0,
      snowflakeProbabilityMultiplier: 0,
      frostProbabilityMultiplier: 0,
    });

    const rng = seededRng(2026121701);
    const faceSeen = new Set();
    const legSeen = new Set();
    const activeFlags = new Set();

    for (let i = 0; i < 10000; i++) {
      const genotype = generateGenotype(dbProfile, rng);
      const phenotype = calculateBreedPhenotype(genotype, dbProfile, rng);
      const markings = generateMarkings(dbProfile, phenotype.colorName, rng, genotype);
      faceSeen.add(markings.faceMarking);
      for (const leg of Object.values(markings.legMarkings)) {
        legSeen.add(leg);
      }
      for (const [k, v] of Object.entries({ ...markings.advancedMarkings, ...markings.modifiers })) {
        if (v) {
          activeFlags.add(k);
        }
      }
    }

    expect([...faceSeen].sort()).toEqual(['none', 'star']);
    expect([...legSeen].sort()).toEqual(['coronet', 'none', 'pastern', 'sock']);
    expect([...activeFlags]).toEqual([]);
  });

  it('creates real Abaga founders in equoria_test with only small stars, low leg white, and zero ticking or extra modifiers', async () => {
    const tag = randomBytes(4).toString('hex');
    const user = await prisma.user.create({
      data: {
        email: `abaga-h25uq-${tag}@test.invalid`,
        username: `abagah25uq${tag}`.slice(0, 30),
        password: 'irrelevant-hash',
        firstName: 'Abaga',
        lastName: 'Founder',
        emailVerified: true,
      },
    });
    userIds.push(user.id);

    for (let i = 0; i < 20; i++) {
      const res = await createHorseFromRequest(
        {
          name: `Abaga Founder ${tag} ${i}`,
          breedId,
          age: 4,
          sex: i % 2 === 0 ? 'Mare' : 'Stallion',
          gender: i % 2 === 0 ? 'Mare' : 'Stallion',
        },
        user.id,
      );
      expect(res.status).toBe(201);
      const created = res.body.data;
      horseIds.push(created.id);
      const stored = await prisma.horse.findUniqueOrThrow({
        where: { id: created.id },
        select: { phenotype: true },
      });
      expect(allowedNames).toContain(stored.phenotype.colorName);
      expect(['none', 'star']).toContain(stored.phenotype.faceMarking);
      for (const leg of Object.values(stored.phenotype.legMarkings)) {
        expect(['none', 'coronet', 'pastern', 'sock']).toContain(leg);
      }
      expect(stored.phenotype.advancedMarkings).toEqual({
        bloodyShoulderPresent: false,
        snowflakePresent: false,
        frostPresent: false,
        bodyWhitePresent: false,
      });
      expect(stored.phenotype.modifiers).toEqual({
        isSooty: false,
        isFlaxen: false,
        hasPangare: false,
        isRabicano: false,
      });
    }
  }, 60000);

  it('replays the migration twice on the prior 5okvg profile, reaches the seed, and is idempotent', async () => {
    const priorProfile = JSON.parse(JSON.stringify(seedProfile));
    priorProfile.markingBias = {
      face: { none: 0.4, star: 0.22, strip: 0.16, blaze: 0.08, snip: 0.14 },
      legsGeneralProbability: 0.35,
      legSpecificProbabilities: { coronet: 0.35, pastern: 0.32, sock: 0.2, stocking: 0.13 },
      maxLegsMarked: 4,
    };
    priorProfile.booleanModifiersPrevalence = {
      sooty: 0.3,
      flaxen: 0.1,
      pangare: 0.18,
      rabicano: 0.06,
    };
    priorProfile.advancedMarkingsBias = {
      bloodyShoulderProbabilityMultiplier: 1.0,
      snowflakeProbabilityMultiplier: 0.0,
      frostProbabilityMultiplier: 0.0,
    };

    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        ('Abaga', ${JSON.stringify(priorProfile)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      const firstUpdated = await tx.$executeRawUnsafe(migrationSql);
      expect(firstUpdated).toBe(1);
      const secondUpdated = await tx.$executeRawUnsafe(migrationSql);
      expect(secondUpdated).toBe(0);
      const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
      expect(rows).toEqual([
        { name: 'Abaga', breedGeneticProfile: seedProfile },
        { name: 'otherBreed', breedGeneticProfile: {} },
      ]);
    });
  });

  it('leaves non-object profiles untouched and preserves unrelated keys when markingBias is missing or null', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        ('Abaga', NULL), ('Abaga', 'null'::jsonb), ('Abaga', '[]'::jsonb), ('Abaga', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });

    for (const optional of [{}, { markingBias: null }]) {
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
        await tx.$executeRaw`INSERT INTO "breeds" VALUES ('Abaga', ${JSON.stringify({ shadeBias: seedProfile.shadeBias, ...optional })}::jsonb)`;
        expect(await tx.$executeRawUnsafe(migrationSql)).toBe(1);
        const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
        expect(result.breedGeneticProfile.shadeBias).toEqual(seedProfile.shadeBias);
        expect(result.breedGeneticProfile.markingBias).toEqual({
          face: seedProfile.markingBias.face,
          legSpecificProbabilities: seedProfile.markingBias.legSpecificProbabilities,
        });
        expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(seedProfile.booleanModifiersPrevalence);
        expect(result.breedGeneticProfile.advancedMarkingsBias).toEqual(seedProfile.advancedMarkingsBias);
      });
    }
  });
});
