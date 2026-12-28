/**
 * Which breeds can be brindle, against the real database (Equoria-nmnbp). Owner ruling Q-DESK-1207 B: the American Quarter
 * Horse and the American Paint Horse can, extremely rarely, and the Noriker no longer can (Q-DESK-760). The Quarab follows its
 * parents (Q-DESK-946 C). The database rows equal the seed files, the data-only migration turns older rows into those seeds,
 * and a living carrier keeps its genes and its look.
 * Real database (equoria_test or its private lane), real SQL and services, no mocks. The older rows use made-up weights.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..', '..');
const breedsDir = join(repoRoot, 'backend/data/breeds');
const gene = 'BR1_Brindle1';
const carrierPair = 'br1/n';
const plainOnly = { pairs: ['n/n'], weights: { 'n/n': 1 } };
const rarely = { pairs: ['n/n', carrierPair], weights: { 'n/n': 0.995, [carrierPair]: 0.005 } };
const contract = {
  'American Paint Horse': rarely,
  'American Quarter Horse': rarely,
  'Noriker horse': plainOnly,
  Quarab: rarely,
};
const breedNames = Object.keys(contract);
const brindleBreeds = breedNames.filter(name => contract[name] === rarely);
const migrationPath = join(
  repoRoot,
  'packages/database/prisma/migrations/20261228120000_breed_gene_moves_to_its_breeds/migration.sql',
);
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error.
const migrationFile = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
// The file wraps itself in BEGIN/COMMIT; the tests already run it inside a transaction.
const migrationSql = migrationFile.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '');
const checkPath = join(
  repoRoot,
  'packages/database/prisma/migrations/20261228150000_breed_gene_move_is_complete/migration.sql',
);
const checkSql = existsSync(checkPath) ? readFileSync(checkPath, 'utf8') : 'SELECT 1;';
const copyOf = value => JSON.parse(JSON.stringify(value));
const readSeed = file => parseBreedSourceFile(readFileSync(join(breedsDir, file), 'utf8'), file);
const seeds = new Map(breedNames.map(name => [name, readSeed(`${name}.txt`)]));

// A row from before the ruling: the breed that loses the gene has it (in half of its founders, so a leak cannot hide in the
// draw) and the others do not.
const olderProfile = name => {
  const older = copyOf(seeds.get(name).profile);
  const had = contract[name] === plainOnly;
  older.allowedAlleles[gene] = had ? ['n/n', carrierPair] : ['n/n'];
  older.alleleWeights[gene] = had ? { 'n/n': 0.5, [carrierPair]: 0.5 } : { 'n/n': 1 };
  return older;
};
const countCarriers = pairs => pairs.filter(pair => pair !== 'n/n').length;
const founders = (profile, count, seed) => {
  const rng = seededRng(seed);
  return Array.from({ length: count }, () => generateGenotype(profile, rng)[gene]);
};
/** 1,000 foals, in this breed, of two carriers. */
const foalsOfCarriers = (profile, seed) => {
  const rng = seededRng(seed);
  const [sire, dam] = [1, 2].map(() => ({ ...generateGenotype(profile, rng), [gene]: carrierPair }));
  const before = copyOf({ sire, dam });
  const pairs = Array.from({ length: 1000 }, () => inheritColorGenotype(sire, dam, profile, rng)[gene]);
  expect({ sire, dam }).toEqual(before);
  return pairs;
};

class RollBack extends Error {}

