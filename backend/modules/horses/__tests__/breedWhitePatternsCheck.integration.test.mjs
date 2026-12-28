/**
 * The check that follows the white pattern genes of 20 breeds (Equoria-0nmvf, Codex 0nmvf-r1; contract in
 * breedWhitePatternsContract.mjs). Part one passes over a breed whose stored profile is broken or whose name does not match,
 * and still succeeds. The follow-up migration puts the ruled genes right where only they are wrong, and otherwise stops the
 * deploy, names each breed and its fault, and writes nothing. A new database, where sixteen of the breeds are not there yet,
 * passes.
 * Real database (equoria_test or its private lane), the real migration files, no mocks. Broken rows live in a temporary table
 * that hides the real one and goes away with its transaction.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import {
  whitePatternBreeds,
  whitePatternContract,
  whitePatternPartTwo,
  whitePatternSeedState,
} from './breedWhitePatternsContract.mjs';

const partOne = '20261228140000_breed_white_patterns_part_one';
const partTwo = '20261228160000_breed_white_patterns_part_two';
const check = '20261228170000_breed_white_patterns_are_complete';
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error. Part one wraps
// itself in BEGIN/COMMIT; the tests already run it inside a transaction.
const sqlOf = dir => {
  const path = fileURLToPath(
    new URL(`../../../../packages/database/prisma/migrations/${dir}/migration.sql`, import.meta.url),
  );
  return existsSync(path) ? readFileSync(path, 'utf8').replace(/^(BEGIN|COMMIT);$/gm, '') : 'SELECT 1;';
};

// The breeds that a migration inserts, so a new database has them before the seed load brings the others.
const addedByMigrations = ['American Miniature Horse', 'Chincoteague pony', 'Connemara pony', 'Gypsy horse'];
const broughtBySeedLoad = whitePatternBreeds.filter(name => !addedByMigrations.includes(name));

const copyOf = value => JSON.parse(JSON.stringify(value));
const seeds = new Map(whitePatternBreeds.map(name => [name, readBreed(name)]));

/** The breed's profile with its ruled genes as they were before part one, or as the seed file has them. */
const profileAt = (name, moment, base = seeds.get(name).profile) => {
  const profile = copyOf(base);
  for (const [locus, contract] of Object.entries(whitePatternContract[name])) {
    const { pairs, weights } = moment === 'seed' ? whitePatternSeedState(name, locus) : contract[moment];
    profile.allowedAlleles[locus] = copyOf(pairs);
    profile.alleleWeights[locus] = copyOf(weights);
  }
  return profile;
};
const rowsAt = (moment, names = whitePatternBreeds) => new Map(names.map(name => [name, profileAt(name, moment)]));
const asStored = rows => new Map([...rows].map(([name, profile]) => [name, profile ?? null]));

class RollBack extends Error {}

const readRows = async tx => {
  const rows = await tx.$queryRaw`SELECT "name", "breedGeneticProfile" AS "profile" FROM "breeds"`;
  return new Map(rows.map(({ name, profile }) => [name, profile]));
};
/** Where each row version sits: a row that is written again, even with the same values, moves. */
const rowVersions = async tx =>
  JSON.stringify(await tx.$queryRaw`SELECT "name", "ctid"::text AS "at" FROM "breeds" ORDER BY "name"`);

/**
 * Runs the migrations in order on a temporary breeds table that holds `rows`, then the last one again; returns the error
 * message, if any, and the rows after it. An undefined profile is stored as SQL NULL, a null one as JSON null.
 */
const migrate = (rows, dirs = [check]) =>
  prisma.$transaction(
    async tx => {
      const input = JSON.stringify([...rows].map(([name, profile]) => ({ name, text: JSON.stringify(profile) })));
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text UNIQUE, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds"
        SELECT "row" ->> 'name', ("row" ->> 'text')::jsonb FROM jsonb_array_elements(${input}::jsonb) AS "row"`;
      for (const dir of dirs.slice(0, -1)) {
        await tx.$executeRawUnsafe(sqlOf(dir));
      }
      await tx.$executeRaw`SAVEPOINT "beforeCheck"`;
      const lastSql = sqlOf(dirs.at(-1));
      let message = null;
      let secondRunWrote = null;
      try {
        await tx.$executeRawUnsafe(lastSql);
        const first = await rowVersions(tx);
        await tx.$executeRawUnsafe(lastSql);
        secondRunWrote = (await rowVersions(tx)) !== first;
      } catch (error) {
        message = error.message;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeCheck"`;
      }
      return { message, secondRunWrote, after: await readRows(tx) };
    },
    { timeout: 20000 },
  );
