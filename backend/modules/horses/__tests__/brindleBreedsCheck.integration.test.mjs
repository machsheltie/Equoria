/**
 * The check that follows the brindle move (Equoria-nmnbp, Codex nmnbp-r1). The move itself passes over a breed whose stored
 * profile is broken and still succeeds, so the stored row could differ from its seed file unnoticed. The follow-up migration
 * puts the gene right where only the gene is wrong, and otherwise stops the deploy, naming each breed and its fault.
 * Real database (equoria_test or its private lane), the real migration file, no mocks. Broken rows live in a temporary table
 * that hides the real one and goes away with its transaction.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const gene = 'BR1_Brindle1';
const breedNames = ['American Paint Horse', 'American Quarter Horse', 'Noriker horse', 'Quarab'];
const baseLoadBreed = 'Thoroughbred';
const checkPath = join(
  repoRoot,
  'packages/database/prisma/migrations/20261228150000_breed_gene_move_is_complete/migration.sql',
);
// Before the migration exists, SELECT 1 keeps the red run an assertion failure rather than a file-load error.
const checkSql = existsSync(checkPath) ? readFileSync(checkPath, 'utf8') : 'SELECT 1;';
const copyOf = value => JSON.parse(JSON.stringify(value));
const seeds = new Map(
  breedNames.map(name => {
    const file = `${name}.txt`;
    const text = readFileSync(join(repoRoot, 'backend/data/breeds', file), 'utf8');
    return [name, parseBreedSourceFile(text, file).profile];
  }),
);
const seedRows = () => new Map(breedNames.map(name => [name, copyOf(seeds.get(name))]));
const changedSeed = (name, change) => {
  const profile = copyOf(seeds.get(name));
  change(profile);
  return profile;
};

class RollBack extends Error {}

const readRows = async tx => {
  const rows = await tx.$queryRaw`SELECT "name", "breedGeneticProfile" AS "profile" FROM "breeds"`;
  return new Map(rows.map(({ name, profile }) => [name, profile]));
};

/**
 * Runs the check on a temporary breeds table holding `rows`; returns its error message, if any, and the rows after it.
 * `followUp`, if given, works on the same table afterwards.
 */
const runCheckOn = (rows, passes = 1, followUp = null) =>
  prisma.$transaction(
    async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" (
        "name" text UNIQUE, "breedGeneticProfile" jsonb, "id" int GENERATED ALWAYS AS IDENTITY
      ) ON COMMIT DROP`;
      for (const [name, profile] of rows) {
        const text = profile === undefined ? null : JSON.stringify(profile);
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${text}::jsonb)`;
      }
      await tx.$executeRaw`SAVEPOINT "beforeCheck"`;
      let message = null;
      try {
        for (let pass = 0; pass < passes; pass++) {
          await tx.$executeRawUnsafe(checkSql);
        }
      } catch (error) {
        message = error.message;
        await tx.$executeRaw`ROLLBACK TO SAVEPOINT "beforeCheck"`;
      }
      const result = { message, after: await readRows(tx) };
      await followUp?.(tx, result);
      return result;
    },
    { timeout: 20000 },
  );

const faults = [
  ['no profile', () => undefined, 'the profile is missing'],
  ['a null profile', () => null, 'the profile is null, not an object'],
  ['a list for a profile', () => [], 'the profile is array, not an object'],
  ['an empty profile', () => ({}), 'alleleWeights is missing, allowedAlleles is missing'],
  [
    'no allowed pairs',
    name =>
      changedSeed(name, profile => {
        delete profile.allowedAlleles;
      }),
    'allowedAlleles is missing',
  ],
  [
    'null weights',
    name =>
      changedSeed(name, profile => {
        profile.alleleWeights = null;
      }),
    'alleleWeights is null, not an object',
  ],
  [
    'a list for weights',
    name =>
      changedSeed(name, profile => {
        profile.alleleWeights = [];
      }),
    'alleleWeights is array, not an object',
  ],
];

