/** Thoroughbred seed parity and real pre-audit SQL replay (Equoria-6k2jc). */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';

const file = new URL('../../../data/breeds/Thoroughbred.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Thoroughbred.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261216130000_thoroughbred_founder_white/migration.sql',
  import.meta.url,
);
const sql = readFileSync(migration, 'utf8');
const oldWhite = { 'w/w': 0.999, 'W3/w': 0.001 };
const oldProfile = { ...profile, alleleWeights: { ...profile.alleleWeights, W_DominantWhite: oldWhite } };

describe('Thoroughbred starter correction (Equoria-6k2jc)', () => {
  it('has the full seed in the database and draws no dominant white at either boundary', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Thoroughbred' } });
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.breedGeneticProfile).toEqual(profile);
    for (const roll of [0, 0.99999]) {
      expect(generateGenotype(row.breedGeneticProfile, () => roll).W_DominantWhite).toBe('w/w');
    }
  });

  it('replays twice on the old row without changing an existing carrier or its coat', async () => {
    // A fresh database is reseeded after migrations, so verify the upgrade independently.
    const rollback = new Error('rollbackThoroughbredFixture');
    await expect(
      prisma.$transaction(async tx => {
        const { id } = await tx.breed.update({ where: { name }, data: { breedGeneticProfile: oldProfile } });
        const genotype = generateGenotype(oldProfile, () => 0.99999);
        expect(genotype.W_DominantWhite).toBe('W3/w');
        const carrier = await createTestHorse(tx, {
          name: 'thoroughbredWhiteCarrier',
          breedId: id,
          dateOfBirth: new Date('2022-01-01'),
          sex: 'Mare',
          colorGenotype: genotype,
          phenotype: calculateBreedPhenotype(genotype, oldProfile),
        });
        expect(carrier.phenotype.isWhite).toBe(true);
        for (let pass = 0; pass < 2; pass++) {
          expect(await tx.$executeRawUnsafe(sql)).toBe(pass === 0 ? 1 : 0);
          const updated = await tx.breed.findUniqueOrThrow({ where: { id } });
          expect(updated.breedGeneticProfile).toEqual(profile);
          expect(updated.defaultTrait).toBe(defaultTrait);
          expect(await tx.horse.findUniqueOrThrow({ where: { id: carrier.id } })).toEqual(carrier);
        }
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null }],
    ['populated', { alleleWeights: { E_Extension: { 'E/E': 1 }, W_DominantWhite: oldWhite } }],
  ])('preserves unrelated data with %s weights and skips other breeds', async (_, weights) => {
    const before = { allowedAlleles: profile.allowedAlleles, customSetting: true, ...weights };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(before)}::jsonb), ('otherBreed', ${JSON.stringify(oldProfile)}::jsonb)`;
      await tx.$executeRawUnsafe(sql);
      const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
      expect(rows).toEqual([
        {
          name,
          breedGeneticProfile: {
            ...before,
            alleleWeights: { ...weights.alleleWeights, W_DominantWhite: { 'w/w': 1 } },
          },
        },
        { name: 'otherBreed', breedGeneticProfile: oldProfile },
      ]);
    });
  });

  it('leaves missing and non-object profiles unchanged', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(sql)).toBe(0);
    });
  });
});
