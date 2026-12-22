/** Hequ horse profile parity and the true dun correction of existing breed rows (Equoria-0bo81). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Hequ horse.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Hequ horse.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261216140000_hequ_horse_true_dun/migration.sql',
  import.meta.url,
);

// The profile before the correction: nd1 and nd2 only, no dun shade maps.
const previousProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.D_Dun = ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'];
  previous.alleleWeights.D_Dun = { 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 };
  delete previous.shadeBias['Bay Dun'];
  delete previous.shadeBias['Red Dun'];
  delete previous.shadeBias.Grulla;
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration gave the dun colors all their shades, so this one leaves one each.
const replayed = {
  ...profile,
  shadeBias: { ...profile.shadeBias, 'Bay Dun': { standard: 1 }, 'Red Dun': { standard: 1 }, Grulla: { standard: 1 } },
};

describe('Hequ horse founder profile (Equoria-0bo81)', () => {
  it('parses the breed name and loads the seed profile from the database', async () => {
    expect(name).toBe('Hequ horse');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the migration twice on the pre-audit profile and leaves other rows alone', async () => {
    const sql = readFileSync(migration, 'utf8');
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(previousProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(sql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, shadeBias: null }],
  ])('preserves unrelated profile data when the maps are %s', async (_, optionalMaps) => {
    const previous = { markingBias: profile.markingBias, ...optionalMaps };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${JSON.stringify(previous)}::jsonb)`;
      await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'));
      const [row] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(row.breedGeneticProfile).toEqual({
        markingBias: profile.markingBias,
        allowedAlleles: { D_Dun: profile.allowedAlleles.D_Dun },
        alleleWeights: { D_Dun: profile.alleleWeights.D_Dun },
        shadeBias: {
          'Bay Dun': replayed.shadeBias['Bay Dun'],
          'Red Dun': replayed.shadeBias['Red Dun'],
          Grulla: replayed.shadeBias.Grulla,
        },
      });
    });
  });

  it.each([
    ['null', 'null'],
    ['an array', '[]'],
    ['a string', '"legacy"'],
  ])('leaves a profile that is %s untouched', async (_, json) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRawUnsafe(`INSERT INTO "breeds" VALUES ('${name}', '${json}'::jsonb)`);
      expect(await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'))).toBe(0);
    });
  });
});