describe('the check after the brindle move (Equoria-nmnbp)', () => {
  let realRows;

  beforeAll(async () => {
    realRows = await readRows(prisma);
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('accepts the real database and changes no row in it', async () => {
    expect(realRows.size).toBeGreaterThan(400);
    await expect(
      prisma.$transaction(
        async tx => {
          await tx.$executeRawUnsafe(checkSql);
          expect(await readRows(tx)).toEqual(realRows);
          throw new RollBack();
        },
        { timeout: 20000 },
      ),
    ).rejects.toThrow(RollBack);
  });

  it('puts the gene right where only the gene is wrong, and touches nothing else', async () => {
    const rows = seedRows();
    rows.get('Noriker horse').allowedAlleles[gene] = ['n/n', 'br1/n'];
    rows.get('American Quarter Horse').alleleWeights[gene] = { 'n/n': 1 };
    delete rows.get('Quarab').allowedAlleles[gene];
    delete rows.get('Quarab').alleleWeights[gene];
    rows.set(baseLoadBreed, { allowedAlleles: { [gene]: ['n/n'] }, alleleWeights: null });
    const { message, after } = await runCheckOn(rows, 2);
    expect(message).toBeNull();
    expect(after).toEqual(new Map([...seeds, [baseLoadBreed, rows.get(baseLoadBreed)]]));
  });

  it('passes, and keeps, another gene that a different migration changes in these breeds', async () => {
    const rows = seedRows();
    for (const profile of rows.values()) {
      profile.allowedAlleles.madeUpGene = ['x/x', 'X/x'];
      profile.alleleWeights.madeUpGene = { 'x/x': 0.5, 'X/x': 0.5 };
    }
    const { message, after } = await runCheckOn(rows);
    expect(message).toBeNull();
    expect(after).toEqual(rows);
  });

  it('passes on an empty table, and on one that holds only breeds the migrations themselves add', async () => {
    expect(await runCheckOn(new Map())).toEqual({ message: null, after: new Map() });
    const onlyAdded = new Map([['Guoxia', { allowedAlleles: {}, alleleWeights: {} }]]);
    expect(await runCheckOn(onlyAdded)).toEqual({ message: null, after: onlyAdded });
  });

  describe.each(breedNames)('%s', name => {
    it.each(faults)('stops on %s, names the breed and the fault, and writes nothing', async (_label, broken, fault) => {
      const rows = seedRows();
      rows.set(name, broken(name));
      // A second row that the check could put right: it must go back too.
      const other = breedNames.find(candidate => candidate !== name);
      rows.get(other).alleleWeights[gene] = {};
      const { message, after } = await runCheckOn(rows);
      expect(message).toContain(`${name}: ${fault}`);
      expect(message).not.toContain(`${other}:`);
      expect(message).toContain('syncBreedGeneticProfiles.mjs --apply --insert-missing');
      expect(after).toEqual(new Map([...rows].map(([key, profile]) => [key, profile ?? null])));
    });

    it('stops when its row is absent although the breeds were loaded', async () => {
      const rows = seedRows();
      rows.delete(name);
      const { message, after } = await runCheckOn(rows);
      expect(message).toContain(`${name}: no breed has this name`);
      expect(after).toEqual(rows);
    });
  });

  // Same fault as Codex 5faem-r1: the seed command never adds a second breed of nearly the same name.
  it.each([
    ['American Paint Horse', 'American Paint horse'],
    ['Noriker horse', 'Noriker  horse'],
    ['Quarab', 'Quarab\u2003'],
    ['Quarab', 'Quarab\u200e'],
  ])('stops when %s is stored as "%s"; the printed rename ends the stop and keeps the id', async (name, stored) => {
    const rows = seedRows();
    rows.set(stored, rows.get(name));
    rows.delete(name);
    await runCheckOn(rows, 1, async (tx, { message, after }) => {
      const [{ id }] = await tx.$queryRaw`SELECT "id" FROM "breeds" WHERE "name" = ${stored}`;
      const rename = `UPDATE "breeds" SET "name" = '${name}' WHERE "id" = ${id};`;
      expect(message).toContain(
        `seed files. ${name}: no breed has this name, but row ${id} is named '${stored}'. To repair: first rename`,
      );
      expect(message.match(/UPDATE "breeds" SET "name" = .*? WHERE "id" = \d+;/g)).toEqual([rename]);
      expect(after).toEqual(rows);
      await tx.$executeRawUnsafe(rename);
      await tx.$executeRawUnsafe(checkSql);
      const [renamed] = await tx.$queryRaw`SELECT "id", "breedGeneticProfile" AS "profile"
        FROM "breeds" WHERE "name" = ${name}`;
      expect(renamed).toEqual({ id, profile: seeds.get(name) });
    });
    expect.assertions(4);
  });

  it('names every faulty breed at once, also when all four are absent from a loaded table', async () => {
    const { message } = await runCheckOn(new Map([[baseLoadBreed, {}]]));
    for (const name of breedNames) {
      expect(message).toContain(`${name}: no breed has this name`);
    }
    expect(message).not.toContain(`${baseLoadBreed}:`);
  });
});
