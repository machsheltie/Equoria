/**
 * Sabino 1 taken out of the Arabian (Equoria-jik0u; owner ruling Q-DESK-760: a breed has only the colors the pure breed has.
 * Two studies tested 366 Arabians between them, overlap unknown, and none had it).
 *
 * Old contract, typed here: the breed allows SB1/n and gives it to some new Arabians. New contract: neither. The migration
 * turns the old row into the seed row, changing those two entries only; writes nothing the second time; touches no other breed
 * and no horse (a living carrier keeps its genes and its look); and stops with nothing written when the row cannot take the
 * change. A carrier's Arabian foal no longer has the gene; its Quarab foal still can, as the Quarter Horse has it (Q-DESK-946).
 * Real SQL in the real database, no mocks. Everything is rolled back.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const breedName = 'Arabian';
const migrationFile = new URL(
  '../../../../packages/database/prisma/migrations/20270103120000_arabian_no_sabino1/migration.sql',
  import.meta.url,
);
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error.
const sql = existsSync(migrationFile) ? readFileSync(migrationFile, 'utf8') : 'SELECT 1;';

const seed = readBreed(breedName).profile;
const oldProfile = {
  ...seed,
  allowedAlleles: { ...seed.allowedAlleles, SB1_Sabino1: ['n/n', 'SB1/n'] },
  alleleWeights: { ...seed.alleleWeights, SB1_Sabino1: { 'n/n': 0.984, 'SB1/n': 0.016 } },
};

class Rollback extends Error {}
const undone = work =>
  expect(
    prisma.$transaction(
      async tx => {
        await work(tx);
        throw new Rollback();
      },
      { timeout: 60000 },
    ),
  ).rejects.toThrow(Rollback);

/** The other rows and where each sits: a row that is written again, even with the same values, moves. */
const otherBreeds = tx =>
  tx.$queryRaw`SELECT count(*)::int AS "count",
      md5(string_agg("id" || "ctid"::text || "breedGeneticProfile"::text, ',' ORDER BY "id")) AS "sum"
    FROM "breeds" WHERE "name" <> ${breedName}`;
const placeOf = (tx, id) => tx.$queryRaw`SELECT "ctid"::text AS "at" FROM "breeds" WHERE "id" = ${id}`;
const createTable = tx =>
  tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;

/** Two Arabians with one copy each, as the old breed row could roll them. */
const carrier = rng => ({ ...generateGenotype(seed, rng), W_DominantWhite: 'w/w', SB1_Sabino1: 'SB1/n' });

afterAll(() => prisma.$disconnect());

