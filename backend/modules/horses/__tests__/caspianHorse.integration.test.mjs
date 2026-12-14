/** Caspian horse profile parity and the Sabino 1 founder correction (Equoria-5i1ok). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Caspian horse.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Caspian horse.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261216190000_caspian_horse_sabino1_founders/migration.sql',
  import.meta.url,
);

describe('Caspian horse founder profile (Equoria-5i1ok)', () => {
  it('loads the corrected seed from the database', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Caspian horse' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.breedGeneticProfile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.99, 'SB1/n': 0.01 });
  });

  it('replays the migration twice on the pre-audit profile and leaves other rows alone', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.allowedAlleles.SB1_Sabino1 = ['n/n'];
    previous.alleleWeights.SB1_Sabino1 = { 'n/n': 1.0 };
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

  it('leaves non-object and incomplete profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '{}'::jsonb),
        (${name}, '{"allowedAlleles":{}}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'))).toBe(0);
    });
  });
});
