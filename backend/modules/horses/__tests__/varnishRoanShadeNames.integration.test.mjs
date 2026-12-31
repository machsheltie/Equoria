/**
 * The migration that gives the three Varnish Roan shades their approved names, against the real database
 * (Equoria-2x8b5).
 *
 * Owner rulings 2026-12-23: Q-DESK-1080 (the first shade is just "Varnish Roan") and Q-DESK-1105 B (the other two are
 * Light Varnish Roan and Dark Varnish Roan; looks and frequency unchanged).
 *
 * Runs 20261223200000_varnish_roan_shade_names from its own file, twice, over real horses and the real breed rows set
 * back to their old tables, inside transactions that are rolled back. Every old and new word and weight is typed here.
 * Real database, no mocks.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const migrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261223200000_varnish_roan_shade_names/migration.sql',
    import.meta.url,
  ),
);
// Without the migration, two harmless statements keep the run an assertion failure rather than a file-load error.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;\nSELECT 1;';
// The file wraps itself in BEGIN/COMMIT, which the test's own transaction replaces; a prepared statement takes one command.
const statements = sql
  .replace(/^--.*$/gm, '')
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .map(statement => statement.trim())
  .filter(Boolean);
const [breedStatement, horseStatement] = statements;

const tag = `TestFixture-2x8b5-${randomBytes(4).toString('hex')}`;
const varnishRoan = 'Varnish Roan';
const oldTable = { 'roan wash': 0.4, peppered: 0.4, faded: 0.2 };
const newTable = { standard: 0.4, dark: 0.4, light: 0.2 };

class Rollback extends Error {}

/** Runs `work` in a transaction that is always rolled back, and returns what it returned. */
async function rolledBack(work) {
  let result;
  await expect(
    prisma.$transaction(
      async tx => {
        result = await work(tx);
        throw new Rollback('no fixture and no changed row stays');
      },
      { timeout: 120000 },
    ),
  ).rejects.toBeInstanceOf(Rollback);
  return result;
}

const setTable = (tx, breed, table) =>
  tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" =
    jsonb_set("breedGeneticProfile", ARRAY['shadeBias', ${varnishRoan}], ${JSON.stringify(table)}::jsonb)
    WHERE "name" = ${breed}`;

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the Varnish Roan shade name migration (Equoria-2x8b5)', () => {
  it('is two statements: the breed tables first, then the horses', () => {
    expect(statements).toHaveLength(2);
    expect(breedStatement).toMatch(/UPDATE "breeds"/);
    expect(breedStatement).not.toMatch(/UPDATE "horses"/);
    expect(horseStatement).toMatch(/UPDATE "horses"/);
    expect(horseStatement).not.toMatch(/UPDATE "breeds"/);
  });
});

describe('breed rows', () => {
  it('turns every old row with Varnish Roan into its seed, leaves every other row alone, and changes nothing twice', async () => {
    const seeds = await loadBreedSourceRows();
    const breeds = [...seeds].filter(([, { profile }]) => profile.shadeBias?.[varnishRoan]).map(([name]) => name);
    expect(breeds).toHaveLength(29);
    const { planted, changed, changedAgain, rows, others } = await rolledBack(async tx => {
      const set = [];
      for (const breed of breeds) {
        set.push(await setTable(tx, breed, oldTable));
      }
      const otherRows = () =>
        tx.$queryRaw`SELECT "name", md5(b::text) AS row FROM "breeds" AS b WHERE NOT ("name" = ANY(${breeds})) ORDER BY "id"`;
      const before = await otherRows();
      const first = await tx.$executeRawUnsafe(breedStatement);
      const after = await tx.breed.findMany({
        where: { name: { in: breeds } },
        select: { name: true, defaultTrait: true, breedGeneticProfile: true },
      });
      const afterOthers = await otherRows();
      const second = await tx.$executeRawUnsafe(breedStatement);
      return { planted: set, changed: first, changedAgain: second, rows: after, others: [before, afterOthers] };
    });
    expect(planted).toEqual(breeds.map(() => 1));
    expect(changed).toBe(29);
    expect(changedAgain).toBe(0);
    expect(others[0].length).toBeGreaterThan(400);
    expect(others[1]).toEqual(others[0]);
    expect(rows).toHaveLength(29);
    for (const { name, defaultTrait, breedGeneticProfile } of rows) {
      expect([name, breedGeneticProfile.shadeBias[varnishRoan]]).toEqual([name, newTable]);
      expect([name, breedGeneticProfile]).toEqual([name, seeds.get(name).profile]);
      expect([name, defaultTrait]).toEqual([name, seeds.get(name).defaultTrait]);
    }
  }, 120000);

  it('leaves a breed row with no shade tables alone', async () => {
    const { changed, profiles } = await rolledBack(async tx => {
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = NULL WHERE "name" = 'Appaloosa'`;
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = '[]'::jsonb WHERE "name" = 'Knabstrupper'`;
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = '{"shadeBias": null}'::jsonb
        WHERE "name" = 'Falabella'`;
      const count = await tx.$executeRawUnsafe(breedStatement);
      const rows = await tx.breed.findMany({
        where: { name: { in: ['Appaloosa', 'Knabstrupper', 'Falabella'] } },
        select: { name: true, breedGeneticProfile: true },
      });
      return { changed: count, profiles: Object.fromEntries(rows.map(row => [row.name, row.breedGeneticProfile])) };
    });
    expect(changed).toBe(0);
    expect(profiles).toEqual({ Appaloosa: null, Knabstrupper: [], Falabella: { shadeBias: null } });
  }, 60000);
});

