/**
 * The migration that takes Sealskin out of the game, against the real database (Equoria-jrqpy).
 *
 * Owner rulings 2026-12-23: chat-1223-no-sealskin ("use seal buckskin. Eliminate sealskin") and Q-DESK-1084 ("sealskin
 * goes away. All are seal buckskin").
 *
 * Runs 20261223120000_sealskin_is_seal_buckskin from its own file, twice, over real horses and the real breed rows set
 * back to their old tables, inside transactions that are rolled back. Expected names, pictures and weights are typed
 * here. Real database, no mocks.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { coatImages } from '../data/coatImages.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const migrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261223120000_sealskin_is_seal_buckskin/migration.sql',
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
const tag = `TestFixture-jrqpy-${randomBytes(4).toString('hex')}`;
const sealBuckskin = 'Seal Buckskin';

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

const oldTable = breed =>
  breed === 'American Saddlebred'
    ? { cream: 0.25, golden: 0.25, burnished: 0.25, sealskin: 0.25 }
    : { light: 0.25, standard: 0.25, dark: 0.25, sealskin: 0.25 };
const newTable = breed =>
  breed === 'American Saddlebred'
    ? { cream: 0.333, golden: 0.333, burnished: 0.333 }
    : { light: 0.333, standard: 0.333, dark: 0.333 };

// Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract: this
// migration leaves today's breed file in every breed. New contract: migration 20261223180000 later renames the
// Saddlebred's three words to light, standard and dark, so this one still writes the table above.
const profileAfter = (name, profile) => ({
  ...profile,
  shadeBias: { ...profile.shadeBias, [sealBuckskin]: newTable(name) },
});

const setTable = (tx, breed, table) =>
  tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" =
    jsonb_set("breedGeneticProfile", ARRAY['shadeBias', ${sealBuckskin}], ${JSON.stringify(table)}::jsonb)
    WHERE "name" = ${breed}`;

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the Sealskin migration (Equoria-jrqpy)', () => {
  it('is two statements: the breed tables first, then the horses', () => {
    expect(statements).toHaveLength(2);
    expect(breedStatement).toMatch(/UPDATE "breeds"/);
    expect(breedStatement).not.toMatch(/UPDATE "horses"/);
    expect(horseStatement).toMatch(/UPDATE "horses"/);
    expect(horseStatement).not.toMatch(/UPDATE "breeds"/);
  });
});

describe('breed rows', () => {
  it('turns every old Seal Buckskin table into the new one (in every breed but the Saddlebred, its seed), and changes nothing twice', async () => {
    const seeds = await loadBreedSourceRows();
    const breeds = [...seeds].filter(([, { profile }]) => profile.shadeBias?.[sealBuckskin]).map(([name]) => name);
    expect(breeds.length).toBeGreaterThan(100);
    const { missing, changed, changedAgain, rows, others } = await rolledBack(async tx => {
      const absent = [];
      for (const breed of breeds) {
        if ((await setTable(tx, breed, oldTable(breed))) !== 1) {
          absent.push(breed);
        }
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
      return {
        missing: absent,
        changed: first,
        changedAgain: second,
        rows: after,
        others: [before, afterOthers],
      };
    });
    expect(missing).toEqual([]);
    expect(changed).toBe(breeds.length);
    expect(changedAgain).toBe(0);
    expect(others[1]).toEqual(others[0]);
    // Every breed but the Saddlebred is exactly its seed file.
    expect(
      breeds.filter(name => !isDeepStrictEqual(seeds.get(name).profile, profileAfter(name, seeds.get(name).profile))),
    ).toEqual(['American Saddlebred']);
    for (const { name, defaultTrait, breedGeneticProfile } of rows) {
      expect([name, breedGeneticProfile.shadeBias[sealBuckskin]]).toEqual([name, newTable(name)]);
      expect([name, breedGeneticProfile]).toEqual([name, profileAfter(name, seeds.get(name).profile)]);
      expect([name, defaultTrait]).toEqual([name, seeds.get(name).defaultTrait]);
    }
    expect(rows).toHaveLength(breeds.length);
  }, 180000);

  it('keeps uneven weights in proportion, and leaves tables without Sealskin and unlisted breeds alone', async () => {
    const { tables, changed } = await rolledBack(async tx => {
      const profile = table => ({ shadeBias: { [sealBuckskin]: table, Bay: { standard: 1 } } });
      await tx.breed.create({ data: { name: `${tag}-breed`, breedGeneticProfile: profile(oldTable('other')) } });
      await tx.$executeRawUnsafe(breedStatement);
      await setTable(tx, 'Morgan', { light: 0.1, standard: 0.3, dark: 0.2, sealskin: 0.4 });
      await setTable(tx, 'Welara', { light: 0.3, standard: 0.4, dark: 0.3 });
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = NULL WHERE "name" = 'Mustang'`;
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = '[]'::jsonb WHERE "name" = 'Criollo'`;
      const count = await tx.$executeRawUnsafe(breedStatement);
      const rows = await tx.breed.findMany({
        where: { name: { in: ['Morgan', 'Welara', 'Mustang', 'Criollo', `${tag}-breed`] } },
        select: { name: true, breedGeneticProfile: true },
      });
      return {
        changed: count,
        tables: Object.fromEntries(
          rows.map(row => [row.name, row.breedGeneticProfile?.shadeBias?.[sealBuckskin] ?? row.breedGeneticProfile]),
        ),
      };
    });
    expect(changed).toBe(1);
    expect(tables).toEqual({
      Morgan: { light: 0.167, standard: 0.5, dark: 0.333 },
      Welara: { light: 0.3, standard: 0.4, dark: 0.3 },
      Mustang: null,
      Criollo: [],
      [`${tag}-breed`]: oldTable('other'),
    });
  }, 60000);
});

describe('stored horses', () => {
  const cream = { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr' };
  const creamFirst = { ...cream, Cr_Cream: 'Cr/n' };
  const noCream = { ...cream, Cr_Cream: 'n/n' };
  const noCreamLocus = { E_Extension: 'E/e', A_Agouti: 'At/a' };
  const morgan = '/images/breeds/morgan';
  const chosen = '/images/horses/a-picture-she-chose.png';
  const buckskinPicture = `${morgan}/sealbuckskin.webp`;
  const brownPicture = `${morgan}/standardsealbrown.webp`;

  // [label, breed, genes, color name, shade, picture, new color name, new picture]. The Morgan has a Seal Buckskin table and
  // the Abaga has none.
  const changing = [
    ['cream', 'Morgan', cream, 'Sealskin', 'standard', buckskinPicture, 'Seal Buckskin', buckskinPicture],
    ['creamFirst', 'Morgan', creamFirst, 'Sealskin', 'sealskin', chosen, 'Seal Buckskin', chosen],
    ['creamNoPicture', 'Welara', cream, 'Sealskin', 'standard', null, 'Seal Buckskin', null],
    ['noCream', 'Morgan', noCream, 'Sealskin', 'standard', buckskinPicture, 'Standard Seal Brown', brownPicture],
    ['noCreamLocus', 'Morgan', noCreamLocus, 'Sealskin', 'standard', null, 'Standard Seal Brown', null],
    ['noCreamChosen', 'Morgan', noCream, 'Sealskin', 'standard', chosen, 'Standard Seal Brown', chosen],
    ['noGenes', 'Morgan', null, 'Sealskin', 'standard', buckskinPicture, 'Seal Buckskin', buckskinPicture],
    ['emptyGenes', 'Morgan', {}, 'Sealskin', 'standard', buckskinPicture, 'Seal Buckskin', buckskinPicture],
    ['noGenesNoTable', 'Abaga', null, 'Sealskin', 'standard', buckskinPicture, 'Standard Seal Brown', brownPicture],
    ['noGenesNoBreed', null, null, 'Sealskin', 'standard', null, 'Seal Buckskin', null],
    ['wordOnBrown', 'Morgan', noCream, 'Seal Brown', 'sealskin', brownPicture, 'Standard Seal Brown', brownPicture],
    ['wordOnCreamBrown', 'Morgan', cream, 'Seal Brown', 'sealskin', null, 'Seal Buckskin', null],
    ['wordOnBuckskin', 'Morgan', cream, 'Seal Buckskin', 'sealskin', buckskinPicture, 'Seal Buckskin', buckskinPicture],
    ['wordElsewhere', 'Morgan', noCream, 'Dapple Grey', 'sealskin', buckskinPicture, 'Dapple Grey', buckskinPicture],
  ];
  // Rows that must stay byte for byte.
  const staying = [
    ['buckskin', 'Morgan', cream, { colorName: 'Seal Buckskin', shade: 'dark' }, buckskinPicture],
    ['classicBuckskin', 'Morgan', cream, { colorName: 'Classic Buckskin', shade: 'standard' }, chosen],
    ['sealBrown', 'Morgan', noCream, { colorName: 'Dark Seal Brown', shade: 'standard' }, brownPicture],
    ['noColorName', 'Morgan', noCream, { shade: 'sealskin' }, null],
    ['nullColorName', 'Morgan', noCream, { colorName: null, shade: 'sealskin' }, null],
    ['listPhenotype', 'Morgan', noCream, ['Sealskin'], null],
    ['noPhenotype', 'Morgan', noCream, null, null],
  ];
  const marks = { faceMarking: 'star', legMarkings: { frontLeft: 'sock' }, isGrey: false };

  async function plant(tx, breedIds, [label, breed, genes], phenotype, imageUrl) {
    const { id } = await tx.horse.create({
      data: await testHorseData(tx, {
        name: `${tag}-${label}`,
        sex: 'Mare',
        breedId: breed === null ? null : breedIds.get(breed),
        colorGenotype: genes ?? Prisma.DbNull,
        phenotype: phenotype ?? Prisma.DbNull,
        imageUrl,
      }),
      select: { id: true },
    });
    return id;
  }

  /** Every planted horse: its color, picture, and the whole rest of its row as text. */
  const read = async tx =>
    Object.fromEntries(
      (
        await tx.$queryRaw`SELECT "name", "phenotype", "imageUrl", h::text AS whole,
          (to_jsonb(h) - 'phenotype' - 'imageUrl')::text AS rest
          FROM "horses" AS h WHERE "name" LIKE ${`${tag}-%`} ORDER BY "id"`
      ).map(({ name, ...row }) => [name.slice(tag.length + 1), row]),
    );

  async function plantAll(tx) {
    const breeds = await tx.breed.findMany({
      where: { name: { in: ['Morgan', 'Welara', 'Abaga'] } },
      select: { id: true, name: true },
    });
    const breedIds = new Map(breeds.map(({ id, name }) => [name, id]));
    for (const row of changing) {
      const [, , , colorName, shade, picture] = row;
      await plant(tx, breedIds, row, { ...marks, colorName, shade }, picture);
    }
    for (const row of staying) {
      await plant(tx, breedIds, row, row[3], row[4]);
    }
    return breedIds;
  }

  it('renames each kind of Sealskin horse, and a second run changes no row', async () => {
    const { before, after, changed, changedAgain, last } = await rolledBack(async tx => {
      // The breed statement runs first on the live game, over the old tables.
      await setTable(tx, 'Morgan', oldTable('Morgan'));
      await setTable(tx, 'Welara', oldTable('Welara'));
      await plantAll(tx);
      const start = await read(tx);
      await tx.$executeRawUnsafe(breedStatement);
      const first = await tx.$executeRawUnsafe(horseStatement);
      const end = await read(tx);
      const again = [await tx.$executeRawUnsafe(breedStatement), await tx.$executeRawUnsafe(horseStatement)];
      return { before: start, after: end, changed: first, changedAgain: again, last: await read(tx) };
    });
    expect(changed).toBe(changing.length);
    expect(changedAgain).toEqual([0, 0]);
    expect(last).toEqual(after);
    for (const [label, , , , , , colorName, imageUrl] of changing) {
      expect([label, after[label].phenotype]).toEqual([label, { ...marks, colorName, shade: 'standard' }]);
      expect([label, after[label].imageUrl]).toEqual([label, imageUrl]);
      expect([label, after[label].rest]).toEqual([label, before[label].rest]);
    }
    for (const [label] of staying) {
      expect([label, after[label].whole]).toEqual([label, before[label].whole]);
    }
    await expect(prisma.horse.count({ where: { name: { startsWith: tag } } })).resolves.toBe(0);
  }, 120000);

  it('fixes a foal the old server saved between the migration and its restart, when the horse statement runs once more', async () => {
    const { missed, first, second, row } = await rolledBack(async tx => {
      const breedIds = await plantAll(tx);
      for (const statement of statements) {
        await tx.$executeRawUnsafe(statement);
      }
      // The old server read the old table before the migration and saved the foal after it.
      const foal = ['lateFoal', 'Morgan', cream];
      await plant(tx, breedIds, foal, { ...marks, colorName: 'Sealskin', shade: 'standard' }, buckskinPicture);
      const count = async () =>
        Number(
          (await tx.$queryRaw`SELECT count(*) AS n FROM "horses" WHERE "phenotype" ->> 'colorName' = 'Sealskin'`)[0].n,
        );
      return {
        missed: await count(),
        first: await tx.$executeRawUnsafe(horseStatement),
        second: await tx.$executeRawUnsafe(horseStatement),
        row: (await read(tx)).lateFoal,
      };
    });
    expect(missed).toBe(1);
    expect(first).toBe(1);
    expect(second).toBe(0);
    expect(row.phenotype).toEqual({ ...marks, colorName: 'Seal Buckskin', shade: 'standard' });
    expect(row.imageUrl).toBe(buckskinPicture);
  }, 120000);

  it('has a Standard Seal Brown picture beside every Seal Buckskin one', () => {
    const painted = Object.entries(coatImages).filter(([, { colors }]) => colors[sealBuckskin]);
    expect(painted.length).toBeGreaterThan(3);
    for (const [breed, { folder, colors }] of painted) {
      expect([breed, colors[sealBuckskin], colors['Standard Seal Brown']]).toEqual([
        breed,
        'sealbuckskin.webp',
        'standardsealbrown.webp',
      ]);
      expect([breed, existsSync(`${publicDir}${folder}/standardsealbrown.webp`)]).toEqual([breed, true]);
    }
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
