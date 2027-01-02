/**
 * The check that the ruled genes reached their 25 breeds (Equoria-0nmvf and Equoria-nmnbp; Codex 0nmvf-r1 and nmnbp-r1). The
 * migrations that wrote them pass over a breed whose stored profile is broken, and their own checks pass over a partly filled
 * database. The follow-up migration puts the ruled genes right where only they are wrong, and otherwise stops the deploy,
 * names each breed and its fault, and writes nothing.
 * A new database holds only the breeds that migrations insert, and passes. As soon as it holds any other breed, the seed load
 * has begun, and every one of the 25 must be there. breedsAddedByMigrations.test.mjs keeps the migration's list of those
 * breeds complete.
 * Equoria-bbxnj (Q-DESK-969 A; authorises this change). Old contract: the values this check rules are today's seed files. New
 * contract: a later migration gives the Thoroughbred two more white genes, so this check leaves the values that hold at its
 * place in the order ('ruled' below); for the other 24 breeds that is still the seed file.
 * Equoria-dklvd.4 (chat-1230-no-foal-only-colors; authorises this change). Old contract: only the Thoroughbred is past this check.
 * New contract: the Percheron is too, because a later migration sells two copies of its W20; the other 23 still are the seed file.
 * Equoria-dklvd.1 (same ruling; authorises this change). Old contract: two breeds are past this check. New contract: 19 are,
 * because 18 breeds sell two copies of W20; the six in `sameAsSeed` still are the seed file. Then 20 are: the Menorquín horse too
 * sells two copies, in a later migration of the same bead; five still are the seed file.
 * Real database (equoria_test or its private lane), the real migration files, no mocks. Broken rows live in a temporary table
 * that hides the real one and goes away with its transaction.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { loadBreedSourceRows, syncBreedGeneticProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { breedsAddedBefore } from './breedMigrationCorrections.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { whitePatternCheckedState, whitePatternContract, whitePatternPartTwo } from './breedWhitePatternsContract.mjs';

const partOne = '20261228140000_breed_white_patterns_part_one';
const partTwo = '20261228160000_breed_white_patterns_part_two';
const move = '20261228120000_breed_gene_moves_to_its_breeds';
const moveCheck = '20261228150000_breed_gene_move_is_complete';
const check = '20261228210000_ruled_breed_genes_are_complete';
const migrationsDir = fileURLToPath(new URL('../../../../packages/database/prisma/migrations/', import.meta.url));
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error. The older files
// wrap themselves in BEGIN/COMMIT; the tests already run them inside a transaction.
const sqlOf = dir => {
  const path = join(migrationsDir, dir, 'migration.sql');
  return existsSync(path) ? readFileSync(path, 'utf8').replace(/^(BEGIN|COMMIT);$/gm, '') : 'SELECT 1;';
};

// The brindle rulings (Equoria-nmnbp; Q-DESK-760, Q-DESK-1207 B and Q-DESK-946 C), written out; the older weights are made up.
const plain = { pairs: ['n/n'], weights: { 'n/n': 1 } };
const rarely = { pairs: ['n/n', 'br1/n'], weights: { 'n/n': 0.995, 'br1/n': 0.005 } };
const everyOther = { pairs: ['n/n', 'br1/n'], weights: { 'n/n': 0.5, 'br1/n': 0.5 } };
const brindleContract = {
  'American Paint Horse': { BR1_Brindle1: { before: plain, after: rarely } },
  'American Quarter Horse': { BR1_Brindle1: { before: plain, after: rarely } },
  'Noriker horse': { BR1_Brindle1: { before: everyOther, after: plain } },
  Quarab: { BR1_Brindle1: { before: plain, after: rarely } },
};
const ruledContract = {
  ...whitePatternContract,
  'Icelandic horse': whitePatternPartTwo['Icelandic horse'],
  ...brindleContract,
};
const ruledBreeds = Object.keys(ruledContract).sort();
/** The breeds whose ruled genes no later migration changes; each of the other 20 has a newer value for one of them. */
const sameAsSeed = ['American Paint Horse', 'American Quarter Horse', 'Icelandic horse', 'Noriker horse', 'Quarab'];
const changedLater = ruledBreeds.filter(name => !sameAsSeed.includes(name));
const ruledState = (name, locus) => brindleContract[name]?.[locus].after ?? whitePatternCheckedState(name, locus);

