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

// Migration ml2mc predates the shade names of Equoria-rm07z: it writes the earlier labels of these three silver colors,
// and migration 20261221820000 renames them to the seed's light, standard, dark.
const shadesWrittenByMigration = {
  'Silver Bay': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
  'Silver Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Buckskin': { frosted: 0.333, golden: 0.333, burnished: 0.333 },
};
const profileAfterMigration = () => ({
  ...profile,
  shadeBias: {
    ...profile.shadeBias,
    ...shadesWrittenByMigration,
    // Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Sealskin joined later.
    'Seal Buckskin': { cream: 0.333, golden: 0.333, burnished: 0.333 },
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
    expect(stored.shadeBias['Seal Buckskin']).toEqual({
      cream: 0.25,
      golden: 0.25,
      burnished: 0.25,
      sealskin: 0.25,
    });
    expect(stored.shadeBias['Ivory Champagne']).toEqual({ ice: 0.5, peachy: 0.5 });
    expect(stored.shadeBias['Silver Bay']).toBeDefined();
    // The six plain Seal Brown shades (Sealskin is a Seal Buckskin shade since Equoria-j6cg4) and W20 is as it was.
    expect(Object.keys(stored.shadeBias['Seal Brown'])).toHaveLength(6);
    // Old contract: w/w 0.985, W20/w 0.01, W22/w 0.005. New contract (Equoria-3kb0q, Q-DESK-760): no new horse starts with
    // W22, because no horse of the breed is typed with it; its share goes back to w/w.
    expect(stored.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.99, 'W20/w': 0.01 });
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
