/**
 * The migration that gives the last sixteen seal, sable, ivory and silver colors their ruled words, against the real
 * database (Equoria-2zivy).
 *
 * Owner rulings: Q-DESK-810 (2026-12-15, "Id like all to just have light standard and dark") and 2026-12-22 (every
 * breed has the same shades of a color).
 *
 * Runs 20261223180000_silver_champagne_shade_names from its own file, twice, over real horses and the real breed rows
 * set back to their old tables, inside transactions that are rolled back. Every old and new word and weight is typed
 * here. Real database, no mocks.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';

const migrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261223180000_silver_champagne_shade_names/migration.sql',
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

const publicDir = fileURLToPath(new URL('../../../../frontend/public', import.meta.url));
const tag = `TestFixture-2zivy-${randomBytes(4).toString('hex')}`;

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

const third = { light: 0.333, standard: 0.333, dark: 0.333 };
const thirty = { light: 0.3, standard: 0.4, dark: 0.3 };
const faded = { faded: 0.333, standard: 0.333, rich: 0.333 };
const richMiddle = { light: 0.333, rich: 0.333, dark: 0.333 };
const icePeachy = { ice: 0.5, peachy: 0.5 };
const creamPeachy = { cream: 0.5, peachy: 0.5 };

/** The table each color had, the same in every breed that still had it. */
const oldTables = {
  'Seal Buckskin': { cream: 0.333, golden: 0.333, burnished: 0.333 },
  'Seal Perlino': creamPeachy,
  'Sable Champagne': faded,
  'Sable Cream Champagne': richMiddle,
  'Ivory Champagne': icePeachy,
  'Silver Seal': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
  'Silver Smoky Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Perlino': creamPeachy,
  'Silver Smoky Cream': { 'light cream': 0.5, 'dark cream': 0.5 },
  'Silver Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
  'Silver Classic Champagne': faded,
  'Silver Sable Champagne': faded,
  'Silver Amber Cream Champagne': richMiddle,
  'Silver Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
  'Silver Sable Cream Champagne': richMiddle,
  'Silver Ivory Champagne': icePeachy,
};
const every = weights => Object.fromEntries(Object.keys(oldTables).map(color => [color, weights]));
const only = (weights, colors) => Object.fromEntries(colors.map(color => [color, weights]));
const champagnes = [
  'Sable Champagne',
  'Sable Cream Champagne',
  'Ivory Champagne',
  'Silver Amber Champagne',
  'Silver Classic Champagne',
  'Silver Sable Champagne',
  'Silver Amber Cream Champagne',
  'Silver Classic Cream Champagne',
  'Silver Sable Cream Champagne',
  'Silver Ivory Champagne',
];
const nineSilvers = {
  ...only(third, ['Silver Seal', ...champagnes.slice(3, 9)]),
  ...only(thirty, ['Silver Smoky Black', 'Silver Ivory Champagne']),
};
/** The table each of the eight breeds has now, for the colors the migration writes. */
const newTables = {
  'American Paint Horse': nineSilvers,
  'American Quarter Horse': nineSilvers,
  // Owner ruling q296: every shade of a Saddlebred color is equally likely.
  'American Saddlebred': every(third),
  'American Warmblood': only(third, champagnes),
  Brumby: {
    'Silver Seal': third,
    ...only(thirty, ['Silver Smoky Black', 'Silver Perlino', 'Silver Smoky Cream']),
  },
  'Kentucky Mountain Saddle': only(third, champagnes),
  Quarab: nineSilvers,
  'Swedish Warmblood': { 'Silver Seal': third, 'Silver Smoky Black': thirty },
};
const breeds = Object.keys(newTables);