// What a new database holds before the seed load, read from the migrations that run before this one.
const addedByMigrations = breedsAddedBefore(
  readdirSync(migrationsDir)
    .filter(dir => /^\d+_/.test(dir))
    .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') })),
  check,
);
const ruledAndAdded = ruledBreeds.filter(name => addedByMigrations.includes(name));
const broughtBySeedLoad = ruledBreeds.filter(name => !addedByMigrations.includes(name));

const copyOf = value => JSON.parse(JSON.stringify(value));
const seeds = new Map(ruledBreeds.map(name => [name, readBreed(name)]));

/** The breed's profile with its ruled genes as they were before part one, or as this check rules them. */
const profileAt = (name, moment, base = seeds.get(name).profile) => {
  const profile = copyOf(base);
  for (const [locus, contract] of Object.entries(ruledContract[name])) {
    const { pairs, weights } = moment === 'ruled' ? ruledState(name, locus) : contract[moment];
    profile.allowedAlleles[locus] = copyOf(pairs);
    profile.alleleWeights[locus] = copyOf(weights);
  }
  return profile;
};
const rowsAt = (moment, names = ruledBreeds) => new Map(names.map(name => [name, profileAt(name, moment)]));
const emptyProfile = { allowedAlleles: {}, alleleWeights: {} };
/** Rows for these breeds as they are once this check has passed; the genes of a breed that is not ruled do not matter here. */
const loadedRows = names =>
  new Map(names.map(name => [name, seeds.has(name) ? profileAt(name, 'ruled') : copyOf(emptyProfile)]));
const asStored = rows => new Map([...rows].map(([name, profile]) => [name, profile ?? null]));

class RollBack extends Error {}

const readRows = async tx => {
  const rows = await tx.$queryRaw`SELECT "name", "breedGeneticProfile" AS "profile" FROM "breeds"`;
  return new Map(rows.map(({ name, profile }) => [name, profile]));
};
/** Where each row version sits: a row that is written again, even with the same values, moves. */
const rowVersions = async tx =>
  JSON.stringify(await tx.$queryRaw`SELECT "name", "ctid"::text AS "at" FROM "breeds" ORDER BY "name"`);

