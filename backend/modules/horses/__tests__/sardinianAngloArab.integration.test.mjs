/**
 * Sardinian Anglo-Arab Black, one small step lower (Equoria-u2fyk, Q-DESK-682 B). Real database (equoria_test or its private
 * lane), real migration SQL, no mocks.
 *
 * Old contract (seed on master): A_Agouti a/a 0.20, A/a 0.36, A/A 0.224, A/At 0.112, At/At 0.014, At/a 0.09; E_Extension e/e
 * 0.30, E/e 0.42, E/E 0.28; Grey G/g 0.15. Black before Grey = 0.70 x 0.20 = 14 points of the starting horses.
 * New ruling (the Sardinian government standard and MASAF name Bay, Chestnut and less frequent Grey, no Black): Black falls
 * one step, 14 -> 9.1 points (a/a 0.20 -> 0.13). The 0.07 goes to the A/a pool and keeps the ruled 0.8 : 0.2 split of
 * Q-DESK-672 (A/a 0.36 -> 0.416, At/a 0.09 -> 0.104). Nothing else moves.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Sardinian Anglo-Arab';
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
    '20261221500000_sardinian_anglo_arab_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Sardinian Anglo-Arab.txt'), 'utf8'),
  'Sardinian Anglo-Arab.txt',
);

const oldAgouti = { 'a/a': 0.2, 'A/a': 0.36, 'A/A': 0.224, 'A/At': 0.112, 'At/At': 0.014, 'At/a': 0.09 };
const newAgouti = {
  'a/a': 0.13,
  'A/a': 0.4118,
  'A/A': 0.2218,
  'A/At': 0.112,
  'At/At': 0.014,
  'At/a': 0.104,
  'A+/A': 0.0022,
  'A+/a': 0.0042,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = { ...oldAgouti };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.13, 'A/a': 0.416, 'A/A': 0.224, 'A/At': 0.112, 'At/At': 0.014, 'At/a': 0.104 },
  },
};

describe('Sardinian Anglo-Arab Black step (Equoria-u2fyk)', () => {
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

  it('the seed and the database row carry the stepped agouti weights and equal each other', () => {
    for (const p of [profile, row.breedGeneticProfile]) {
      expect(p.alleleWeights.A_Agouti).toEqual(newAgouti);
      expect(p.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
      expect(p.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('Black falls one step (at most 5 points), Bay and Seal Brown take it, Chestnut, Grey and the other weights stay', () => {
    const e = profile.alleleWeights.E_Extension;
    // The step itself, before wild bay came out of plain bay.
    const a = replayed.alleleWeights.A_Agouti;
    const ePositive = e['E/e'] + e['E/E'];
    const blackOld = ePositive * oldAgouti['a/a'];
    const blackNew = ePositive * a['a/a'];
    expect(blackOld).toBeCloseTo(0.14, 12);
    expect(blackNew).toBeCloseTo(0.091, 12);
    expect(blackOld - blackNew).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(blackOld - blackNew).toBeGreaterThan(0);
    // Bay and Seal Brown (E-positive) each rise by less than the 5-point cap.
    expect(ePositive * (a['A/a'] - oldAgouti['A/a'])).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(ePositive * (a['At/a'] - oldAgouti['At/a'])).toBeLessThanOrEqual(0.05 + 1e-12);
    // Only a/a, A/a and At/a move; A/a and At/a together take exactly what a/a gave up, at the ruled 0.8 : 0.2.
    const gained = a['A/a'] - oldAgouti['A/a'] + (a['At/a'] - oldAgouti['At/a']);
    expect(gained).toBeCloseTo(oldAgouti['a/a'] - a['a/a'], 12);
    expect(a['A/a'] / (a['A/a'] + a['At/a'])).toBeCloseTo(0.8, 12);
    expect(a['At/a'] / (a['A/a'] + a['At/a'])).toBeCloseTo(0.2, 12);
    for (const key of ['A/A', 'A/At', 'At/At']) {
      expect(a[key]).toBe(oldAgouti[key]);
    }
    expect(Object.values(a).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 12);
    expect(e['e/e']).toBe(0.3);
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
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null }],
  ])('keeps unrelated profile data when alleleWeights is %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ A_Agouti: replayed.alleleWeights.A_Agouti });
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