const mergeShades = (tx, breed, tables) =>
  tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = jsonb_set("breedGeneticProfile", '{shadeBias}',
    ("breedGeneticProfile" -> 'shadeBias') || ${JSON.stringify(tables)}::jsonb) WHERE "name" = ${breed}`;
const oldTablesOf = breed => Object.fromEntries(Object.keys(newTables[breed]).map(color => [color, oldTables[color]]));

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the silver and champagne shade name migration (Equoria-2zivy)', () => {
  it('is two statements: the breed tables first, then the horses', () => {
    expect(statements).toHaveLength(2);
    expect(breedStatement).toMatch(/UPDATE "breeds"/);
    expect(breedStatement).not.toMatch(/UPDATE "horses"/);
    expect(horseStatement).toMatch(/UPDATE "horses"/);
    expect(horseStatement).not.toMatch(/UPDATE "breeds"/);
  });
});

describe('breed rows', () => {
  it('turns the eight old rows into their seeds, leaves every other row alone, and changes nothing twice', async () => {
    const seeds = await loadBreedSourceRows();
    const { planted, changed, changedAgain, rows, others } = await rolledBack(async tx => {
      const set = [];
      for (const breed of breeds) {
        set.push(await mergeShades(tx, breed, oldTablesOf(breed)));
      }
      const otherRows = () =>
        tx.$queryRaw`SELECT "name", md5(b::text) AS row FROM "breeds" AS b WHERE NOT ("name" = ANY(${breeds})) ORDER BY "id"`;
      const before = await otherRows();
      const first = await tx.$executeRawUnsafe(breedStatement);
      const after = await tx.breed.findMany({
        where: { name: { in: breeds } },
        select: { name: true, defaultTrait: true, breedGeneticProfile: true },
        orderBy: { name: 'asc' },
      });
      const afterOthers = await otherRows();
      const second = await tx.$executeRawUnsafe(breedStatement);
      return { planted: set, changed: first, changedAgain: second, rows: after, others: [before, afterOthers] };
    });
    expect(planted).toEqual(breeds.map(() => 1));
    expect(changed).toBe(8);
    expect(changedAgain).toBe(0);
    expect(others[0].length).toBeGreaterThan(400);
    expect(others[1]).toEqual(others[0]);
    expect(rows).toHaveLength(8);
    for (const { name, defaultTrait, breedGeneticProfile } of rows) {
      for (const [color, table] of Object.entries(newTables[name])) {
        expect([name, color, breedGeneticProfile.shadeBias[color]]).toEqual([name, color, table]);
      }
      expect([name, breedGeneticProfile]).toEqual([name, seeds.get(name).profile]);
      expect([name, defaultTrait]).toEqual([name, seeds.get(name).defaultTrait]);
    }
  }, 120000);

  it('leaves a breed row with no shade tables alone', async () => {
    const { changed, profiles } = await rolledBack(async tx => {
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = NULL WHERE "name" = 'Brumby'`;
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = '[]'::jsonb WHERE "name" = 'Quarab'`;
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = '{"shadeBias": null}'::jsonb
        WHERE "name" = 'Swedish Warmblood'`;
      const count = await tx.$executeRawUnsafe(breedStatement);
      const rows = await tx.breed.findMany({
        where: { name: { in: ['Brumby', 'Quarab', 'Swedish Warmblood'] } },
        select: { name: true, breedGeneticProfile: true },
      });
      return { changed: count, profiles: Object.fromEntries(rows.map(row => [row.name, row.breedGeneticProfile])) };
    });
    expect(changed).toBe(0);
    expect(profiles).toEqual({ Brumby: null, Quarab: [], 'Swedish Warmblood': { shadeBias: null } });
  }, 60000);
});

