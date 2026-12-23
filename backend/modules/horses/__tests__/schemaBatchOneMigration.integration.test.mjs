/**
 * The migrations of Equoria-0p4lt that touch a table with rows in it change no existing row.
 *
 * Each real migration file is applied by itself, in number order, to a scratch schema holding rows
 * in the shape they had before it. The scratch schema is first on the search path, so the public
 * tables are never touched. The files that only make new tables (960000, 961000, 966000) are not
 * here: they have no existing row to change.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { at, schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-0p4ltReplay');
const scratch = `schema_batch_one_${tag()}`;
const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations',
);
const groomIds = [];
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
cleanup.add(() => rows.cleanUp(), 'rows');
afterAll(() => cleanup.run(), 60000);

// Each file: the tables it needs, and what it adds to one of them, as every existing row must read it.
const growthProfiles = 'groom_growth_profiles';
const awards = 'horse_prestige_awards';
const noWork = { careDays: 0, bondingDays: 0, youngstockDays: 0, horsesPresented: 0 };
const noDay = { lastCareDay: null, lastBondingDay: null, lastYoungstockDay: null };
const files = [
  ['20261222962000_seasonal_theme_crafting_material', ['SeasonalTheme'], { craftingMaterial: null }],
  ['20261222963000_theme_shows_and_crafts', ['SeasonalTheme', 'shows'], {}],
  ['20261222964000_horse_star_carry_and_breeder', ['horses'], { trainerStarCarry: 0, breederId: null }],
  ['20261222965000_horse_breeder_link', ['horses', 'User'], {}],
  ['20261222967000_forum_thread_horse', ['ForumThread', 'horses'], { horseId: null }],
  ['20261222968000_club_crest', ['Club'], { crest: null }],
  ['20261222969000_club_election_automatic_month', ['ClubElection'], { automaticMonth: null }],
  ['20261222970000_groom_work_counts', [growthProfiles], { ...noWork, ...noDay }],
  ['20261222971000_major_event_once', ['shows'], {}],
  ['20261222972000_prestige_award_key_check', [awards], {}],
];
const addedTo = table => Object.assign({}, ...files.filter(([, [first]]) => first === table).map(([, , a]) => a));
const keyOf = table => (table === growthProfiles ? 'groomId' : 'id');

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
      `SELECT to_jsonb(t) - $1::text[] AS "row" FROM "${scratch}"."${table}" t ORDER BY t."${keyOf(table)}"`,
      Object.keys(addedTo(table)),
    );
    all[table] = read.map(({ row }) => row);
  }
  return all;
}

/** Two rows of each table, then a scratch copy of them in the shape before the migrations. */
async function makeRows() {
  const players = [await rows.player(), await rows.player()];
  const made = { User: players.map(({ id }) => id), horses: [], shows: [], SeasonalTheme: [], ForumThread: [] };
  Object.assign(made, { Club: [], ClubElection: [], [growthProfiles]: groomIds, [awards]: [] });
  for (const [i, { id: userId }] of players.entries()) {
    const horse = await rows.horse({ userId });
    made.horses.push(horse.id);
    made.SeasonalTheme.push((await rows.theme()).id);
    // A Qualifier and a regular show, neither yet the second of its event.
    const event = i ? {} : { prestigeEventClass: 'qualifier', prestigeOccurrenceKey: `schemaTest/${tag()}` };
    const show = await rows.show(event);
    made.shows.push(show.id);
    const thread = { section: 'sales', title: rows.name(), authorId: userId };
    made.ForumThread.push((await prisma.forumThread.create({ data: thread })).id);
    const club = await rows.club(userId);
    made.Club.push(club.id);
    const vote = { clubId: club.id, position: 'president', status: 'closed', startsAt: at, endsAt: at };
    made.ClubElection.push((await prisma.clubElection.create({ data: vote })).id);
    const groom = await prisma.groom.create({ data: { name: rows.name(), personality: 'gentle' } });
    groomIds.push(groom.id);
    await prisma.groomGrowthProfile.create({ data: { groomId: groom.id, showsAtLevel: i } });
    const result = await prisma.horsePrestigeEvent.create({
      data: {
        horseId: horse.id,
        showId: show.id,
        discipline: 'Dressage',
        showType: 'ridden',
        eventClass: 'regular',
        eventLevel: 1,
        fieldSize: 5,
        distinctOwnerCount: 5,
        placement: 1,
        prestigeValid: true,
        placementBase: 10,
        fieldWeight: 1,
        levelWeight: 1,
        eventClassWeight: 1,
        basePrestige: 10,
        repeatWinBonus: 0,
        streakBefore: 0,
        streakAfter: 1,
        prestigeAwarded: 10,
        rulesVersion: 'test',
        settledAt: at,
      },
      select: { id: true },
    });
    const award = await prisma.horsePrestigeAward.create({
      data: {
        horseId: horse.id,
        prestigeEventId: result.id,
        kind: 'title',
        awardKey: `schemaTest/${tag()}`,
        showType: 'ridden',
        discipline: 'Dressage',
        prestigeAwarded: 25,
        rulesVersion: 'test',
        awardedAt: at,
      },
    });
    made[awards].push(award.id);
  }
  return made;
}

beforeAll(async () => {
  Object.assign(tables, await makeRows());
  await q(`CREATE SCHEMA "${scratch}"`);
  for (const [table, ids] of Object.entries(tables)) {
    const key = keyOf(table);
    await q(`CREATE TABLE "${scratch}"."${table}" (LIKE "public"."${table}" INCLUDING DEFAULTS)`);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "${scratch}"."${table}" SELECT * FROM "public"."${table}" WHERE "${key}"::text = ANY($1::text[])`,
      ids.map(String),
    );
    await q(`ALTER TABLE "${scratch}"."${table}" ADD PRIMARY KEY ("${key}")`);
    for (const column of Object.keys(addedTo(table))) {
      await q(`ALTER TABLE "${scratch}"."${table}" DROP COLUMN "${column}"`);
    }
  }
}, 60000);

describe('the migrations of schema batch 1 on a database that already has rows', () => {
  it('covers every file of the batch that touches an existing table', () => {
    const batch = readdirSync(migrationsDir).filter(f => f >= '20261222960000' && f < '20261222973000');
    const onlyNewTables = batch.filter(f => /^2026122296[016]000_/.test(f));
    expect(onlyNewTables).toHaveLength(3);
    expect(files.map(([folder]) => folder)).toEqual(batch.filter(f => !onlyNewTables.includes(f)));
  });

  it.each(files)('%s leaves every old value as it was', async (folder, [table], added) => {
    const before = await oldRows();
    expect(Object.values(before).map(list => list.length)).toEqual(Object.keys(tables).map(() => 2));

    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
      for (const statement of statementsOf(folder)) {
        await tx.$executeRawUnsafe(statement);
      }
    });

    expect(await oldRows()).toEqual(before);
    const now = await prisma.$queryRawUnsafe(`SELECT to_jsonb(t) AS "row" FROM "${scratch}"."${table}" t`);
    for (const { row } of now) {
      expect(row).toMatchObject(added);
    }
  });
});
