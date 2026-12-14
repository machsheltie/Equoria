/** Altai leopard step migration replay (Equoria-skfch): the real SQL, run twice on the prior settings. */
import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Altai.txt', import.meta.url);
const { name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Altai.txt');
const sql = readFileSync(
  new URL(
    '../../../../packages/database/prisma/migrations/20261217440000_altai_leopard_step/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

afterAll(async () => {
  await prisma.$disconnect();
});

const oldLeopard = { 'lp/lp': 0.55, 'LP/lp': 0.35, 'LP/LP': 0.1 };

describe('Altai leopard step migration (Equoria-skfch)', () => {
  it('loads the stepped seed from the database', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name } });
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('replays twice on the old settings, reaches the seed, and leaves other rows alone', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.LP_LeopardComplex = oldLeopard;
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(previous)}::jsonb),
        ('otherBreed', ${JSON.stringify({ alleleWeights: { LP_LeopardComplex: oldLeopard } })}::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        const changed = await tx.$executeRawUnsafe(sql);
        expect(changed).toBe(pass === 0 ? 1 : 0);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: { alleleWeights: { LP_LeopardComplex: oldLeopard } } },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(sql)).toBe(0);
    });
  });
});
