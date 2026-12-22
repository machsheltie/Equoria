/**
 * Ostfriesen against the real database (Equoria-br6eq, Q-DESK-965 A): one breed data set. The database row is the seed file;
 * migration 20261222570000 turns the prior row into the seed, run twice, and never touches a horse.
 * Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Ostfriesen';
const migrationSql = readFileSync(
  join(here, '../../../../packages/database/prisma/migrations/20261222570000_ostfriesen_roan_out/migration.sql'),
  'utf8',
);
// The migration carries its own BEGIN/COMMIT; inside the test transaction only the UPDATE is replayed.
const updateSql = migrationSql.slice(migrationSql.indexOf('UPDATE'), migrationSql.indexOf('COMMIT;'));
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '../../../data/breeds/Ostfriesen.txt'), 'utf8'),
  'Ostfriesen.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 0.97, 'Rn/rn': 0.03 };
  return previous;
};

describe('Ostfriesen in the real database (Equoria-br6eq)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the database row is the seed file: same profile, same default discipline, no roan founders', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.breedGeneticProfile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1, 'Rn/rn': 0 });
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows and horses alone', async () => {
    expect(migrationSql).not.toMatch(/"horses"/i);
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', ${JSON.stringify(priorProfile())}::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(updateSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: priorProfile() },
        ]);
      }
    });
  });

  it('leaves a row with no usable profile or weights untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, '[]'::jsonb), (${breedName}, '{}'::jsonb), (${breedName}, '{"alleleWeights": null}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(updateSql)).toBe(0);
    });
  });
});
