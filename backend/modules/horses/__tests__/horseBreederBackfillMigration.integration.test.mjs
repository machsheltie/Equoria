/**
 * The migration that fills who bred each horse born before the game recorded it (Equoria-xx1rz).
 *
 * The real migration file, applied to a scratch schema that holds its own players, horses and sales
 * with their foreign keys. The scratch schema is first on the search path, so the public tables are
 * never touched.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, beforeAll, beforeEach } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows, tag } from '../../../__tests__/helpers/schemaRows.mjs';

const rows = schemaRows('TestFixture-xx1rzBackfill');
const scratch = `horse_breeder_backfill_${tag()}`;
const secondPlayer = createBarrierClient();
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
cleanup.add(() => rows.cleanUp(), 'rows');
cleanup.add(() => secondPlayer.$disconnect(), 'secondPlayer');
afterAll(() => cleanup.run(), 60000);

const migrationsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations',
);

/** The statements of the migration file, without its comments and its own transaction. */
function statements() {
  const folder = readdirSync(migrationsDir).find(name => /^\d+_horse_breeder_backfill$/.test(name));
  return readFileSync(path.join(migrationsDir, folder, 'migration.sql'), 'utf8')
    .split('\n')
    .filter(line => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map(s => s.trim())
    .filter(s => s && s !== 'BEGIN' && s !== 'COMMIT');
}

const inScratch = tx => tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
const migrate = () =>
  prisma.$transaction(
    async tx => {
      await inScratch(tx);
      for (const statement of statements()) {
        await tx.$executeRawUnsafe(statement);
      }
    },
    { timeout: 30000 },
  );

const template = {};
/** A scratch row: a real row of the public table, with these values instead. */
const put = (table, values, client = prisma) =>
  client.$executeRawUnsafe(
    `INSERT INTO "${scratch}"."${table}" SELECT n.* FROM "public"."${table}" t, jsonb_populate_record(t, $1::jsonb) n
     WHERE t."id"::text = $2`,
    JSON.stringify(values),
    template[table],
  );

const bred = { sireId: 901, damId: 902 };
const noon = '2026-11-01T12:00:00Z';
const later = '2026-11-02T12:00:00Z';
/** A sale: its id, who sold to whom, and when. */
const sale = (id, sellerId, buyerId, soldAt = noon) => ({ id, sellerId, buyerId, soldAt });

// Each horse: what it is, its sales, and the breeder it must end with.
const cases = [
  ['never sold: its owner', { userId: 'alma', ...bred }, [], 'alma'],
  ['sold once: the seller', { userId: 'ben', ...bred }, [sale(1, 'alma', 'ben')], 'alma'],
  [
    'sold twice: the first seller by time, whatever the ids say',
    { userId: 'cleo', ...bred },
    [sale(3, 'alma', 'ben'), sale(2, 'ben', 'cleo', later)],
    'alma',
  ],
  [
    'two sales at one moment: the first seller by id',
    { userId: 'cleo', ...bred },
    [sale(4, 'alma', 'ben'), sale(5, 'ben', 'cleo')],
    'alma',
  ],
  [
    'sold away and bought back: the first seller',
    { userId: 'alma', ...bred },
    [sale(6, 'alma', 'ben'), sale(7, 'ben', 'alma', later)],
    'alma',
  ],
  ['the last buyer is not its owner', { userId: 'cleo', ...bred }, [sale(8, 'alma', 'ben')], null],
  [
    'a sale is missing between two others',
    { userId: 'dora', ...bred },
    [sale(9, 'alma', 'ben'), sale(10, 'cleo', 'dora', later)],
    null,
  ],
  ['never sold and owned by nobody', { userId: null, ...bred }, [], null],
  ['sold and owned by nobody', { userId: null, ...bred }, [sale(11, 'alma', 'ben')], null],
  ['only a sire', { userId: 'alma', sireId: 901, damId: null }, [], null],
  ['only a dam', { userId: 'alma', sireId: null, damId: 902 }, [], null],
  ['no parents, never sold', { userId: 'alma', sireId: null, damId: null }, [], null],
  ['no parents, sold', { userId: 'ben', sireId: null, damId: null }, [sale(12, 'alma', 'ben')], null],
  ['a breeder already stored', { userId: 'ben', ...bred, breederId: 'dora' }, [sale(13, 'alma', 'ben')], 'dora'],
];
const horseId = n => 1000 + n;

const breederOf = async id => {
  const [row] = await prisma.$queryRawUnsafe(`SELECT "breederId" FROM "${scratch}"."horses" WHERE "id" = $1`, id);
  return row.breederId;
};
/** Every scratch row as it is, the breeder left out unless asked for. */
async function allRows(without = []) {
  const all = {};
  for (const table of ['User', 'horses', 'horse_sales']) {
    all[table] = await prisma.$queryRawUnsafe(
      `SELECT to_jsonb(t) - $1::text[] AS "row" FROM "${scratch}"."${table}" t ORDER BY t."id"`,
      without,
    );
  }
  return all;
}

const sell = (tx, id, { id: saleId, sellerId, buyerId, soldAt }) =>
  tx.$executeRawUnsafe(
    `INSERT INTO "${scratch}"."horse_sales" ("id", "horseId", "sellerId", "buyerId", "salePrice", "horseName", "soldAt")
     VALUES ($1, $2, $3, $4, 100, 'Scratch', $5::timestamp)`,
    saleId,
    id,
    sellerId,
    buyerId,
    soldAt,
  );

beforeAll(async () => {
  template.User = (await rows.player()).id;
  template.horses = String((await rows.horse()).id);
  await prisma.$executeRawUnsafe(`CREATE SCHEMA "${scratch}"`);
  for (const table of ['User', 'horses', 'horse_sales']) {
    await prisma.$executeRawUnsafe(
      `CREATE TABLE "${scratch}"."${table}" (LIKE "public"."${table}" INCLUDING DEFAULTS, PRIMARY KEY ("id"))`,
    );
  }
  for (const [table, column, target, whenDeleted] of [
    ['horses', 'userId', 'User', 'RESTRICT'],
    ['horses', 'breederId', 'User', 'SET NULL'],
    ['horse_sales', 'horseId', 'horses', 'RESTRICT'],
    ['horse_sales', 'sellerId', 'User', 'RESTRICT'],
    ['horse_sales', 'buyerId', 'User', 'RESTRICT'],
  ]) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "${scratch}"."${table}" ADD FOREIGN KEY ("${column}") REFERENCES "${scratch}"."${target}"("id") ON DELETE ${whenDeleted}`,
    );
  }
}, 60000);

beforeEach(async () => {
  for (const table of ['horse_sales', 'horses', 'User']) {
    await prisma.$executeRawUnsafe(`DELETE FROM "${scratch}"."${table}"`);
  }
  for (const id of ['alma', 'ben', 'cleo', 'dora']) {
    await put('User', { id, money: 500 });
  }
});

describe('the fill', () => {
  it('runs on a game with no horses', async () => {
    await migrate();
    expect((await allRows()).horses).toEqual([]);
  });

  it('gives each horse the breeder its sales prove, and changes nothing else', async () => {
    for (const [n, [, horse, sales]] of cases.entries()) {
      await put('horses', { id: horseId(n), breederId: null, ...horse });
      for (const one of sales) {
        await sell(prisma, horseId(n), one);
      }
    }
    const before = await allRows(['breederId']);

    await migrate();

    const filled = {};
    for (const [n, [what]] of cases.entries()) {
      filled[what] = await breederOf(horseId(n));
    }
    expect(filled).toEqual(Object.fromEntries(cases.map(([what, , , breeder]) => [what, breeder])));
    expect(await allRows(['breederId'])).toEqual(before);

    const once = await allRows();
    await migrate();
    expect(await allRows()).toEqual(once);
  });
});

/**
 * The game still runs while the migration does. `first` and `then` are the two halves of a player's
 * action on its own connection. The migration starts between them, and waits for the player unless
 * `waits` is false: then it is done before the player goes on.
 */
describe('a player acting while it runs', () => {
  const bredHorse = 2000;
  beforeEach(() => put('horses', { id: bredHorse, userId: 'alma', breederId: null, ...bred }));

  const query =
    (sql, ...values) =>
    tx =>
      tx.$executeRawUnsafe(sql, ...values);
  const writeHorse = query(`UPDATE "horses" SET "age" = "age" + 1 WHERE "id" = ${bredHorse}`);
  const holdHorse = query(`SELECT "id" FROM "horses" WHERE "id" = ${bredHorse} FOR UPDATE`);
  const giveToBen = query(`UPDATE "horses" SET "userId" = 'ben' WHERE "id" = ${bredHorse}`);
  const pay = query('UPDATE "User" SET "money" = "money" - 10 WHERE "id" = \'alma\'');

  const sellToBen = async tx => [await pay(tx), await giveToBen(tx)];

  async function meanwhile(first, then, { waits = true } = {}) {
    let proceed;
    let started;
    const go = new Promise(resolve => {
      proceed = resolve;
    });
    const holding = new Promise(resolve => {
      started = resolve;
    });
    const action = secondPlayer.$transaction(
      async tx => {
        await inScratch(tx);
        const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
        await first(tx);
        started(pid);
        await go;
        await then(tx);
      },
      { maxWait: 20000, timeout: 60000 },
    );
    const pid = await Promise.race([holding, action]);
    const fill = migrate();
    const both = Promise.allSettled([action, fill]);
    try {
      await (waits ? waitForBlockedSessions(prisma, pid, 1) : fill);
    } finally {
      proceed();
    }
    const [player, migration] = (await both).map(r => (r.status === 'fulfilled' ? 'finished' : r.reason.message));
    return { player, migration };
  }
  const bothFinished = { player: 'finished', migration: 'finished' };

  it.each([
    ['a foal is born to a mare', writeHorse, tx => put('horses', { id: 2001, userId: 'alma', breederId: 'alma' }, tx)],
    ['a horse is trained, then its owner pays', writeHorse, pay],
    ['a horse is held, groomed, and its owner rewarded', holdHorse, async tx => [await writeHorse(tx), await pay(tx)]],
    ['a sale is halfway', sellToBen, tx => sell(tx, bredHorse, sale(20, 'alma', 'ben'))],
  ])(
    '%s: both finish',
    async (_what, first, then) => {
      expect(await meanwhile(first, then)).toEqual(bothFinished);
      expect(await breederOf(bredHorse)).toBe('alma');
    },
    60000,
  );

  it('a sale has only been paid for: it is done first, and the seller is still the breeder', async () => {
    const handOver = async tx => [await giveToBen(tx), await sell(tx, bredHorse, sale(21, 'alma', 'ben'))];
    expect(await meanwhile(pay, handOver, { waits: false })).toEqual(bothFinished);
    expect(await breederOf(bredHorse)).toBe('alma');
  }, 60000);

  it('stopped by a held player, it leaves nothing behind and can be run again', async () => {
    const other = bredHorse + 2;
    await put('horses', { id: other, userId: 'ben', breederId: null, ...bred });
    const both = async () => [await breederOf(bredHorse), await breederOf(other)];
    const held = await holdLock(secondPlayer, async tx => {
      await inScratch(tx);
      await query('SELECT "id" FROM "User" WHERE "id" = \'alma\' FOR UPDATE')(tx);
    });
    try {
      const stopped = migrate().then(
        () => 'finished',
        error => error.message,
      );
      await held.waitForQueued(1);
      const [pid] = await blockedSessionPids(prisma, held.pid);
      await prisma.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      expect(await stopped).toMatch(/57014/);
      expect(await both()).toEqual([null, null]);
    } finally {
      await held.release();
    }
    await migrate();
    expect(await both()).toEqual(['alma', 'ben']);
  }, 60000);
});
