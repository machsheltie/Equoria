/**
 * Brumby silver against the real database (Equoria-rviel, Q-DESK-762 B): one breed data set. The database row is
 * the seed file; migration 20261217620000 turns the prior row into the seed, run twice, and leaves other rows and
 * non-object profiles alone. Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Brumby';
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
    '20261217620000_brumby_silver_taffy',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Brumby.txt'), 'utf8'),
  'Brumby.txt',
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). The silver sets this migration wrote, by name: a later
// migration added more, which the replay leaves alone.
const addedShades = [
  'Silver Bay',
  'Silver Black',
  'Silver Buckskin',
  'Silver Grulla',
  'Silver Seal',
  'Silver Smoky Black',
  'Silver Perlino',
  'Silver Smoky Cream',
];

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Z_Silver = ['n/n'];
  previous.alleleWeights.Z_Silver = { 'n/n': 1 };
  for (const key of addedShades) {
    delete previous.shadeBias[key];
  }
  return previous;
};

// Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract: the
// words this migration wrote for the colors below are today's seed. New contract: migration 20261223180000 renames them
// later, so this one still writes the older words recorded here.
// Migration 20261217620000 predates the shade names of Equoria-rm07z; it writes the earlier labels of the first four
// silver colors below, and migration 20261221820000 renames them to the seed's light, standard, dark.
const shadesWrittenByMigration = {
  'Silver Bay': { light: 0.3, 'brushed bronze': 0.4, burnished: 0.3 },
  'Silver Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Buckskin': { frosted: 0.3, golden: 0.4, burnished: 0.3 },
  'Silver Grulla': { icy: 0.3, gunmetal: 0.4, shadow: 0.3 },
  'Silver Seal': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
  'Silver Smoky Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Perlino': { cream: 0.5, peachy: 0.5 },
  'Silver Smoky Cream': { 'light cream': 0.5, 'dark cream': 0.5 },
};
const profileAfterMigration = () => ({
  ...profile,
  shadeBias: { ...profile.shadeBias, ...shadesWrittenByMigration },
});

describe('Brumby silver in the real database (Equoria-rviel)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('stores silver carriers at 1 in 500 and the silver shade sets', () => {
    const stored = row.breedGeneticProfile;
    expect(stored.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(stored.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.998, 'Z/n': 0.002 });
    expect(stored.shadeBias['Silver Bay']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(stored.shadeBias['Silver Grulla']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(stored.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 });
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        const changed = await tx.$executeRawUnsafe(migrationSql);
        expect(changed).toBe(pass === 0 ? 1 : 0);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves a profile with no object sections untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{"shadeBias": null}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });
});
