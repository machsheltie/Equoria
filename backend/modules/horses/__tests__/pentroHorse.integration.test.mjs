/**
 * Pentro horse against the real database (Equoria-vy3w6, Q-DESK-760 and Q-DESK-682 B): one breed data set. The database
 * row is the seed file; migration 20261222450000 turns the prior row into the seed, run twice, and never touches a horse.
 * Real DB (equoria_test or its private lane), no mocks.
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
const breedName = 'Pentro horse';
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
    '20261222450000_pentro_roan_out_grey_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Pentro horse.txt'), 'utf8'),
  'Pentro horse.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Rn_Roan = ['rn/rn', 'Rn/rn'];
  previous.alleleWeights.G_Gray = { 'g/g': 0.93, 'G/g': 0.07 };
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 0.97, 'Rn/rn': 0.03 };
  previous.shadeBias['Red Roan'] = { light: 0.45, standard: 0.35, dark: 0.2 };
  previous.shadeBias['Blue Roan'] = { light: 0.4, standard: 0.4, dark: 0.2 };
  return previous;
};

describe('Pentro horse in the real database (Equoria-vy3w6)', () => {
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
    expect(row.defaultTrait).toBe('Gymkhana');
  });

  it('stores the pure-breed colors: no classic Roan, Grey one 5-point step down, the rest untouched', () => {
    const { allowedAlleles, alleleWeights, appearanceTendencyMeans, markingBias, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.98, 'G/g': 0.02 });
    expect(shadeBias['Red Roan']).toBeUndefined();
    expect(shadeBias['Blue Roan']).toBeUndefined();
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.42, 'E/E': 0.38 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.3);
    expect(markingBias.face.none).toBe(0.55);
    expect(markingBias.legSpecificProbabilities.stocking).toBe(0.12);
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 545, status: 'derived' });
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('never rewrites an existing horse: a carried Rn/rn or G/g genotype is untouched by the migration', async () => {
    expect(migrationSql).not.toMatch(/"horses"/i);
    const genotype = { Rn_Roan: 'Rn/rn', G_Gray: 'G/g', E_Extension: 'E/e' };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "genotype" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify(priorProfile())}::jsonb)`;
      await tx.$executeRaw`INSERT INTO "horses" VALUES (1, ${JSON.stringify(genotype)}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const horses = await tx.$queryRaw`SELECT * FROM "horses"`;
      expect(horses).toEqual([{ id: 1, genotype }]);
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, appearanceTendencyMeans: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(profile.alleleWeights.G_Gray);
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