describe('stored horses', () => {
  // [color, old word, new word]: every older word of the sixteen colors that is not already one of the three.
  const renamed = [
    ['Seal Buckskin', 'cream', 'light'],
    ['Seal Buckskin', 'golden', 'standard'],
    ['Seal Buckskin', 'burnished', 'dark'],
    ['Seal Perlino', 'cream', 'standard'],
    ['Seal Perlino', 'peachy', 'standard'],
    ['Sable Champagne', 'faded', 'light'],
    ['Sable Champagne', 'rich', 'dark'],
    ['Sable Cream Champagne', 'rich', 'standard'],
    ['Ivory Champagne', 'ice', 'light'],
    ['Ivory Champagne', 'peachy', 'standard'],
    ['Silver Seal', 'brushed bronze', 'standard'],
    ['Silver Seal', 'burnished', 'dark'],
    ['Silver Smoky Black', 'steel', 'light'],
    ['Silver Smoky Black', 'rich black', 'dark'],
    ['Silver Perlino', 'cream', 'standard'],
    ['Silver Perlino', 'peachy', 'standard'],
    ['Silver Smoky Cream', 'light cream', 'light'],
    ['Silver Smoky Cream', 'dark cream', 'dark'],
    ['Silver Amber Champagne', 'medium', 'standard'],
    ['Silver Amber Champagne', 'deep', 'dark'],
    ['Silver Classic Champagne', 'faded', 'light'],
    ['Silver Classic Champagne', 'rich', 'dark'],
    ['Silver Sable Champagne', 'faded', 'light'],
    ['Silver Sable Champagne', 'rich', 'dark'],
    ['Silver Amber Cream Champagne', 'rich', 'standard'],
    ['Silver Classic Cream Champagne', 'silver', 'standard'],
    ['Silver Classic Cream Champagne', 'charcoal', 'dark'],
    ['Silver Sable Cream Champagne', 'rich', 'standard'],
    ['Silver Ivory Champagne', 'ice', 'light'],
    ['Silver Ivory Champagne', 'peachy', 'standard'],
  ];
  // Phenotypes that must stay byte for byte: her names for other colors, words already right, and odd rows.
  const staying = [
    { colorName: 'Snowcap', shade: 'cream' },
    { colorName: 'Varnish Roan', shade: 'faded' },
    { colorName: 'Classic Buckskin', shade: 'burnished' },
    { colorName: 'Cremello', shade: 'peachy' },
    { colorName: 'Silver Seal', shade: 'light' },
    { colorName: 'Sable Cream Champagne', shade: 'dark' },
    { colorName: 'Silver Seal', shade: 'peachy' },
    { colorName: 'Silver Seal' },
    { shade: 'peachy' },
    ['Silver Seal', 'burnished'],
    null,
  ];
  const marks = { faceMarking: 'star', legMarkings: { frontLeft: 'sock' }, isGrey: false };
  const pictureOf = colorName => coatImageUrl('American Saddlebred', { colorName });

  const read = async tx =>
    Object.fromEntries(
      (
        await tx.$queryRaw`SELECT "name", "phenotype", "imageUrl", h::text AS whole,
          (to_jsonb(h) - 'phenotype')::text AS rest
          FROM "horses" AS h WHERE "name" LIKE ${`${tag}-%`} ORDER BY "id"`
      ).map(({ name, ...row }) => [name.slice(tag.length + 1), row]),
    );

  async function plantAll(tx) {
    const { id: breedId } = await tx.breed.findUnique({
      where: { name: 'American Saddlebred' },
      select: { id: true },
    });
    const plant = async (label, phenotype, imageUrl) =>
      tx.horse.create({
        data: await testHorseData(tx, {
          name: `${tag}-${label}`,
          sex: 'Mare',
          breedId,
          phenotype: phenotype ?? Prisma.DbNull,
          imageUrl,
        }),
        select: { id: true },
      });
    for (const [index, [colorName, shade]] of renamed.entries()) {
      await plant(`renamed${index}`, { ...marks, colorName, shade }, pictureOf(colorName));
    }
    for (const [index, phenotype] of staying.entries()) {
      await plant(`staying${index}`, phenotype, null);
    }
  }

  it('reads the new word on every horse with an old one, touches nothing else, and changes nothing twice', async () => {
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
    expect(renamed).toHaveLength(30);
    expect(changed).toBe(30);
    expect(changedAgain).toBe(0);
    expect(last).toEqual(after);
    for (const [index, [colorName, oldWord, shade]] of renamed.entries()) {
      const label = `renamed${index}`;
      expect([colorName, oldWord, after[label].phenotype]).toEqual([
        colorName,
        oldWord,
        { ...marks, colorName, shade },
      ]);
      expect([colorName, oldWord, after[label].rest]).toEqual([colorName, oldWord, before[label].rest]);
    }
    for (const index of staying.keys()) {
      expect([index, after[`staying${index}`].whole]).toEqual([index, before[`staying${index}`].whole]);
    }
    await expect(prisma.horse.count({ where: { name: { startsWith: tag } } })).resolves.toBe(0);
  }, 120000);

  it('has a picture on disk for each of the sixteen Saddlebred colors, whatever the shade word', () => {
    for (const color of Object.keys(oldTables)) {
      const picture = pictureOf(color);
      expect([color, typeof picture]).toEqual([color, 'string']);
      expect([color, existsSync(`${publicDir}${picture}`)]).toEqual([color, true]);
    }
  });
});
