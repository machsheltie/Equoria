/**
 * Retuerta horse progressive Grey (Equoria-wrgnm, Q-DESK-681). Real database (equoria_test or its private lane), real
 * migration SQL, no mocks.
 *
 * Old contract (seed on master): G_Gray allowed ["g/g"], weights {"g/g": 1} (no Grey).
 * New ruling (Spanish Ministry morphology torda and the Cordoba research team name Grey; no rate published, so about 1 founder
 * in 200): allowed ["g/g","G/g"], weights {"g/g": 0.995, "G/g": 0.005}. Nothing else moves.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Retuerta horse';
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
    '20261221520000_retuerta_horse_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Retuerta horse.txt'), 'utf8'),
  'Retuerta horse.txt',
);

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.G_Gray = ['g/g'];
  previous.alleleWeights.G_Gray = { 'g/g': 1 };
  return previous;
};

describe('Retuerta horse progressive Grey (Equoria-wrgnm)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({ where: { name: breedName }, select: { breedGeneticProfile: true } });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the seed and the database row carry the Grey genotypes and weights and equal each other', () => {
    for (const p of [profile, row.breedGeneticProfile]) {
      expect(p.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
      expect(p.alleleWeights.G_Gray).toEqual({ 'g/g': 0.995, 'G/g': 0.005 });
      expect(p.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
      expect(p.alleleWeights.A_Agouti).toEqual({
        'a/a': 0.4,
        'A/a': 0.3564,
        'A/A': 0.095,
        'A/At': 0.048,
        'At/At': 0.006,
        'At/a': 0.09,
        'A+/A': 0.001,
        'A+/a': 0.0036,
      });
    }
    expect(row.breedGeneticProfile).toEqual(profile);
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
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('keeps unrelated profile data when the allele keys are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.allowedAlleles).toEqual({ G_Gray: ['g/g', 'G/g'] });
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ G_Gray: { 'g/g': 0.995, 'G/g': 0.005 } });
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
});
