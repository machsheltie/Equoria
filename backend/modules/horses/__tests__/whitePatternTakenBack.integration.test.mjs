/**
 * The migration that takes frame out of the Arabian again (Equoria-bbxnj; Q-DESK-1301 A, 2026-12-30: no Arabian has it until a
 * named, registered one is found).
 *
 * Old contract, typed here: 1 new Arabian in 200 has one copy. New contract: none. The migration turns the old row into the
 * seed row, writes nothing the second time, touches no other breed and no horse (a living carrier keeps its genes and its
 * look), and stops with nothing written when the row cannot take the change.
 * Real SQL in the real database, no mocks. Everything is rolled back.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const breedName = 'Arabian';
const migrationsDir = new URL('../../../../packages/database/prisma/migrations/', import.meta.url);
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error.
const sqlOf = dir => {
  const file = new URL(`${dir}/migration.sql`, migrationsDir);
  return existsSync(file) ? readFileSync(file, 'utf8') : 'SELECT 1;';
};
const partThree = sqlOf('20261229120000_breed_white_patterns_part_three');
const sql = sqlOf('20261230140000_white_pattern_taken_back');

const seed = readBreed(breedName).profile;
const oldProfile = {
  ...seed,
  allowedAlleles: { ...seed.allowedAlleles, O_FrameOvero: ['n/n', 'O/n'] },
  alleleWeights: { ...seed.alleleWeights, O_FrameOvero: { 'n/n': 0.995, 'O/n': 0.005 } },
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

afterAll(() => prisma.$disconnect());

describe('one white pattern gene taken back (Equoria-bbxnj)', () => {
  it('the seed file and the database row hold no frame', async () => {
    expect(seed.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(seed.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 1 });
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
    expect(row.breedGeneticProfile).toEqual(seed);
  });

  it.each([
    ['the old row', oldProfile, []],
    ['the seed row after part three has run on it', seed, [partThree]],
  ])(
    'turns %s into the seed; a second run writes nothing; a living carrier and every other breed stay as they are',
    async (_label, startProfile, earlier) => {
      const { id: breedId } = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
      const colorGenotype = {
        ...generateGenotype(seed, seededRng(20301301)),
        W_DominantWhite: 'w/w',
        O_FrameOvero: 'O/n',
      };
      await undone(async tx => {
        await tx.breed.update({ where: { id: breedId }, data: { breedGeneticProfile: startProfile } });
        const { id } = await createTestHorse(tx, {
          name: 'TestFixture-bbxnj-carrier',
          sex: 'Mare',
          dateOfBirth: new Date('2020-01-01'),
          breedId,
          colorGenotype,
          phenotype: calculatePhenotype(colorGenotype),
        });
        for (const earlierSql of earlier) {
          await tx.$executeRawUnsafe(earlierSql);
        }
        const before = await tx.breed.findUnique({ where: { id: breedId } });
        expect(before.breedGeneticProfile).toEqual(oldProfile);
        const horse = await tx.horse.findUnique({ where: { id } });
        expect(horse.colorGenotype.O_FrameOvero).toBe('O/n');
        const others = await otherBreeds(tx);
        expect(others[0].count).toBeGreaterThan(400);

        await tx.$executeRawUnsafe(sql);
        expect(await tx.breed.findUnique({ where: { id: breedId } })).toEqual({
          ...before,
          breedGeneticProfile: { ...seed },
        });
        const place = await placeOf(tx, breedId);
        await tx.$executeRawUnsafe(sql);
        expect(await placeOf(tx, breedId)).toEqual(place);
        expect(await tx.horse.findUnique({ where: { id } })).toEqual(horse);
        expect(await otherBreeds(tx)).toEqual(others);
      });
    },
    90000,
  );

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
});
