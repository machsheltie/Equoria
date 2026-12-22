/**
 * The stale appearance-tendency means fix against the real database (Equoria-r9xfn): the 27 breed rows
 * equal their seeds, and the data-only migration 20261222670000_stale_appearance_tendency_means turns the
 * old means into the new ones, can run again, and touches nothing else.
 * Real database (a private lane or equoria_test), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(
  join(
    here,
    '../../../../packages/database/prisma/migrations/20261222670000_stale_appearance_tendency_means/migration.sql',
  ),
  'utf8',
);

// Each corrected mean: [before, after].
const corrected = {
  Abaga: { bayBlackDistribution: [500, 800], sooty: [448, 0], pangare: [408, 0], flaxen: [372, 0] },
  'American Shetland Pony': { flaxen: [359, 372] },
  'American Walking Pony': { flaxen: [359, 372] },
  'Bosnian Mountain Horse': { bayBlackDistribution: [545, 546] },
  'Camargue horse': { bayBlackDistribution: [500, 559] },
  'Estonian Draft': { bayBlackDistribution: [543, 541] },
  'French Trotter': { bayBlackDistribution: [545, 543] },
  Iomud: { bayBlackDistribution: [544, 545] },
  'Kabarda (Kabardin)': { bayBlackDistribution: [549, 547] },
  'Kalmyk horse': { bayBlackDistribution: [544, 543] },
  'Karachai horse': { bayBlackDistribution: [550, 549] },
  'Kiso horse': { bayBlackDistribution: [536, 533] },
  Kladruber: { bayBlackDistribution: [555, 556] },
  Medimurje: { bayBlackDistribution: [548, 547] },
  'Neapolitan horse': { bayBlackDistribution: [550, 549] },
  'Noma horse': { bayBlackDistribution: [543, 544] },
  'Novoalexandrian Draft': { bayBlackDistribution: [545, 543] },
  Percheron: { bayBlackDistribution: [552, 553] },
  'Russian Don': { bayBlackDistribution: [542, 543] },
  'Russian Heavy Draft': { bayBlackDistribution: [544, 542] },
  'Sardinian Anglo-Arab': { bayBlackDistribution: [541, 539] },
  'Silesian horse': { bayBlackDistribution: [542, 541] },
  'Swiss Warmblood': { bayBlackDistribution: [541, 540] },
  'Tokara horse': { bayBlackDistribution: [551, 549] },
  Tolfetano: { bayBlackDistribution: [545, 546] },
  'Tushetian horse': { bayBlackDistribution: [544, 543] },
  Uzunyayla: { bayBlackDistribution: [552, 551] },
};
const names = Object.keys(corrected);

/** The seed profile with its corrected means set to the before (0) or after (1) value. */
function profileAt(seedProfile, name, index) {
  const profile = JSON.parse(JSON.stringify(seedProfile));
  for (const [trait, values] of Object.entries(corrected[name])) {
    profile.appearanceTendencyMeans[trait] = { value: values[index], status: 'derived' };
  }
  return profile;
}

describe('stale appearance-tendency means in the real database (Equoria-r9xfn)', () => {
  let seedRows;

  beforeAll(async () => {
    seedRows = await loadBreedSourceRows();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('every corrected breed row equals its seed and holds the new means', async () => {
    expect(names).toHaveLength(27);
    const rows = await prisma.breed.findMany({
      where: { name: { in: names } },
      select: { name: true, breedGeneticProfile: true },
    });
    expect(rows).toHaveLength(names.length);
    for (const { name, breedGeneticProfile } of rows) {
      const seed = seedRows.get(name).profile;
      expect([name, breedGeneticProfile]).toEqual([name, seed]);
      expect([name, breedGeneticProfile]).toEqual([name, profileAt(seed, name, 1)]);
    }
  });

  it('turns the old means into the seed means, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      for (const name of names) {
        const before = JSON.stringify(profileAt(seedRows.get(name).profile, name, 0));
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${before}::jsonb)`;
      }
      const other = seedRows.get('Exmoor pony').profile;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES ('Exmoor pony', ${JSON.stringify(other)}::jsonb)`;

      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(names.length);
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);

      const rows = await tx.$queryRaw`SELECT * FROM "breeds"`;
      expect(rows).toHaveLength(names.length + 1);
      for (const { name, breedGeneticProfile } of rows) {
        expect([name, breedGeneticProfile]).toEqual([name, seedRows.get(name).profile]);
      }
    });
  });

  it('leaves a profile without a means object untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        ('Iomud', NULL), ('Iomud', 'null'::jsonb), ('Iomud', '[]'::jsonb), ('Iomud', '{}'::jsonb),
        ('Iomud', '{"appearanceTendencyMeans":null}'::jsonb), ('Iomud', '{"appearanceTendencyMeans":[]}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });
});
