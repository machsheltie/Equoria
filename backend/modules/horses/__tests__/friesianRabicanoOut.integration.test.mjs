/**
 * No Rabicano in the Friesian and the Arabo-Friesian, against the real database (Equoria-zdn5o; owner rulings Q-DESK-680
 * and Q-DESK-760: a modifier with no pure-breed evidence comes out). The Friesian Sporthorse keeps it, because its
 * society accepts all markings (Q-DESK-1091 A).
 *
 * The data-only migration 20261226208000_friesian_arabo_friesian_rabicano_out turns the two prior rows into their seed
 * rows, twice over, without touching any other breed, key or horse. The other side of the comparison is every breed seed
 * file. The old value was read from the two seed files before this change and is typed here, never derived from today's
 * seed. Real database (a private lane or equoria_test), real SQL, no mocks.
 */
import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateBooleanModifiers } from '../services/markingBooleanModifiers.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261226208000_friesian_arabo_friesian_rabicano_out/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^--.*$/gm, '')
  .replace(/^(BEGIN|COMMIT);\r?$/gm, '')
  .split(/;\r?$/m)
  .map(statement => statement.trim())
  .filter(Boolean);

// Old contract: both seeds held this. New contract: 0, and the other three modifiers stay as typed.
const oldRabicano = 0.03;
const approvedModifiers = { sooty: 0.1, flaxen: 0, pangare: 0.03, rabicano: 0 };
const changedBreeds = ['Arabo-Friesian', 'Friesian'];
const keepingBreed = 'Friesian Sporthorse';
const memoryLimitBytes = 1.5 * 1024 * 1024 * 1024;

const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile(seedProfile) {
  const previous = copyOf(seedProfile);
  previous.booleanModifiersPrevalence.rabicano = oldRabicano;
  return previous;
}

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryLimitBytes);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Rabicano out of the Friesian and the Arabo-Friesian', () => {
  it('has one committed statement, and no line of it names the horses table', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(sql).not.toContain('"horses"');
  });

  it('the two database rows are their seed files, without Rabicano, and the Friesian Sporthorse keeps it', async () => {
    const seeds = await loadBreedSourceRows();
    const rows = await prisma.breed.findMany({
      where: { name: { in: [...changedBreeds, keepingBreed] } },
      select: { name: true, breedGeneticProfile: true },
    });
    const profiles = new Map(rows.map(row => [row.name, row.breedGeneticProfile]));
    for (const name of changedBreeds) {
      expect([name, profiles.get(name)]).toEqual([name, seeds.get(name).profile]);
      expect([name, profiles.get(name).booleanModifiersPrevalence]).toEqual([name, approvedModifiers]);
    }
    expect(profiles.get(keepingBreed).booleanModifiersPrevalence.rabicano).toBe(oldRabicano);
  });

  it('turns the two old rows into the seeds, changes nothing on a second run, and leaves every other breed alone', async () => {
    const seeds = await loadBreedSourceRows();
    expect(seeds.get(keepingBreed).profile.booleanModifiersPrevalence.rabicano).toBe(oldRabicano);
    const rowFor = ([name, { profile }], index, profileOf) => ({
      id: index,
      name,
      breedGeneticProfile: profileOf(name, profile),
    });
    const entries = [...seeds];
    const before = entries.map((entry, index) =>
      rowFor(entry, index, (name, profile) => (changedBreeds.includes(name) ? priorProfile(profile) : profile)),
    );
    const wanted = entries.map((entry, index) => rowFor(entry, index, (name, profile) => profile));
    expect(before.filter((row, index) => JSON.stringify(row) !== JSON.stringify(wanted[index]))).toHaveLength(2);

    await prisma.$transaction(
      async tx => {
        await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
        await tx.$executeRaw`INSERT INTO "breeds"
          SELECT * FROM jsonb_to_recordset(${JSON.stringify(before)}::jsonb)
          AS r("id" int, "name" text, "breedGeneticProfile" jsonb)`;
        for (const changed of [2, 0]) {
          expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
          expect(await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "id"`).toEqual(wanted);
        }
      },
      { timeout: 60000 },
    );
  }, 90000);

  it('leaves rows without a modifier block untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Friesian', NULL), (2, 'Friesian', 'null'::jsonb), (3, 'Friesian', '[]'::jsonb),
        (4, 'Friesian', '"legacy"'::jsonb), (5, 'Arabo-Friesian', '{}'::jsonb),
        (6, 'Arabo-Friesian', '{"booleanModifiersPrevalence": null}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });

  it.each(changedBreeds)('no new %s rolls Rabicano, and its other shading still rolls', async name => {
    const seeds = await loadBreedSourceRows();
    const rng = seededRng(20261226);
    const counts = { isRabicano: 0, isSooty: 0, hasPangare: 0 };
    for (let i = 0; i < 20000; i++) {
      const modifiers = generateBooleanModifiers(seeds.get(name).profile.booleanModifiersPrevalence, 'Black', rng);
      for (const key of Object.keys(counts)) {
        counts[key] += modifiers[key] ? 1 : 0;
      }
    }
    expect(counts.isRabicano).toBe(0);
    expect(counts.isSooty).toBeGreaterThan(0);
    expect(counts.hasPangare).toBeGreaterThan(0);
  });
});
