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
// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: the means above are
// today's. New contract: wild bay came out of plain bay in these breeds, which lowers the mean again.
// Equoria-6rvlc (Q-DESK-682 B and 692 A; authorises changing this test): Bosnian Mountain Horse 544 -> 545, because
// batch 7a gave it more black. Equoria-2b6fq (the same rulings): 545 -> 546, one more small step to black.
// Equoria-dklvd.4 (Q-DESK-1318 and 682 B; authorises changing this test): Percheron 551 -> 554, one more step to black.
// appearanceTendencyMeansMatchRule.test.mjs checks every breed file's mean against the rule.
const wildBayMeans = {
  'Bosnian Mountain Horse': 546,
  'Camargue horse': 557,
  'Estonian Draft': 538,
  'French Trotter': 541,
  Iomud: 543,
  'Kabarda (Kabardin)': 545,
  'Kalmyk horse': 541,
  'Karachai horse': 547,
  'Kiso horse': 531,
  Kladruber: 554,
  Medimurje: 545,
  'Neapolitan horse': 547,
  'Noma horse': 541,
  'Novoalexandrian Draft': 541,
  Percheron: 554,
  'Russian Don': 540,
  'Russian Heavy Draft': 539,
  'Sardinian Anglo-Arab': 537,
  'Silesian horse': 539,
  'Swiss Warmblood': 537,
  'Tokara horse': 547,
  Tolfetano: 544,
  'Tushetian horse': 541,
  Uzunyayla: 548,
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
      const today = profileAt(seed, name, 1);
      if (Object.hasOwn(wildBayMeans, name)) {
        today.appearanceTendencyMeans.bayBlackDistribution.value = wildBayMeans[name];
      }
      expect([name, breedGeneticProfile]).toEqual([name, today]);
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
        expect([name, breedGeneticProfile]).toEqual([
          name,
          names.includes(name) ? profileAt(seedRows.get(name).profile, name, 1) : seedRows.get(name).profile,
        ]);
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