const passed = after => ({ message: null, secondRunWrote: false, after });

// The whole fault text: where one section is broken, the migration leaves the healthy one alone, so that one is named too.
const faults = [
  ['no profile', () => undefined, 'the profile is missing'],
  ['a null profile', () => null, 'the profile is null, not an object'],
  ['a list for a profile', () => [], 'the profile is array, not an object'],
  ['an empty profile', () => ({}), 'alleleWeights is missing, allowedAlleles is missing'],
  [
    'no allowed pairs',
    ({ allowedAlleles: _gone, ...rest }) => rest,
    'alleleWeights does not hold the ruled values, allowedAlleles is missing',
  ],
  [
    'null weights',
    profile => ({ ...profile, alleleWeights: null }),
    'alleleWeights is null, not an object, allowedAlleles does not hold the ruled values',
  ],
  [
    'a list for weights',
    profile => ({ ...profile, alleleWeights: [] }),
    'alleleWeights is array, not an object, allowedAlleles does not hold the ruled values',
  ],
];

describe('the check after the white pattern genes of 20 breeds (Equoria-0nmvf)', () => {
  const rows = new Map();

  beforeAll(async () => {
    const found = await prisma.breed.findMany({
      where: { name: { in: whitePatternBreeds } },
      select: { id: true, name: true, breedGeneticProfile: true },
    });
    found.forEach(row => rows.set(row.name, row));
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('accepts the real database and writes no row in it', async () => {
    expect(existsSync(new URL(`../../../../packages/database/prisma/migrations/${check}`, import.meta.url))).toBe(true);
    expect(rows.size).toBe(20);
    await expect(
      prisma.$transaction(
        async tx => {
          const before = await rowVersions(tx);
          await tx.$executeRawUnsafe(sqlOf(check));
          expect(await rowVersions(tx)).toBe(before);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('turns older rows in the real tables into the seeds, and changes no horse and no other breed', async () => {
    const carrierBreed = rows.get('Thoroughbred');
    const colorGenotype = {
      ...generateGenotype(carrierBreed.breedGeneticProfile, seededRng(20281720)),
      W_DominantWhite: 'W3/w',
    };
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
            name: '0nmvf check carrier',
            sex: 'Mare',
            dateOfBirth: new Date('2020-01-01'),
            breedId: carrierBreed.id,
            colorGenotype,
            phenotype: calculatePhenotype(colorGenotype),
          });
          const horseBefore = await tx.horse.findUnique({ where: { id } });
          const othersBefore = await otherBreeds(tx);
          expect(othersBefore[0].count).toBeGreaterThan(400);
          await tx.$executeRawUnsafe(sqlOf(check));
          const stored = await readRows(tx);
          for (const [name, { profile }] of seeds) {
            expect([name, stored.get(name)]).toEqual([name, profile]);
          }
          expect(await tx.horse.findUnique({ where: { id } })).toEqual(horseBefore);
          expect(await otherBreeds(tx)).toEqual(othersBefore);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('accepts what part one and part two leave, and writes no row there', async () => {
    const icelandic = readBreed('Icelandic horse').profile;
    const { pairs, weights } = whitePatternPartTwo['Icelandic horse'].W_DominantWhite.before;
    const before = rowsAt('before').set('Icelandic horse', {
      ...icelandic,
      allowedAlleles: { ...icelandic.allowedAlleles, W_DominantWhite: pairs },
      alleleWeights: { ...icelandic.alleleWeights, W_DominantWhite: weights },
    });
    const ruled = rowsAt('seed').set('Icelandic horse', icelandic);
    expect((await migrate(before, [partOne, partTwo])).after).toEqual(ruled);
    expect(await migrate(ruled)).toEqual(passed(ruled));
    expect(await migrate(before, [partOne, partTwo, check])).toEqual(passed(ruled));
  });

  it('writes only the ruled genes, keeps everything else a row holds, and a second run writes no row', async () => {
    const custom = {
      customSetting: true,
      allowedAlleles: { W_DominantWhite: ['w/w'], TO_Tobiano: ['to/to', 'TO/TO'], xOther: ['x/x'] },
      alleleWeights: {
        W_DominantWhite: { 'w/w': 1 },
        TO_Tobiano: { 'to/to': 0.4, 'TO/TO': 0.6 },
        xOther: { 'x/x': 1 },
      },
    };
    const before = new Map([...whitePatternBreeds, 'otherBreed'].map(name => [name, custom]));
    const after = new Map([...before].map(([name]) => [name, custom]));
    whitePatternBreeds.forEach(name => after.set(name, profileAt(name, 'seed', custom)));
    expect(await migrate(before)).toEqual(passed(after));
  });

  describe('a new database', () => {
    it('passes on an empty table', async () => {
      expect(await migrate(new Map())).toEqual(passed(new Map()));
    });

    it('passes while it holds only the breeds that migrations add, and gives those their genes', async () => {
      const before = rowsAt('before', addedByMigrations).set('Guoxia', { allowedAlleles: {}, alleleWeights: {} });
      const after = rowsAt('seed', addedByMigrations).set('Guoxia', before.get('Guoxia'));
      expect(await migrate(before)).toEqual(passed(after));
    });

    it('still stops when a breed that a migration added is broken', async () => {
      const before = rowsAt('seed', addedByMigrations).set('Connemara pony', {});
      const { message, after } = await migrate(before);
      expect(message).toContain(
        'seed files. Connemara pony: alleleWeights is missing, allowedAlleles is missing. To repair',
      );
      expect(after).toEqual(before);
    });
  });

  describe.each(whitePatternBreeds)('%s', name => {
    it.each(faults)('stops on %s, names only this breed, and writes nothing', async (_label, broken, fault) => {
      // The other nineteen are rows the migration can put right: they must go back too.
      const before = rowsAt('before');
      before.set(name, broken(before.get(name)));
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: ${fault}. To repair`);
      expect(message).toContain('syncBreedGeneticProfiles.mjs --apply --insert-missing');
      expect(message).toContain(`--rolled-back ${check};`);
      expect(after).toEqual(asStored(before));
    });

    it('stops when its row is absent although the breeds were loaded', async () => {
      const before = rowsAt('before');
      before.delete(name);
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: no breed has this name. To repair`);
      expect(after).toEqual(before);
    });
  });

  it.each(['Menorquín horse', 'Selle Français'])('stops when %s is stored under another spelling', async name => {
    for (const spelling of [name.normalize('NFD'), name.normalize('NFD').replace(/\p{M}/gu, '')]) {
      const before = rowsAt('before');
      before.set(spelling, before.get(name));
      before.delete(name);
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: no breed has this name. To repair`);
      expect(after).toEqual(before);
    }
  });

  it.each(broughtBySeedLoad)(
    'knows a loaded table by %s alone, and names the nineteen absent breeds at once',
    async name => {
      const { message } = await migrate(rowsAt('before', [name]));
      for (const other of whitePatternBreeds) {
        expect([other, message?.includes(`${other}: no breed has this name`)]).toEqual([other, other !== name]);
      }
    },
  );

  it('stops where part one passed over a broken breed and still succeeded', async () => {
    const before = rowsAt('before').set('Adaev', { allowedAlleles: {}, alleleWeights: null });
    before.delete('Lusitano');
    const { message, after } = await migrate(before, [partOne, check]);
    expect(message).toContain(
      'seed files. Adaev: alleleWeights is null, not an object, allowedAlleles does not hold the ruled values; ' +
        'Lusitano: no breed has this name. To repair',
    );
    expect(after.get('Adaev')).toEqual(before.get('Adaev'));
    // Part one did its work on the healthy rows, and the check took none of it back.
    expect(after.get('Percheron')).toEqual(profileAt('Percheron', 'after'));
  });
});
