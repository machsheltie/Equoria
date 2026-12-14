/**
 * American Warmblood against the real database (Equoria-emkrd, Q-DESK-681 A): one breed data set. The
 * database row is the seed file; migration 20261217730000 turns the prior row into the seed, run twice.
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
const breedName = 'American Warmblood';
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
    '20261217730000_american_warmblood_champagne',
    'migration.sql',
  ),
  'utf8',
);
const leopardSql = readFileSync(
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
    '20261217760000_american_warmblood_rare_leopard',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'American Warmblood.txt'), 'utf8'),
  'American Warmblood.txt',
);

// The row as it stood before this bead (the old contract): Champagne locked out, no Champagne shade sets.
const addedShades = Object.keys(profile.shadeBias).filter(name => /Champagne/.test(name));
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Ch_Champagne = ['n/n'];
  previous.alleleWeights.Ch_Champagne = { 'n/n': 1.0 };
  for (const name of addedShades) {
    delete previous.shadeBias[name];
  }
  return previous;
};

describe('American Warmblood in the real database (Equoria-emkrd)', () => {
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
    expect(row.defaultTrait).toBe('Show Jumping');
  });

  it('stores single Champagne at 1 in 200, the Champagne shade sets and nothing else new', () => {
    const { allowedAlleles, alleleWeights, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005 });
    expect(addedShades.length).toBe(16);
    for (const name of addedShades) {
      expect(shadeBias[name]).toBeDefined();
    }
    expect(allowedAlleles.Prl_Pearl).toEqual(['n/n']);
  });

  it('stores one-copy Leopard Complex at 1 in 200 with its three shade sets (Q-DESK-784 A)', () => {
    const { allowedAlleles, alleleWeights, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp', 'LP/lp']);
    expect(alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.995, 'LP/lp': 0.005 });
    expect(shadeBias['Fewspot Leopard']).toEqual({ porcelain: 0.6, frosted: 0.4 });
    expect(allowedAlleles.PATN1_Pattern1).toEqual(['patn1/patn1', 'PATN1/patn1']);
    expect(alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.5, 'PATN1/patn1': 0.5 });
    expect(row.breedGeneticProfile.advancedMarkingsBias.snowflakeProbabilityMultiplier).toBe(1.0);
    expect(row.breedGeneticProfile.advancedMarkingsBias.frostProbabilityMultiplier).toBe(1.0);
    expect(shadeBias.Leopard).toEqual({ 'light spotted': 0.4, freckled: 0.4, 'bold spotted': 0.2 });
    expect(shadeBias.Snowcap).toEqual({ cream: 0.4, porcelain: 0.4, ivory: 0.2 });
    expect(shadeBias['Varnish Roan']).toEqual({ 'roan wash': 0.4, peppered: 0.4, faded: 0.2 });
  });

  it('replays the Leopard migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.allowedAlleles.LP_LeopardComplex = ['lp/lp'];
    previous.alleleWeights.LP_LeopardComplex = { 'lp/lp': 1.0 };
    previous.allowedAlleles.PATN1_Pattern1 = ['patn1/patn1'];
    previous.alleleWeights.PATN1_Pattern1 = { 'patn1/patn1': 1.0 };
    previous.advancedMarkingsBias.snowflakeProbabilityMultiplier = 0.0;
    previous.advancedMarkingsBias.frostProbabilityMultiplier = 0.0;
    for (const name of [
      'Fewspot Leopard',
      'Snowcap',
      'Varnish Roan',
      'Blanket',
      'Leopard',
      'Light Snowflake Leopard',
      'Moderate Snowflake Leopard',
      'Heavy Snowflake Leopard',
      'Light Frost Roan Varnish',
      'Moderate Frost Roan Varnish',
      'Heavy Frost Roan Varnish',
    ]) {
      delete previous.shadeBias[name];
    }
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(leopardSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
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

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null, shadeBias: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.Ch_Champagne).toEqual(profile.alleleWeights.Ch_Champagne);
      expect(result.breedGeneticProfile.shadeBias['Classic Champagne']).toEqual(profile.shadeBias['Classic Champagne']);
      expect(result.breedGeneticProfile.allowedAlleles.Ch_Champagne).toEqual(profile.allowedAlleles.Ch_Champagne);
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
      expect(await tx.$executeRawUnsafe(leopardSql)).toBe(0);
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
