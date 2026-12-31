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

const { foldBreedName, loadBreedSourceRows, foldBreedNameSql, breedMergeSql } = seedCommand;
const migrationsDir = fileURLToPath(new URL('../../../../packages/database/prisma/migrations/', import.meta.url));
const comparing = readdirSync(migrationsDir)
  .filter(dir => /^\d+_/.test(dir))
  .map(dir => ({ dir, sql: readFileSync(join(migrationsDir, dir, 'migration.sql'), 'utf8') }))
  .filter(({ sql }) => /normalize\(/i.test(sql));

// Every character with nothing to see, by Unicode's own classes: spaces, control and format characters, and those that a
// screen leaves out; also the empty Braille cell. Postgres cannot store U+0000. (Codex 0nmvf-r1: U+200E hid a second breed.)
const nothingToSee = /[\p{White_Space}\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u;
const everyCharacter = Array.from({ length: 0x10ffff }, (_, at) => at + 1)
  .filter(code => code < 0xd800 || code > 0xdfff)
  .map(code => String.fromCodePoint(code));
const spaces = everyCharacter.filter(character => nothingToSee.test(character));
const codeOf = character => character.codePointAt(0).toString(16);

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

  it('prints the same steps for a second row in every migration that prints them', () => {
    const printing = comparing.filter(({ sql }) => sql.includes('DELETE FROM "breeds"'));
    expect(printing.map(({ dir }) => dir)).toEqual(
      expect.arrayContaining([
        '20261228210000_ruled_breed_genes_are_complete',
        '20261229120000_breed_white_patterns_part_three',
      ]),
    );
    const steps = breedMergeSql ?? 'the seed command has no steps in SQL';
    expect(printing.filter(({ sql }) => !sql.includes(steps)).map(({ dir }) => dir)).toEqual([]);
  });

  it('ignores every kind of space and every invisible character, wherever it stands', () => {
    expect(spaces.length).toBeGreaterThan(4000);
    for (const known of '\t \u00a0\u00ad\u061c\u200b\u200e\u200f\u202e\u2060\u2066\u3164\ufe0f\ufeff\u{e0020}') {
      expect([codeOf(known), spaces.includes(known)]).toEqual([codeOf(known), true]);
    }
    const kept = spaces.filter(
      space => foldBreedName(`${space}Selle${space}${space}Français${space}`) !== 'sellefrancais',
    );
    expect(kept.map(codeOf)).toEqual([]);
  });

  it('ignores accents, and nothing else that can be seen', () => {
    expect(foldBreedName('Selle Franc\u200d\u0327ais\u1dc4')).toBe('sellefrancais');
    // Not counted: the empty places (Cn) that Unicode keeps for more accents in their blocks.
    const lost = everyCharacter.filter(
      character =>
        !nothingToSee.test(character) && !/[\p{M}\p{Cn}]/u.test(character) && foldBreedName(character) === '',
    );
    expect(lost.map(codeOf)).toEqual([]);
  });

  it('gives the same answer in SQL and in JavaScript for every breed file, space and invisible character', async () => {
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
// Named for one wide run, never to land (Equoria-dklvd.2).
