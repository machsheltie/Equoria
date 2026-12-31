/**
 * The migration 20261230130000_foal_and_store_colors against the real database (Equoria-ivxf3, Equoria-qjrqr; owner rulings
 * 2026-12-30, chat-1230-cream-draft and chat-1230-no-foal-only-colors).
 *
 * It turns the old row of each breed into its seed row, twice over, touches no other row and no horse, and stops with
 * nothing written when a row cannot take the change. The old values are typed here, never derived from today's seed.
 * Real SQL in the real database, on temporary tables that hide the real ones. No mocks.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const sql = readFileSync(
  new URL(
    '../../../../packages/database/prisma/migrations/20261230130000_foal_and_store_colors/migration.sql',
    import.meta.url,
  ),
  'utf8',
);

/** Old contract, only the keys the migration replaces or adds. */
const oldValues = {
  'American Cream Draft': {
    allowedAlleles: { E_Extension: ['e/e', 'E/e', 'E/E'], Ch_Champagne: ['n/n', 'Ch/n', 'Ch/Ch'] },
    disallowedCombinations: { Cr_Cream: undefined, Ch_Champagne: undefined },
  },
  'American Miniature Horse': {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'], LP_LeopardComplex: ['lp/lp', 'LP/lp'] },
    alleleWeights: {
      Cr_Cream: { 'n/n': 0.7955, 'n/Cr': 0.2045 },
      LP_LeopardComplex: { 'lp/lp': 0.875, 'LP/lp': 0.125 },
    },
  },
};
const breedNames = Object.keys(oldValues);
const copyOf = value => JSON.parse(JSON.stringify(value));

function oldProfile(breedName) {
  const { profile } = readBreed(breedName);
  const sections = Object.entries(oldValues[breedName]).map(([section, values]) => [
    section,
    { ...profile[section], ...values },
  ]);
  return copyOf({ ...profile, ...Object.fromEntries(sections) });
}

class Rollback extends Error {}

/** Runs `check` on empty temporary tables named like the real ones, and leaves nothing behind. */
async function onTemporaryTables(check) {
  await expect(
    prisma.$transaction(
      async tx => {
        await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
        await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "colorGenotype" jsonb, "phenotype" jsonb) ON COMMIT DROP`;
        await check(tx);
        throw new Rollback();
      },
      { timeout: 60000 },
    ),
  ).rejects.toThrow(Rollback);
}

const addBreed = (tx, id, name, profile) =>
  tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
const breedRows = tx => tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "id"`;

describe('the foal and store colors migration', () => {
  it('names no horses table', () => {
    expect(sql).not.toContain('"horses"');
  });

  it.each(breedNames)(
    'the database row of the %s is the seed file, which differs from the old row',
    async breedName => {
      const { profile } = readBreed(breedName);
      const row = await prisma.breed.findUniqueOrThrow({ where: { name: breedName } });
      expect(row.breedGeneticProfile).toEqual(profile);
      expect(oldProfile(breedName)).not.toEqual(profile);
    },
  );

  it('turns the old rows into the seed rows, changes nothing the second time, and leaves other rows and horses alone', async () => {
    await onTemporaryTables(async tx => {
      const horse = { id: 1, colorGenotype: { E_Extension: 'E/e' }, phenotype: { colorName: 'Standard Bay' } };
      await tx.$executeRaw`INSERT INTO "horses" VALUES
        (${horse.id}, ${JSON.stringify(horse.colorGenotype)}::jsonb, ${JSON.stringify(horse.phenotype)}::jsonb)`;
      const wanted = [];
      for (const [i, breedName] of breedNames.entries()) {
        const other = `Another ${breedName}`;
        await addBreed(tx, i * 2, breedName, oldProfile(breedName));
        await addBreed(tx, i * 2 + 1, other, oldProfile(breedName));
        wanted.push({ id: i * 2, name: breedName, breedGeneticProfile: readBreed(breedName).profile });
        wanted.push({ id: i * 2 + 1, name: other, breedGeneticProfile: oldProfile(breedName) });
      }
      for (let run = 0; run < 2; run++) {
        await tx.$executeRawUnsafe(sql);
        expect(await breedRows(tx)).toEqual(wanted);
        expect(await tx.$queryRaw`SELECT * FROM "horses"`).toEqual([horse]);
      }
    });
  }, 60000);

  it('passes over a breed that is not there yet: the seed load brings it with the right values', async () => {
    await onTemporaryTables(async tx => {
      await tx.$executeRawUnsafe(sql);
      expect(await breedRows(tx)).toEqual([]);
    });
  }, 60000);

  it.each([
    ['no profile', null],
    ['a list', []],
    ['a text', 'legacy'],
    ['no sections', {}],
  ])(
    'stops and names the breed when its row holds %s',
    async (_label, profile) => {
      for (const breedName of breedNames) {
        // Read from the error itself: Jest's toThrow does not take the database client's error class for an Error.
        const stopped = await prisma
          .$transaction(async tx => {
            await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
            await addBreed(tx, 1, breedName, profile);
            await tx.$executeRawUnsafe(sql);
          })
          .then(
            () => 'the migration ran',
            error => error.message,
          );
        expect(stopped).toContain(`cannot take the change: ${breedName}`);
      }
    },
    60000,
  );
});
// Named for one wide run, never to land (Equoria-dklvd.2).
