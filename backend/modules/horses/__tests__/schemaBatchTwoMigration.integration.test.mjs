/**
 * The eight migrations of Equoria-sanaf change no existing row.
 *
 * Each real migration file is applied by itself, in number order, to a scratch schema holding rows
 * in the shape they had before it. The scratch schema is first on the search path and has a copy of
 * every table the files name, so the public tables are never touched.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-sanafReplay');
const scratch = `schema_batch_two_${tag()}`;
const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations',
);
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
cleanup.add(() => rows.cleanUp(), 'rows');
afterAll(() => cleanup.run(), 60000);

const showEntries = 'show_entries';

// Each file: the existing table it adds columns to, if any, as every existing row must read them,
// and the new table it makes, if any.
const files = [
  ['20261226200000_show_teams', { makes: 'show_teams' }],
  ['20261226201000_show_team_club', {}],
  ['20261226202000_show_entry_team', { table: showEntries, added: { teamId: null, teamPart: null } }],
  ['20261226203000_show_team_run', { table: 'shows', added: { teamRun: null } }],
  ['20261226204000_breeder_standings', { makes: 'breeder_standings' }],
  ['20261226205000_show_registry_breed', { table: 'shows', added: { registryBreedId: null } }],
  ['20261226206000_club_prestige_quarters', { makes: 'club_prestige_quarters' }],
  ['20261226207000_club_prestige_pieces', { makes: 'club_prestige_pieces' }],
];
const addedTo = name =>
  Object.assign({}, ...files.filter(([, { table }]) => table === name).map(([, { added }]) => added));

const q = sql => prisma.$executeRawUnsafe(sql);

/** The statements of a migration file, without its comments and its own transaction. */
const statementsOf = folder =>
  readFileSync(path.join(migrationsDir, folder, 'migration.sql'), 'utf8')
    .split('\n')
    .filter(line => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map(s => s.trim())
    .filter(s => s && s !== 'BEGIN' && s !== 'COMMIT');

const tables = {};

/** Every row of every scratch table as JSON, without the columns the migrations add. */
async function oldRows() {
  const all = {};
  for (const table of Object.keys(tables)) {
    const read = await prisma.$queryRawUnsafe(
      `SELECT to_jsonb(t) - $1::text[] AS "row" FROM "${scratch}"."${table}" t ORDER BY t."id"`,
      Object.keys(addedTo(table)),
    );
    all[table] = read.map(({ row }) => row);
  }
  return all;
}

/** Two rows of each table: a regular show and a Qualifier, each with an entry. */
async function makeRows() {
  const made = { User: [], breeds: [], Club: [], shows: [], [showEntries]: [] };
  for (const event of [{}, { prestigeEventClass: 'qualifier', prestigeOccurrenceKey: `schemaTest/${tag()}` }]) {
    const { id: userId } = await rows.player();
    const horse = await rows.horse({ userId });
    const show = await rows.show(event);
    const entry = await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId, feePaid: 25 } });
    made.User.push(userId);
    made.breeds.push((await rows.breed()).id);
    made.Club.push((await rows.club(userId)).id);
    made.shows.push(show.id);
    made[showEntries].push(entry.id);
  }
  return made;
}

beforeAll(async () => {
  Object.assign(tables, await makeRows());
  await q(`CREATE SCHEMA "${scratch}"`);
  for (const [table, ids] of Object.entries(tables)) {
    await q(`CREATE TABLE "${scratch}"."${table}" (LIKE "public"."${table}" INCLUDING DEFAULTS)`);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "${scratch}"."${table}" SELECT * FROM "public"."${table}" WHERE "id"::text = ANY($1::text[])`,
      ids.map(String),
    );
    await q(`ALTER TABLE "${scratch}"."${table}" ADD PRIMARY KEY ("id")`);
    for (const column of Object.keys(addedTo(table))) {
      await q(`ALTER TABLE "${scratch}"."${table}" DROP COLUMN "${column}"`);
    }
  }
}, 60000);

describe('the migrations of schema batch 2 on a database that already has rows', () => {
  it('covers every file of the batch', () => {
    const batch = readdirSync(migrationsDir).filter(f => f >= '20261226200000' && f < '20261226208000');
    expect(files.map(([folder]) => folder)).toEqual(batch);
  });

  it.each(files)('%s leaves every old value as it was', async (folder, { table, added, makes }) => {
    const before = await oldRows();
    expect(Object.values(before).map(list => list.length)).toEqual(Object.keys(tables).map(() => 2));

    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
      for (const statement of statementsOf(folder)) {
        await tx.$executeRawUnsafe(statement);
      }
    });

    expect(await oldRows()).toEqual(before);
    if (table) {
      const now = await prisma.$queryRawUnsafe(`SELECT to_jsonb(t) AS "row" FROM "${scratch}"."${table}" t`);
      expect(now).toHaveLength(2);
      for (const { row } of now) {
        expect(row).toMatchObject(added);
      }
    }
    if (makes) {
      const [{ count }] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS "count" FROM "${scratch}"."${makes}"`);
      expect(count).toBe(0);
    }
  });
});
