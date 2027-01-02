/**
 * The white pattern genes of 20 breeds in the real database (Equoria-0nmvf; owner rulings Q-DESK-969 A and Q-DESK-681 A;
 * old and new contract in breedWhitePatternsContract.mjs). The rows equal the seed files, and the data-only migration turns
 * the rows from before the rulings into those seeds, once, without touching another gene, another breed or a horse.
 * Real database (equoria_test or its private lane) and real SQL, no mocks.
 *
 * Equoria-5faem (Q-DESK-681 A; authorises this change). Old contract: this migration leaves today's breed files. New
 * contract: a later migration gives one of the 20 breeds one more gene, so this one leaves the `after` of part one. For the
 * other 19 breeds that is still the seed file.
 *
 * Equoria-bbxnj (Q-DESK-969 A; authorises this change). Old contract: one of the 20 breeds has a newer gene. New contract:
 * two have, because part three gives the Thoroughbred two more; the other 18 still end at the seed.
 *
 * Equoria-dklvd.4 (chat-1230-no-foal-only-colors; authorises this change). Old contract: two of the 20 breeds are past part one.
 * New contract: three are, because the Percheron also sells two copies of W20; the other 17 still end at the seed.
 *
 * Equoria-dklvd.1 (chat-1230-no-foal-only-colors; authorises this change). Old contract: three of the 20 breeds are past part one.
 * New contract: 19 are, because 18 breeds more sell two copies of W20; only the Menorquín horse still ends at the seed.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { whitePatternBreeds, whitePatternContract, whitePatternSeedState } from './breedWhitePatternsContract.mjs';

const migrationFile = new URL(
  '../../../../packages/database/prisma/migrations/20261228140000_breed_white_patterns_part_one/migration.sql',
  import.meta.url,
);
// The file wraps itself in BEGIN/COMMIT; the tests already run it inside a transaction.
const migrationSql = readFileSync(migrationFile, 'utf8')
  .replace(/^BEGIN;$/m, '')
  .replace(/^COMMIT;$/m, '');
const copyOf = value => JSON.parse(JSON.stringify(value));
const seeds = new Map(whitePatternBreeds.map(name => [name, readBreed(name)]));

/** The breed's profile with its ruled genes as they were before part one, as part one leaves them, or as the seed has them. */
const profileAt = (name, moment, base = seeds.get(name).profile) => {
  const profile = copyOf(base);
  for (const [locus, contract] of Object.entries(whitePatternContract[name])) {
    const { pairs, weights } = moment === 'seed' ? whitePatternSeedState(name, locus) : contract[moment];
    profile.allowedAlleles[locus] = copyOf(pairs);
    profile.alleleWeights[locus] = copyOf(weights);
  }
  return profile;
};

class RollBack extends Error {}

describe('the white pattern genes of 20 breeds, in the real database (Equoria-0nmvf)', () => {
  const rows = new Map();

  beforeAll(async () => {
    const found = await prisma.breed.findMany({
      where: { name: { in: whitePatternBreeds } },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    found.forEach(row => rows.set(row.name, row));
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each(whitePatternBreeds)('%s: the database row is exactly the seed, with the genes as ruled', name => {
    const { profile, defaultTrait } = seeds.get(name);
    expect(rows.get(name).breedGeneticProfile).toEqual(profile);
    expect(rows.get(name).breedGeneticProfile).toEqual(profileAt(name, 'seed'));
    expect(rows.get(name).defaultTrait).toBe(defaultTrait);
  });

  it('19 of the 20 breeds have a newer state; only for the Menorquín horse this migration still ends at the seed', () => {
    const newer = whitePatternBreeds.filter(
      name => JSON.stringify(profileAt(name, 'after')) !== JSON.stringify(profileAt(name, 'seed')),
    );
    expect(newer).toHaveLength(19);
    expect(whitePatternBreeds.filter(name => !newer.includes(name))).toEqual(['Menorquín horse']);
  });

  it('turns the older rows into the ruled ones, changes nothing the second time, and no horse or other breed ever', async () => {
    const thoroughbred = rows.get('Thoroughbred');
    const colorGenotype = {
      ...generateGenotype(thoroughbred.breedGeneticProfile, seededRng(20281420)),
      W_DominantWhite: 'W3/w',
    };
    const phenotype = calculatePhenotype(colorGenotype);
    expect(phenotype.isWhite).toBe(true);
    const otherBreeds = tx =>
      tx.$queryRaw`SELECT count(*)::int AS "count",
          md5(string_agg("id" || "breedGeneticProfile"::text, ',' ORDER BY "id")) AS "sum"
        FROM "breeds" WHERE NOT ("name" = ANY(${whitePatternBreeds}))`;

    // Real tables, undone at the end: the rows, the horse and the migration all go back.
    await expect(
      prisma.$transaction(
        async tx => {
          for (const { id, name } of rows.values()) {
            await tx.breed.update({ where: { id }, data: { breedGeneticProfile: profileAt(name, 'before') } });
          }
          const { id } = await createTestHorse(tx, {
            name: '0nmvf carrier',
            sex: 'Mare',
            dateOfBirth: new Date('2020-01-01'),
            breedId: thoroughbred.id,
            colorGenotype,
            phenotype,
          });
          const horseBefore = await tx.horse.findUnique({ where: { id } });
          const othersBefore = await otherBreeds(tx);
          expect(othersBefore[0].count).toBeGreaterThan(400);
          for (let pass = 0; pass < 2; pass++) {
            expect(await tx.$executeRawUnsafe(migrationSql)).toBe(pass === 0 ? 20 : 0);
            for (const row of rows.values()) {
              const stored = await tx.breed.findUnique({ where: { id: row.id } });
              expect(stored.breedGeneticProfile).toEqual(profileAt(row.name, 'after'));
              expect(stored.defaultTrait).toBe(row.defaultTrait);
            }
          }
          expect(await tx.horse.findUnique({ where: { id } })).toEqual(horseBefore);
          expect(horseBefore.colorGenotype.W_DominantWhite).toBe('W3/w');
          expect(await otherBreeds(tx)).toEqual(othersBefore);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('writes only the ruled genes and keeps everything else a row holds', async () => {
    const custom = {
      customSetting: true,
      allowedAlleles: { W_DominantWhite: ['w/w'], TO_Tobiano: ['to/to', 'TO/TO'], xOther: ['x/x'] },
      alleleWeights: {
        W_DominantWhite: { 'w/w': 1 },
        TO_Tobiano: { 'to/to': 0.4, 'TO/TO': 0.6 },
        xOther: { 'x/x': 1 },
      },
    };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      for (const name of [...whitePatternBreeds, 'otherBreed']) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${JSON.stringify(custom)}::jsonb)`;
      }
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(20);
      const stored = await tx.$queryRaw`SELECT * FROM "breeds"`;
      expect(stored).toHaveLength(21);
      for (const { name, breedGeneticProfile } of stored) {
        const expected = name === 'otherBreed' ? custom : profileAt(name, 'after', custom);
        expect([name, breedGeneticProfile]).toEqual([name, expected]);
      }
    });
  });

  // The migration that follows stops the deploy for such a row: breedRuledGenesCheck.integration.test.mjs.
  it('leaves a row without a proper profile alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      for (const name of whitePatternBreeds) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES
          (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '{}'::jsonb),
          (${name}, '{"alleleWeights":{}}'::jsonb), (${name}, '{"allowedAlleles":{},"alleleWeights":[]}'::jsonb)`;
      }
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });
});
