/**
 * Novokirghiz against the real database (Equoria-1joja, Q-DESK-781 A): one breed data set. The
 * database row is the seed file; migration 20261217710000 turns the prior row into the seed, run twice.
 * Real DB (equoria_test or its private lane), no mocks.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Novokirghiz';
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
    '20261217710000_novokirghiz_rare_cream',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Novokirghiz.txt'), 'utf8'),
  'Novokirghiz.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Cr_Cream = ['n/n'];
  previous.alleleWeights.Cr_Cream = { 'n/n': 1 };
  delete previous.shadeBias.Palomino;
  delete previous.shadeBias.Buckskin;
  delete previous.shadeBias['Smoky Black'];
  return previous;
};

// This breed migration predates the shade names of Equoria-rm07z: it writes the earlier labels below (for the colors its
// SQL names), and migration 20261221820000 renames them to the seed's. The seed is the end state, so the row right after
// this migration is the seed with those earlier labels.
const earlierShadeLabels = {
  Grulla: { 'silver grey': 0.3, standard: 0.4, burnished: 0.3 },
  'Red Dun': { strawberry: 0.4, medium: 0.3, 'dark red': 0.3 },
  'Red Roan': { rose: 0.25, cherry: 0.15, rust: 0.1, pinkish: 0.2, amber: 0.2, wine: 0.1 },
  'Blue Roan': { steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 },
  'Smoky Black': { faded: 0.5, 'rich chocolate': 0.5 },
};
// Two Creams came later (Equoria-dklvd): this older migration writes one copy at most.
const creamAfterMigration = { allowed: ['n/n', 'n/Cr'], weights: { 'n/n': 0.995, 'n/Cr': 0.005 } };
const profileAfterMigration = () => ({
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, Cr_Cream: creamAfterMigration.allowed },
  alleleWeights: { ...profile.alleleWeights, Cr_Cream: creamAfterMigration.weights },
  shadeBias: {
    ...profile.shadeBias,
    ...Object.fromEntries(Object.entries(earlierShadeLabels).filter(([color]) => migrationSql.includes(`"${color}"`))),
  },
});

describe('Novokirghiz in the real database (Equoria-1joja)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
    await invalidateCachePattern('breeds:*');
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Endurance');
  });

  it('stores Cream at 1 in 200, a fifth of it with two copies, and shade sets for the new colors', () => {
    const { allowedAlleles, alleleWeights, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    for (const color of ['Palomino', 'Buckskin']) {
      expect(Object.keys(shadeBias[color]).length).toBeGreaterThan(1);
    }
    // Smoky Black has one shade, Standard (owner Q-DESK-808 A, Equoria-rm07z).
    expect(shadeBias['Smoky Black']).toEqual({ standard: 1 });
    for (const locus of [
      'Z_Silver',
      'Ch_Champagne',
      'TO_Tobiano',
      'SW_SplashWhite',
      'O_FrameOvero',
      'SB1_Sabino1',
      'W_DominantWhite',
    ]) {
      expect(allowedAlleles[locus]).toHaveLength(1);
    }
  });

  it('replays the migration twice on the old contract, reaches the seed of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.shadeBias.Buckskin).toEqual(profile.shadeBias.Buckskin);
      expect(result.breedGeneticProfile.allowedAlleles.Cr_Cream).toEqual(creamAfterMigration.allowed);
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
