/**
 * American Saddlebred silver and shade sets against the real database (Equoria-ml2mc): one breed data set. The
 * database row is the seed file; migration 20261217550000 turns the prior row into the seed, run twice, and leaves
 * other rows and non-object profiles alone. Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'American Saddlebred';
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
    '20261217550000_saddlebred_silver_and_shade_sets',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'American Saddlebred.txt'), 'utf8'),
  'American Saddlebred.txt',
);

const addedShadeKeys = [
  'Seal Buckskin',
  'Seal Perlino',
  'Sable Champagne',
  'Sable Cream Champagne',
  'Ivory Champagne',
  ...Object.keys(profile.shadeBias).filter(name => name.startsWith('Silver ')),
];

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Z_Silver = ['n/n'];
  previous.alleleWeights.Z_Silver = { 'n/n': 1 };
  for (const key of addedShadeKeys) {
    delete previous.shadeBias[key];
  }
  return previous;
};

// Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract: the
// words this migration wrote for the colors below are today's seed. New contract: migration 20261223180000 renames them
// later, so this one still writes the older words recorded here.
// Migration ml2mc predates the shade names of Equoria-rm07z: it writes the earlier labels of the first three silver colors,
// and migration 20261221820000 renames them to the seed's light, standard, dark.
const shadesWrittenByMigration = {
  'Silver Bay': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
  'Silver Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Buckskin': { frosted: 0.333, golden: 0.333, burnished: 0.333 },
  'Seal Buckskin': { cream: 0.333, golden: 0.333, burnished: 0.333 },
  'Seal Perlino': { cream: 0.5, peachy: 0.5 },
  'Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Ivory Champagne': { ice: 0.5, peachy: 0.5 },
  'Silver Seal': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
  'Silver Smoky Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Perlino': { cream: 0.5, peachy: 0.5 },
  'Silver Smoky Cream': { 'light cream': 0.5, 'dark cream': 0.5 },
  'Silver Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
  'Silver Classic Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Amber Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
  'Silver Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Ivory Champagne': { ice: 0.5, peachy: 0.5 },
};
const profileAfterMigration = () => ({
  ...profile,
  shadeBias: {
    ...profile.shadeBias,
    ...shadesWrittenByMigration,
  },
});

describe('American Saddlebred silver in the real database (Equoria-ml2mc)', () => {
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

  it('stores silver carriers at 0.5 per cent and the new shade sets', () => {
    const stored = row.breedGeneticProfile;
    expect(stored.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(stored.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise changing this test).
    // Old contract: four even shades, one of them Sealskin. New contract: three.
    // Equoria-2zivy (Q-DESK-810 and 2026-12-22, every shade). Old contract: cream, golden and burnished; Ivory Champagne ice
    // and peachy. New contract: light, standard and dark for both.
    expect(stored.shadeBias['Seal Buckskin']).toEqual({ light: 0.333, standard: 0.333, dark: 0.333 });
    expect(stored.shadeBias['Ivory Champagne']).toEqual({ light: 0.333, standard: 0.333, dark: 0.333 });
    expect(stored.shadeBias['Silver Bay']).toBeDefined();
    // The six plain Seal Brown shades.
    expect(Object.keys(stored.shadeBias['Seal Brown'])).toHaveLength(6);
    // Old contract: w/w 0.985, W20/w 0.01, W22/w 0.005. New contract (Equoria-3kb0q, Q-DESK-760): no new horse starts with
    // W22, because no horse of the breed is typed with it; its share goes back to w/w.
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(stored.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.99, 'W20/w': 0.009, 'W20/W20': 0.001 });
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
