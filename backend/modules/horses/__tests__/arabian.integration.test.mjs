/** Arabian white-marking gene carrier rates: seed parity and the correction migration (Equoria-8vdqf, Q-DESK-683). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Arabian.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Arabian.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261217270000_arabian_white_gene_carrier_rates/migration.sql',
  import.meta.url,
);

describe('Arabian white-marking gene carrier rates (Equoria-8vdqf)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Arabian');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Arabian' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    // Old contract: Sabino 1 on 15 percent of starters, no W20.
    previous.allowedAlleles.W_DominantWhite = ['w/w', 'W3/w'];
    previous.alleleWeights.W_DominantWhite = { 'w/w': 0.998, 'W3/w': 0.002 };
    previous.alleleWeights.SB1_Sabino1 = { 'n/n': 0.85, 'SB1/n': 0.15 };
    const sql = readFileSync(migration, 'utf8');
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(sql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'))).toBe(0);
    });
  });
});