describe('the breeds that can be brindle, in the real database (Equoria-nmnbp)', () => {
  const rows = new Map();

  beforeAll(async () => {
    const found = await prisma.breed.findMany({
      where: { name: { in: breedNames } },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    found.forEach(row => rows.set(row.name, row));
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('is exactly three breeds of all the seed files', () => {
    const allowing = readdirSync(breedsDir)
      .filter(file => file.endsWith('.txt'))
      .map(readSeed)
      .filter(({ profile }) => (profile.allowedAlleles?.[gene] ?? ['n/n']).some(pair => pair !== 'n/n'))
      .map(({ name }) => name);
    expect(allowing.sort()).toEqual(brindleBreeds);
  });

  it.each(breedNames)('%s: the database row is exactly the seed profile and default discipline', name => {
    const { profile, defaultTrait } = seeds.get(name);
    expect(rows.get(name).breedGeneticProfile).toEqual(profile);
    expect(rows.get(name).defaultTrait).toBe(defaultTrait);
  });

  it.each(breedNames)('%s: allows and weighs the gene as ruled', name => {
    const { allowedAlleles, alleleWeights } = rows.get(name).breedGeneticProfile;
    expect(allowedAlleles[gene]).toEqual(contract[name].pairs);
    expect(alleleWeights[gene]).toEqual(contract[name].weights);
  });

  it.each(brindleBreeds)('%s: about 200 of 40,000 new horses carry the gene (4.2 sampling deviations)', name => {
    const carriers = countCarriers(founders(rows.get(name).breedGeneticProfile, 40000, 7604));
    expect(Math.abs(carriers - 200)).toBeLessThan(4.2 * Math.sqrt(40000 * 0.005 * 0.995));
  });

  it('Noriker horse: none of 20,000 new horses carries it, while the older row gives it to about half', () => {
    expect(countCarriers(founders(rows.get('Noriker horse').breedGeneticProfile, 20000, 7601))).toBe(0);
    const older = countCarriers(founders(olderProfile('Noriker horse'), 20000, 7601));
    expect(older).toBeGreaterThan(9500);
    expect(older).toBeLessThan(10500);
  });

  it('lets a foal of carriers inherit it in the three breeds and never in the Noriker', () => {
    for (const name of brindleBreeds) {
      const carriers = countCarriers(foalsOfCarriers(rows.get(name).breedGeneticProfile, 7602));
      expect([name, carriers > 0]).toEqual([name, true]);
    }
    expect(countCarriers(foalsOfCarriers(rows.get('Noriker horse').breedGeneticProfile, 7602))).toBe(0);
    expect(countCarriers(foalsOfCarriers(olderProfile('Noriker horse'), 7602))).toBeGreaterThan(0);
  });

  it('turns the older rows into the seeds, twice over, and changes no living carrier and no other breed', async () => {
    const noriker = rows.get('Noriker horse');
    const colorGenotype = {
      ...generateGenotype(noriker.breedGeneticProfile, seededRng(7603)),
      [gene]: carrierPair,
    };
    const phenotype = calculatePhenotype(colorGenotype);
    expect(phenotype.isBrindle).toBe(true);
    const otherBreeds = tx =>
      tx.$queryRaw`SELECT count(*)::int AS "count",
          md5(string_agg("id" || "breedGeneticProfile"::text, ',' ORDER BY "id")) AS "sum"
        FROM "breeds" WHERE NOT ("name" = ANY(${breedNames}))`;

    // Real tables, undone at the end: the rows, the horse and the migration all go back.
    await expect(
      prisma.$transaction(
        async tx => {
          for (const { id, name } of rows.values()) {
            await tx.breed.update({ where: { id }, data: { breedGeneticProfile: olderProfile(name) } });
          }
          const { id } = await createTestHorse(tx, {
            name: 'nmnbp carrier',
            sex: 'Mare',
            dateOfBirth: new Date('2020-01-01'),
            breedId: noriker.id,
            colorGenotype,
            phenotype,
          });
          const horseBefore = await tx.horse.findUnique({ where: { id } });
          const othersBefore = await otherBreeds(tx);
          expect(othersBefore[0].count).toBeGreaterThan(400);
          for (let pass = 0; pass < 2; pass++) {
            const changed = await tx.$executeRawUnsafe(migrationSql);
            expect(changed).toBe(pass === 0 ? 4 : 0);
            for (const row of rows.values()) {
              const stored = await tx.breed.findUnique({ where: { id: row.id } });
              expect(stored.breedGeneticProfile).toEqual(seeds.get(row.name).profile);
            }
          }
          expect(await tx.horse.findUnique({ where: { id } })).toEqual(horseBefore);
          expect(horseBefore.colorGenotype[gene]).toBe(carrierPair);
          expect(horseBefore.phenotype).toMatchObject({ isBrindle: true, colorName: phenotype.colorName });
          expect(await otherBreeds(tx)).toEqual(othersBefore);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it.each(breedNames)(
    '%s: the move leaves a row without a proper profile alone, and the check after it stops the deploy',
    async name => {
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
        await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, ${name}, NULL), (2, ${name}, 'null'::jsonb), (3, ${name}, '[]'::jsonb),
        (4, ${name}, '{}'::jsonb), (5, ${name}, '{"alleleWeights":{}}'::jsonb),
        (6, ${name}, '{"allowedAlleles":{},"alleleWeights":[]}'::jsonb)`;
        expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
        await tx.$executeRaw`SAVEPOINT "beforeCheck"`;
        await expect(tx.$executeRawUnsafe(checkSql)).rejects.toMatchObject({
          message: expect.stringContaining(`${name}: `),
        });
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeCheck"`;
      });
    },
  );
});
