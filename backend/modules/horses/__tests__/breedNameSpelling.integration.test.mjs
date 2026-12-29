/**
 * One rule decides whether two breed names are the same but for their spelling (Equoria-0nmvf, Equoria-nmnbp, Equoria-5faem).
 * The seed command applies it in JavaScript and refuses to add a second breed of nearly the same name; the migrations that
 * check breeds apply it in SQL and print the rename. Where the two disagree, the printed repair goes round in a circle.
 * A migration cannot import the rule, so this suite compares the text in the files and what both sides make of real names.
 * Real migration files, real breed files and the real database; nothing mocked.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import * as seedCommand from '../../../seed/syncBreedGeneticProfiles.mjs';

const { foldBreedName, loadBreedSourceRows, foldBreedNameSql } = seedCommand;
const migrationsDir = fileURLToPath(new URL('../../../../packages/database/prisma/migrations/', import.meta.url));
const comparing = readdirSync(migrationsDir)
  .filter(dir => /^\d+_/.test(dir))
  .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }))
  .filter(({ sql }) => /normalize\(/i.test(sql));

// Everything JavaScript calls a space, and the invisible characters that come along with copied text.
const spaces = Array.from({ length: 0xffff }, (_, at) => String.fromCharCode(at + 1)).filter(
  character => /\s/.test(character) || '\u0085\u180e\u200b\u200c\u200d\u2060'.includes(character),
);

describe('the one rule for a breed name in another spelling', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('is the same text in every migration that compares names', () => {
    expect(comparing.map(({ dir }) => dir)).toEqual(
      expect.arrayContaining([
        '20261228150000_breed_gene_move_is_complete',
        '20261228160000_breed_white_patterns_part_two',
        '20261228210000_ruled_breed_genes_are_complete',
        '20261229120000_breed_white_patterns_part_three',
      ]),
    );
    const rule = foldBreedNameSql?.('"names"."name"') ?? 'the seed command has no rule in SQL';
    expect(comparing.filter(({ sql }) => !sql.includes(rule)).map(({ dir }) => dir)).toEqual([]);
  });

  it('ignores every kind of space, wherever it stands', () => {
    expect(spaces.length).toBeGreaterThan(25);
    const kept = spaces.filter(
      space => foldBreedName(`${space}Selle${space}${space}Français${space}`) !== 'sellefrancais',
    );
    expect(kept.map(space => space.charCodeAt(0).toString(16))).toEqual([]);
  });

  it('gives the same answer in SQL and in JavaScript for every breed file and every kind of space', async () => {
    const files = [...(await loadBreedSourceRows()).keys()];
    const names = [
      ...files,
      ...files.map(name => name.normalize('NFD')),
      ...files.map(name => name.toUpperCase()),
      ...spaces.map(space => `${space}Menorquín${space}horse${space}`),
    ];
    const rule = foldBreedNameSql?.('"names"."name"') ?? '"names"."name"';
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "names"."name", ${rule} AS "plain" FROM jsonb_array_elements_text($1::jsonb) AS "names" ("name")`,
      JSON.stringify(names),
    );
    expect(rows.length).toBe(names.length);
    expect(rows.filter(({ name, plain }) => plain !== foldBreedName(name))).toEqual([]);
  });

  it('keeps every two breed files apart', async () => {
    const files = [...(await loadBreedSourceRows()).keys()];
    expect(files.length).toBeGreaterThan(400);
    expect(new Set(files.map(foldBreedName)).size).toBe(files.length);
  });
});
