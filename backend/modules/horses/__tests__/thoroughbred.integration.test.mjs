/**
 * Thoroughbred seed parity and real pre-audit SQL replay (Equoria-6k2jc).
 *
 * W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test). Old contract: the row
 * draws w/w at any roll, and this migration ends at the seed. New contract: W20/w at a high roll (1 founder in 200, not a
 * white horse), and this migration ends at the row it was written for; the later one, tested in
 * breedWhitePatterns.integration.test.mjs, brings that row to the seed.
 *
 * W5, W22 and frame (Equoria-bbxnj, Q-DESK-969 A, 2026-12-29; authorises changing this test). Old contract: no roll gives a
 * white horse. New contract: the highest rolls give W5/w and W22/w, which are white horses; W3 still never comes.
 *
 * Two copies of W20 (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this
 * test). Old contract: W20/w 0.005, and no roll gives two copies. New contract: W20/w 0.004, and the very highest roll gives
 * W20/W20, which is not a white horse either.
 */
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
// The row before and after this migration, written out here: a later migration moved the seed on.
const rowWith = whiteWeights => ({
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, W_DominantWhite: ['w/w', 'W3/w'] },
  alleleWeights: { ...profile.alleleWeights, W_DominantWhite: whiteWeights },
});
const oldProfile = rowWith(oldWhite);
const correctedProfile = rowWith({ 'w/w': 1 });

describe('Thoroughbred starter correction (Equoria-6k2jc)', () => {
  it('has the full seed in the database and draws W20, W5 and W22 only at the highest rolls', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Thoroughbred' } });
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.breedGeneticProfile).toEqual(profile);
    for (const [roll, whitePair, isWhite] of [
      [0, 'w/w', false],
      // The database keeps short keys first, so W5/w comes before W20/w here; each keeps its own share.
      // The longest key, W20/W20, comes last.
      [0.98999, 'W5/w', true],
      [0.99399, 'W20/w', false],
      [0.99899, 'W22/w', true],
      [0.99999, 'W20/W20', false],
    ]) {
      const genotype = generateGenotype(row.breedGeneticProfile, () => roll);
      expect(genotype.W_DominantWhite).toBe(whitePair);
      expect(calculateBreedPhenotype(genotype, row.breedGeneticProfile, () => roll).isWhite).toBe(isWhite);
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
          expect(updated.breedGeneticProfile).toEqual(correctedProfile);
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