/** A temporary breeds table that holds `rows`. An undefined profile is stored as SQL NULL, a null one as JSON null. */
const createRows = async (tx, rows) => {
  const input = JSON.stringify([...rows].map(([name, profile]) => ({ name, text: JSON.stringify(profile) })));
  await tx.$executeRaw`CREATE TEMP TABLE "breeds" (
    "id" int GENERATED ALWAYS AS IDENTITY, "name" text UNIQUE, "defaultTrait" text, "breedGeneticProfile" jsonb
  ) ON COMMIT DROP`;
  await tx.$executeRaw`INSERT INTO "breeds" ("name", "breedGeneticProfile")
    SELECT "row" ->> 'name', ("row" ->> 'text')::jsonb FROM jsonb_array_elements(${input}::jsonb) AS "row"`;
};
/** Runs one migration twice; returns its error message, if any, and leaves the rows as a failed deploy would. */
const runTwice = async (tx, dir) => {
  const sql = sqlOf(dir);
  await tx.$executeRaw`SAVEPOINT "beforeCheck"`;
  try {
    await tx.$executeRawUnsafe(sql);
    const first = await rowVersions(tx);
    await tx.$executeRawUnsafe(sql);
    return { message: null, secondRunWrote: (await rowVersions(tx)) !== first };
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeCheck"`;
    return { message: error.message, secondRunWrote: null };
  }
};
/** Runs the migrations in order on a temporary table that holds `rows`, then the last one again. */
const migrate = (rows, dirs = [check]) =>
  prisma.$transaction(
    async tx => {
      await createRows(tx, rows);
      for (const dir of dirs.slice(0, -1)) {
        await tx.$executeRawUnsafe(sqlOf(dir));
      }
      return { ...(await runTwice(tx, dirs.at(-1))), after: await readRows(tx) };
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

describe('the check after the ruled genes of 25 breeds (Equoria-0nmvf, Equoria-nmnbp)', () => {
  const rows = new Map();

  beforeAll(async () => {
    const found = await prisma.breed.findMany({
      where: { name: { in: ruledBreeds } },
      select: { id: true, name: true, breedGeneticProfile: true },
    });
    found.forEach(row => rows.set(row.name, row));
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('for 5 of the 25 breeds the values it rules are still the seed file', () => {
    expect(changedLater).toHaveLength(20);
    const newer = ruledBreeds.filter(
      name => JSON.stringify(profileAt(name, 'ruled')) !== JSON.stringify(seeds.get(name).profile),
    );
    expect(newer).toEqual(changedLater);
  });

  it('accepts the real tables as they are at its place in the order, and writes no row in them', async () => {
    expect(existsSync(join(migrationsDir, check))).toBe(true);
    expect(rows.size).toBe(25);
    await expect(
      prisma.$transaction(
        async tx => {
          for (const name of changedLater) {
            await tx.breed.update({
              where: { id: rows.get(name).id },
              data: { breedGeneticProfile: profileAt(name, 'ruled') },
            });
          }
          const before = await rowVersions(tx);
          await tx.$executeRawUnsafe(sqlOf(check));
          expect(await rowVersions(tx)).toBe(before);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('turns older rows in the real tables into the ruled ones, and changes no horse and no other breed', async () => {
    const carrierBreed = rows.get('Thoroughbred');
    const colorGenotype = {
      ...generateGenotype(carrierBreed.breedGeneticProfile, seededRng(20281720)),
      W_DominantWhite: 'W3/w',
    };
    const otherBreeds = tx =>
      tx.$queryRaw`SELECT count(*)::int AS "count",
          md5(string_agg("id" || "breedGeneticProfile"::text, ',' ORDER BY "id")) AS "sum"
        FROM "breeds" WHERE NOT ("name" = ANY(${ruledBreeds}))`;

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
          for (const name of ruledBreeds) {
            expect([name, stored.get(name)]).toEqual([name, profileAt(name, 'ruled')]);
          }
          expect(await tx.horse.findUnique({ where: { id } })).toEqual(horseBefore);
          expect(await otherBreeds(tx)).toEqual(othersBefore);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('accepts what the earlier migrations leave, and writes no row there', async () => {
    const before = rowsAt('before');
    const ruled = rowsAt('ruled');
    const earlier = [move, partOne, moveCheck, partTwo];
    expect((await migrate(before, earlier)).after).toEqual(ruled);
    expect(await migrate(ruled)).toEqual(passed(ruled));
    expect(await migrate(before, [...earlier, check])).toEqual(passed(ruled));
  });

  it('writes only the ruled genes, keeps everything else a row holds, and a second run writes no row', async () => {
    const custom = {
      customSetting: true,
      allowedAlleles: {
        W_DominantWhite: ['w/w'],
        TO_Tobiano: ['to/to', 'TO/TO'],
        BR1_Brindle1: ['n/n', 'br1/br1'],
        xOther: ['x/x'],
      },
      alleleWeights: {
        W_DominantWhite: { 'w/w': 1 },
        TO_Tobiano: { 'to/to': 0.4, 'TO/TO': 0.6 },
        BR1_Brindle1: { 'n/n': 0.3, 'br1/br1': 0.7 },
        xOther: { 'x/x': 1 },
      },
    };
    const before = new Map([...ruledBreeds, 'otherBreed'].map(name => [name, custom]));
    const after = new Map([...before].map(([name]) => [name, custom]));
    ruledBreeds.forEach(name => after.set(name, profileAt(name, 'ruled', custom)));
    expect(await migrate(before)).toEqual(passed(after));
  });

  describe('a new database', () => {
    it('passes on an empty table', async () => {
      expect(await migrate(new Map())).toEqual(passed(new Map()));
    });

    it('passes while it holds only the breeds that migrations add, and gives those their genes', async () => {
      expect(ruledAndAdded).toEqual(['American Miniature Horse', 'Chincoteague pony', 'Connemara pony', 'Gypsy horse']);
      const before = new Map([...loadedRows(addedByMigrations), ...rowsAt('before', ruledAndAdded)]);
      expect(await migrate(before)).toEqual(passed(loadedRows(addedByMigrations)));
    });

    it.each(ruledAndAdded)('stops when a migration added %s and it is gone again', async name => {
      const before = loadedRows(addedByMigrations.filter(added => added !== name));
      const { message, after } = await migrate(before);
      expect(message).toContain(`seed files. ${name}: no breed has this name. To repair`);
      expect(after).toEqual(before);
    });

    it('still stops when a breed that a migration added is broken', async () => {
      const before = loadedRows(addedByMigrations).set('Connemara pony', {});
      const { message, after } = await migrate(before);
      expect(message).toContain(
        'seed files. Connemara pony: alleleWeights is missing, allowedAlleles is missing. To repair',
      );
      expect(after).toEqual(before);
    });
  });

  describe.each(ruledBreeds)('%s', name => {
    it.each(faults)('stops on %s, names only this breed, and writes nothing', async (_label, broken, fault) => {
      // The other 24 are rows the migration can put right: they must go back too.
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

  describe('a partly filled database', () => {
    const absentFrom = message => ruledBreeds.filter(name => message?.includes(`${name}: no breed has this name`));
    let fileOrder;

    beforeAll(async () => {
      fileOrder = [...(await loadBreedSourceRows()).keys()];
    });

    // The import runs the files in this order. Abaga is the first breed that no migration inserts.
    it.each([
      'Abaga',
      'Abyssinian',
      'Adaev',
      'American Indian Horse',
      'Appaloosa',
      'Icelandic horse',
      'Selle Français',
    ])('stops after an import that ended with %s, and names every breed it did not reach', async last => {
      const reached = fileOrder.slice(0, fileOrder.indexOf(last) + 1);
      const before = loadedRows([...new Set([...addedByMigrations, ...reached])]);
      const { message, after } = await migrate(before);
      expect(absentFrom(message)).toEqual(ruledBreeds.filter(name => !before.has(name)));
      expect(absentFrom(message)).toContain('Thoroughbred');
      expect(after).toEqual(before);
    });

    it('stops when the American Paint Horse and the Thoroughbred are absent after Abaga (Codex nmnbp-r1)', async () => {
      const { message } = await migrate(loadedRows([...addedByMigrations, 'Abaga']));
      for (const name of [...Object.keys(brindleContract), 'Freiberger', 'Icelandic horse', 'Thoroughbred']) {
        expect(absentFrom(message)).toContain(name);
      }
    });

    it('stops when all 25 are absent from an otherwise full table, also when only the seed load brings them', async () => {
      const others = fileOrder.filter(name => !ruledBreeds.includes(name));
      expect(others.length).toBeGreaterThan(400);
      expect(absentFrom((await migrate(loadedRows(others))).message)).toEqual(ruledBreeds);
      expect(absentFrom((await migrate(loadedRows([...others, ...ruledAndAdded]))).message)).toEqual(broughtBySeedLoad);
    });

    it('stops on any one breed that no migration inserts, also one that has no seed file', async () => {
      const others = fileOrder.filter(name => !ruledBreeds.includes(name) && !addedByMigrations.includes(name));
      for (const name of [others[0], others.at(-1), 'Part-Arabian']) {
        expect(absentFrom((await migrate(loadedRows([name]))).message)).toEqual(ruledBreeds);
      }
    });
  });

  describe('a breed stored under another spelling', () => {
    const plainLetters = name => name.normalize('NFD').replace(/\p{M}/gu, '');
    const spellings = [
      ['Menorquín horse', 'Menorquin horse'],
      ['Menorquín horse', 'Menorquín horse'.normalize('NFD')],
      ['Selle Français', 'Selle Francais'],
      ['Selle Français', 'Selle Français'.normalize('NFD')],
      ['Selle Français', ' SELLE FRANÇAIS '],
      ['American Paint Horse', 'American Paint horse'],
      ['Connemara pony', 'Connemara Pony'],
      // Codex 0nmvf-r1 and nmnbp-r1: spaces that SQL's btrim and JavaScript's trim treat differently.
      ['Selle Français', '\u2003Selle Français'],
      ['American Paint Horse', 'American Paint Horse\u2003'],
      ['American Paint Horse', 'American\u00a0Paint  Horse'],
      ['Thoroughbred', '\ufeffThoroughbred\u200b'],
      // The same reviews, next round: a mark that only turns the writing direction, which no screen shows.
      ['Adaev', 'Adaev\u200e'],
      ['American Paint Horse', 'American Paint Horse\u200e'],
      ['Icelandic horse', 'Icelandic\u200e horse'],
    ];
    const sync = async tx => {
      const rows = await loadBreedSourceRows();
      return syncBreedGeneticProfiles(tx, {
        profiles: new Map([...rows].map(([name, row]) => [name, row.profile])),
        defaultTraits: new Map([...rows].map(([name, row]) => [name, row.defaultTrait])),
        apply: true,
        insertMissing: true,
      });
    };

    it.each(spellings)('stops when %s is stored as "%s", and its printed steps end the stop', async (name, stored) => {
      const noSpaces = text =>
        plainLetters(text)
          .replace(/[\s\u200b\u200e]/g, '')
          .toLowerCase();
      expect(noSpaces(stored)).toBe(noSpaces(name));
      await prisma.$transaction(
        async tx => {
          const before = rowsAt('before');
          before.set(stored, before.get(name));
          before.delete(name);
          await createRows(tx, before);
          const [{ id }] = await tx.$queryRaw`SELECT "id" FROM "breeds" WHERE "name" = ${stored}`;
          const rename = `UPDATE "breeds" SET "name" = '${name}' WHERE "id" = ${id};`;

          const { message } = await runTwice(tx, check);
          expect(message).toContain(
            `seed files. ${name}: no breed has this name, but row ${id} is named '${stored}'. To repair: first rename`,
          );
          expect(message).toContain(rename);
          expect(await readRows(tx)).toEqual(before);

          // The sync alone does not help: it will not add a second breed of nearly the same name.
          expect((await sync(tx)).nearDuplicates).toEqual([{ file: name, db: stored }]);
          expect((await runTwice(tx, check)).message).toContain(rename);

          await tx.$executeRawUnsafe(message.match(/UPDATE "breeds" SET "name" = .*? WHERE "id" = \d+;/)[0]);
          expect((await sync(tx)).nearDuplicates).toEqual([]);
          expect(await runTwice(tx, check)).toEqual({ message: null, secondRunWrote: false });
          const [renamed] = await tx.$queryRaw`SELECT "id", "breedGeneticProfile" AS "profile"
            FROM "breeds" WHERE "name" = ${name}`;
          expect(renamed).toEqual({ id, profile: profileAt(name, 'ruled') });
        },
        { timeout: 60000 },
      );
    });

    // Codex 0nmvf-r1 and nmnbp-r1: horses that point at the second row keep breeding from its old genes.
    it.each([
      ['Selle Français', 'Selle Francais'],
      ['American Paint Horse', 'American Paint horse'],
      ['Connemara pony', 'Connemara pony\u2003'],
      ['Adaev', 'ADAEV'],
      ['Adaev', 'Adaev\u200e'],
      ['American Paint Horse', 'American Paint Horse\u200e'],
      ['Icelandic horse', 'Icelandic\u200e horse'],
    ])('stops when %s is stored and "%s" too, and writes nothing', async (name, stored) => {
      const before = rowsAt('before').set(stored, profileAt(name, 'before'));
      const { message, after } = await migrate(before);
      expect(message).toMatch(
        new RegExp(
          `seed files\\. ${name}: the breed is also stored under another spelling: row \\d+ is named '${stored}'\\. To repair: first move`,
        ),
      );
      expect(message).not.toContain('SET "name"');
      expect(after).toEqual(before);
    });

    it('names a second spelling next to another fault of the same breed', async () => {
      const before = rowsAt('ruled').set('Adaev', {}).set('ADAEV', {});
      const { message } = await migrate(before);
      expect(message).toMatch(
        /Adaev: alleleWeights is missing, allowedAlleles is missing, the breed is also stored under another spelling: row \d+ is named 'ADAEV'\. To repair/,
      );
    });

    it('prints steps that move everything to the right row of the real tables and end the stop', async () => {
      const kept = rows.get('Selle Français');
      await expect(
        prisma.$transaction(
          async tx => {
            const extra = await tx.breed.create({
              data: { name: 'Selle Francais', breedGeneticProfile: profileAt('Selle Français', 'before') },
            });
            const { id: horseId } = await createTestHorse(tx, {
              name: '0nmvf second spelling',
              sex: 'Mare',
              dateOfBirth: new Date('2020-01-01'),
              breedId: extra.id,
            });
            const { message } = await runTwice(tx, check);
            expect(message).toContain('BEGIN; ');
            const [, printed] = message.match(/BEGIN; (.*?) COMMIT;/);
            const steps = printed.match(/[^;]+;/g).map(step => step.trim());
            // Old contract: the moves come first. New contract (Codex 0nmvf-r1 and 5faem-r1): the extra row is locked before
            // them, or a horse born in between loses its breed. Then every table that points at a breed is moved, then it goes.
            expect(steps[0]).toBe(`SELECT "id" FROM "breeds" WHERE "id" = ${extra.id} FOR UPDATE;`);
            const references = await tx.$queryRaw`SELECT "conrelid"::regclass::text AS "table"
              FROM "pg_constraint" WHERE "contype" = 'f' AND "confrelid" = '"breeds"'::regclass ORDER BY 1`;
            expect(references.length).toBeGreaterThanOrEqual(3);
            expect(steps.slice(1, -1).map(step => step.match(/^UPDATE (\S+) SET/)?.[1])).toEqual(
              references.map(({ table }) => table),
            );
            expect(steps.at(-1)).toBe(`DELETE FROM "breeds" WHERE "id" = ${extra.id};`);
            for (const step of steps) {
              await tx.$executeRawUnsafe(step);
            }
            expect(await runTwice(tx, check)).toEqual({ message: null, secondRunWrote: false });
            expect((await tx.horse.findUnique({ where: { id: horseId } })).breedId).toBe(kept.id);
            expect(await tx.breed.findUnique({ where: { id: extra.id } })).toBeNull();
            throw new RollBack();
          },
          { timeout: 20000 },
        ),
      ).rejects.toThrow(RollBack);
    });

    it('part two lets both spellings of its breed pass, and the check behind it stops', async () => {
      const before = rowsAt('before').set('Icelandic Horse', {});
      expect((await migrate(before, [partTwo])).message).toBeNull();
      expect((await migrate(before, [partTwo, check])).message).toContain(
        'Icelandic horse: the breed is also stored under another spelling',
      );
    });

    it('names both rows when two are close, and prints no rename for a breed that is only absent', async () => {
      const before = rowsAt('before').set('Selle Francais', {}).set('selle francais', {});
      before.delete('Selle Français');
      before.delete('Lusitano');
      const { message } = await migrate(before);
      expect(message).toMatch(
        /Lusitano: no breed has this name; Selle Français: no breed has this name, but row \d+ is named 'Selle Francais' and row \d+ is named 'selle francais'\. To repair/,
      );
      expect(message.match(/UPDATE "breeds" SET "name" = '[^']*'/g)).toEqual([
        'UPDATE "breeds" SET "name" = \'Selle Français\'',
        'UPDATE "breeds" SET "name" = \'Selle Français\'',
      ]);
    });
  });

  it.each(broughtBySeedLoad)('knows a loaded table by %s alone, and names the 24 absent breeds at once', async name => {
    const { message } = await migrate(rowsAt('before', [name]));
    for (const other of ruledBreeds) {
      expect([other, message?.includes(`${other}: no breed has this name`)]).toEqual([other, other !== name]);
    }
  });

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