describe('Sabino 1 taken out of the Arabian (Equoria-jik0u)', () => {
  it('the seed file and the database row hold no Sabino 1', async () => {
    expect(seed.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(seed.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
    expect(row.breedGeneticProfile).toEqual(seed);
  });

  it('turns the old row into the seed; a second run writes nothing; a living carrier and every other breed stay as they are', async () => {
    const { id: breedId } = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
    const colorGenotype = carrier(seededRng(20270103));
    await undone(async tx => {
      await tx.breed.update({ where: { id: breedId }, data: { breedGeneticProfile: oldProfile } });
      const { id } = await createTestHorse(tx, {
        name: 'TestFixture-jik0u-carrier',
        sex: 'Mare',
        dateOfBirth: new Date('2020-01-01'),
        breedId,
        colorGenotype,
        phenotype: calculatePhenotype(colorGenotype),
      });
      const before = await tx.breed.findUnique({ where: { id: breedId } });
      expect(before.breedGeneticProfile).toEqual(oldProfile);
      const horse = await tx.horse.findUnique({ where: { id } });
      expect(horse.colorGenotype.SB1_Sabino1).toBe('SB1/n');
      expect(horse.phenotype.hasSabino).toBe(true);
      const others = await otherBreeds(tx);
      expect(others[0].count).toBeGreaterThan(400);

      await tx.$executeRawUnsafe(sql);
      expect(await tx.breed.findUnique({ where: { id: breedId } })).toEqual({
        ...before,
        breedGeneticProfile: seed,
      });
      const place = await placeOf(tx, breedId);
      await tx.$executeRawUnsafe(sql);
      expect(await placeOf(tx, breedId)).toEqual(place);
      expect(await tx.horse.findUnique({ where: { id } })).toEqual(horse);
      expect(await otherBreeds(tx)).toEqual(others);
    });
  }, 90000);

  it('writes the two Sabino 1 entries only: every other entry of the row stays as it was', async () => {
    const ownEntries = {
      ...oldProfile,
      alleleWeights: { ...oldProfile.alleleWeights, G_Gray: { 'g/g': 1 } },
      notFromTheSeed: 'kept',
    };
    await undone(async tx => {
      await createTable(tx);
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (1, ${breedName}, ${JSON.stringify(ownEntries)}::jsonb),
        (2, 'Quarab', ${JSON.stringify(oldProfile)}::jsonb)`;
      await tx.$executeRawUnsafe(sql);
      expect(await tx.$queryRaw`SELECT "name", "breedGeneticProfile" FROM "breeds" ORDER BY "id"`).toEqual([
        {
          name: breedName,
          breedGeneticProfile: {
            ...ownEntries,
            allowedAlleles: { ...ownEntries.allowedAlleles, SB1_Sabino1: ['n/n'] },
            alleleWeights: { ...ownEntries.alleleWeights, SB1_Sabino1: { 'n/n': 1 } },
          },
        },
        { name: 'Quarab', breedGeneticProfile: oldProfile },
      ]);
    });
  });

  it('passes over a breed that is not there yet: the seed load brings it with the right values', async () => {
    await undone(async tx => {
      await createTable(tx);
      await tx.$executeRawUnsafe(sql);
      expect(await tx.$queryRaw`SELECT * FROM "breeds"`).toEqual([]);
    });
  });

  it.each([
    ['no profile', null],
    ['a list', []],
    ['a text', 'legacy'],
    ['no sections', {}],
    ['one section', { allowedAlleles: oldProfile.allowedAlleles }],
  ])('stops and names the breed when its row holds %s', async (_label, profile) => {
    // Read from the error itself: Jest's toThrow does not take the database client's error class for an Error.
    const stopped = await prisma
      .$transaction(async tx => {
        await createTable(tx);
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (1, ${breedName}, ${JSON.stringify(profile)}::jsonb)`;
        await tx.$executeRawUnsafe(sql);
      })
      .then(
        () => 'the migration ran',
        error => error.message,
      );
    expect(stopped).toContain(`cannot take the change: ${breedName}`);
  });

  it('gives an Arabian foal of two carriers no copy, and leaves the parents as they were (1000 foals)', () => {
    const rng = seededRng(20270104);
    const sire = carrier(rng);
    const dam = carrier(rng);
    const before = JSON.stringify([sire, dam]);
    const met = new Set();
    for (let i = 0; i < 1000; i++) {
      met.add(inheritColorGenotype(sire, dam, seed, rng).SB1_Sabino1);
    }
    expect([...met]).toEqual(['n/n']);
    expect(JSON.stringify([sire, dam])).toBe(before);
  });

  it('still lets a Quarab foal of a carrier have it (1000 foals)', () => {
    const rng = seededRng(20270105);
    const sire = carrier(rng);
    const dam = { ...carrier(rng), SB1_Sabino1: 'n/n' };
    const quarab = readBreed('Quarab').profile;
    let carriers = 0;
    for (let i = 0; i < 1000; i++) {
      if (inheritColorGenotype(sire, dam, quarab, rng).SB1_Sabino1 === 'SB1/n') {
        carriers++;
      }
    }
    // Half of the foals take the sire's copy; the bounds are far outside the sampling spread.
    expect(carriers).toBeGreaterThan(400);
    expect(carriers).toBeLessThan(600);
  });
});