describe('stored horses', () => {
  // [old word, new word]
  const renamed = [
    ['roan wash', 'standard'],
    ['faded', 'light'],
    ['peppered', 'dark'],
  ];
  // Phenotypes that must stay byte for byte: other colors, words already right, and odd rows.
  const staying = [
    { colorName: 'Black', shade: 'faded' },
    { colorName: 'Fading Black', shade: 'peppered' },
    { colorName: 'Light Frost Roan Varnish', shade: 'light frost' },
    { colorName: 'Moderate Frost Roan Varnish', shade: 'faded' },
    { colorName: 'Heavy Frost Roan Varnish', shade: 'roan wash' },
    { colorName: varnishRoan, shade: 'standard' },
    { colorName: varnishRoan, shade: 'light' },
    { colorName: varnishRoan, shade: 'dark' },
    { colorName: varnishRoan, shade: 'steel' },
    { colorName: varnishRoan },
    { shade: 'roan wash' },
    [varnishRoan, 'roan wash'],
    null,
  ];
  const marks = { faceMarking: 'star', legMarkings: { frontLeft: 'sock' }, isGrey: false };

  const read = async tx =>
    Object.fromEntries(
      (
        await tx.$queryRaw`SELECT "name", "phenotype", h::text AS whole, (to_jsonb(h) - 'phenotype')::text AS rest
          FROM "horses" AS h WHERE "name" LIKE ${`${tag}-%`} ORDER BY "id"`
      ).map(({ name, ...row }) => [name.slice(tag.length + 1), row]),
    );

  async function plantAll(tx) {
    const { id: breedId } = await tx.breed.findUnique({ where: { name: 'Appaloosa' }, select: { id: true } });
    const plant = async (label, phenotype) =>
      tx.horse.create({
        data: await testHorseData(tx, {
          name: `${tag}-${label}`,
          sex: 'Mare',
          breedId,
          phenotype: phenotype ?? Prisma.DbNull,
        }),
        select: { id: true },
      });
    for (const [index, [shade]] of renamed.entries()) {
      await plant(`renamed${index}`, { ...marks, colorName: varnishRoan, shade });
    }
    for (const [index, phenotype] of staying.entries()) {
      await plant(`staying${index}`, phenotype);
    }
  }

  it('reads the new word on every Varnish Roan with an old one, touches nothing else, and changes nothing twice', async () => {
    const { before, after, changed, changedAgain, last } = await rolledBack(async tx => {
      // Horses already in the database are made ready first, so the count below is only of the planted ones.
      await tx.$executeRawUnsafe(horseStatement);
      await plantAll(tx);
      const start = await read(tx);
      const first = await tx.$executeRawUnsafe(horseStatement);
      const end = await read(tx);
      const second = await tx.$executeRawUnsafe(horseStatement);
      return { before: start, after: end, changed: first, changedAgain: second, last: await read(tx) };
    });
    expect(changed).toBe(3);
    expect(changedAgain).toBe(0);
    expect(last).toEqual(after);
    for (const [index, [oldWord, shade]] of renamed.entries()) {
      const label = `renamed${index}`;
      expect([oldWord, after[label].phenotype]).toEqual([oldWord, { ...marks, colorName: varnishRoan, shade }]);
      expect([oldWord, after[label].rest]).toEqual([oldWord, before[label].rest]);
    }
    for (const index of staying.keys()) {
      expect([index, after[`staying${index}`].whole]).toEqual([index, before[`staying${index}`].whole]);
    }
    await expect(prisma.horse.count({ where: { name: { startsWith: tag } } })).resolves.toBe(0);
  }, 120000);
});
// Named for one wide run, never to land (Equoria-dklvd.3).
