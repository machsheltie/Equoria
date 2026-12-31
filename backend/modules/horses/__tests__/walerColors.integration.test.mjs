/**
 * Waler against the real database (Equoria-8fwqq; Q-DESK-681, Q-DESK-682 B): one breed data set. The database row is the
 * seed file; migration 20261222640000 turns the prior row (Grey 0.10, e/e 0.30, Cream 0.07 + 0.01 double, Tobiano locked)
 * into the seed, run twice. Real DB (equoria_test or its private lane), no mocks.
 *
 * Two Creams are sold (Equoria-dklvd.3; owner ruling 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1307; it authorizes changing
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
const breedName = 'Waler';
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
    '20261222640000_waler_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Waler.txt'), 'utf8'),
  'Waler.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 };
  previous.alleleWeights.Cr_Cream = { 'n/n': 0.92, 'n/Cr': 0.07, 'Cr/Cr': 0.01 };
  previous.alleleWeights.G_Gray = { 'g/g': 0.9, 'G/g': 0.1 };
  previous.allowedAlleles.TO_Tobiano = ['to/to'];
  previous.alleleWeights.TO_Tobiano = { 'to/to': 1 };
  return previous;
};

// Two Creams came later (Equoria-dklvd): this older migration lists two copies with weight 0.
const creamAfterMigration = { allowed: ['n/n', 'n/Cr', 'Cr/Cr'], weights: { 'n/n': 0.98, 'n/Cr': 0.02, 'Cr/Cr': 0 } };
// What this older migration leaves: the seed, with Cream as it writes it.
const profileAfterMigration = {
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, Cr_Cream: creamAfterMigration.allowed },
  alleleWeights: { ...profile.alleleWeights, Cr_Cream: creamAfterMigration.weights },
};

describe('Waler in the real database (Equoria-8fwqq)', () => {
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
          { name: breedName, breedGeneticProfile: profileAfterMigration },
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
      for (const locus of ['E_Extension', 'Cr_Cream', 'G_Gray', 'TO_Tobiano']) {
        expect(result.breedGeneticProfile.alleleWeights[locus]).toEqual(profileAfterMigration.alleleWeights[locus]);
      }
      expect(result.breedGeneticProfile.allowedAlleles.TO_Tobiano).toEqual(profile.allowedAlleles.TO_Tobiano);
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
