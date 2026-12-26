/**
 * The migration that fills who bred each horse born before the game recorded it (Equoria-xx1rz).
 *
 * The real migration file, applied to a scratch schema that holds its own players, horses and the
 * records it reads, with their foreign keys. The scratch schema is first on the search path, so the public tables are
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

const tables = ['User', 'horses', 'horse_sales', 'user_transactions', 'breeding_records', 'Notification'];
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
const last = '2026-11-03T12:00:00Z';
/** A sale: its id, who sold to whom, and when. */
const sale = (id, sellerId, buyerId, soldAt = noon) => ({ id, sellerId, buyerId, soldAt });

// Each horse: what it is, its sales, and the breeder it must end with. Then what else its records
// say: `mareOwner` on the breeding record that names it (null: no record), `notice` the player told of
// its birth, `deleted` a player whose account was deleted after it all.
const byHand = { userId: 'cleo', ...bred };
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
  ['no parents, never sold', { userId: 'alma', sireId: null, damId: null }, [], null, { mareOwner: null }],
  [
    'no parents, sold',
    { userId: 'ben', sireId: null, damId: null },
    [sale(12, 'alma', 'ben')],
    null,
    { mareOwner: null },
  ],
  ['a breeder already stored', { userId: 'ben', ...bred, breederId: 'dora' }, [sale(13, 'alma', 'ben')], 'dora'],

  // A deleted account took its sales with it.
  [
    'its breeder sold it and deleted their account',
    { userId: 'ben', ...bred },
    [sale(14, 'gone', 'ben')],
    null,
    { mareOwner: 'gone', deleted: 'gone' },
  ],
  [
    'its breeder sold it and deleted their account, and it was sold on',
    { userId: 'cleo', ...bred },
    [sale(15, 'gone', 'ben'), sale(16, 'ben', 'cleo', later)],
    null,
    { mareOwner: 'gone', deleted: 'gone' },
  ],
  [
    'the player between two owners deleted their account',
    { userId: 'cleo', ...bred },
    [sale(17, 'alma', 'gone'), sale(18, 'gone', 'cleo', later)],
    null,
    { deleted: 'gone' },
  ],
  [
    'the same, but the notice of its birth is still there',
    { userId: 'cleo', ...bred },
    [sale(19, 'alma', 'gone'), sale(20, 'gone', 'cleo', later)],
    'alma',
    { deleted: 'gone', notice: 'alma' },
  ],
  [
    'sold to a player who sold it back and deleted their account',
    { userId: 'ben', ...bred },
    [sale(21, 'alma', 'ben'), sale(22, 'ben', 'gone', later), sale(23, 'gone', 'ben', last)],
    null,
    { deleted: 'gone' },
  ],

  // Nothing says it was born in the game, or that no sale is missing.
  ['no record of its birth, never sold', { userId: 'alma', ...bred }, [], null, { mareOwner: null }],
  ['no record of its birth, sold', { userId: 'ben', ...bred }, [sale(24, 'alma', 'ben')], null, { mareOwner: null }],
  [
    'only the notice of its birth: the player who got it',
    { userId: 'ben', ...bred },
    [sale(25, 'alma', 'ben')],
    'alma',
    { mareOwner: null, notice: 'alma' },
  ],

  // The breeding record and the sales name different players.
  ['its owner was changed by hand', byHand, [], null],
  ['its owner was changed by hand, then sold', { userId: 'dora', ...bred }, [sale(26, 'cleo', 'dora')], null],
  ['its mare was sold in foal', byHand, [], null],
  ['its mare was sold in foal, and the notice is still there', byHand, [], 'cleo', { notice: 'cleo' }],
];
const horseId = n => 1000 + n;

const breederOf = async id => {
  const [row] = await prisma.$queryRawUnsafe(`SELECT "breederId" FROM "${scratch}"."horses" WHERE "id" = $1`, id);
  return row.breederId;
};
/** Every scratch row as it is, the breeder left out unless asked for. */
async function allRows(without = []) {
  const all = {};
  for (const table of tables) {
    all[table] = await prisma.$queryRawUnsafe(
      `SELECT to_jsonb(t) - $1::text[] AS "row" FROM "${scratch}"."${table}" t ORDER BY t."id"`,
      without,
    );
  }
  return all;
}

/** A sale as the game writes it: its own row, and a coin ledger line for each of the two players. */
async function sell(tx, id, { id: saleId, sellerId, buyerId, soldAt }) {
  await tx.$executeRawUnsafe(
    `INSERT INTO "${scratch}"."horse_sales" ("id", "horseId", "sellerId", "buyerId", "salePrice", "horseName", "soldAt")
     VALUES ($1, $2, $3, $4, 100, 'Scratch', $5::timestamp)`,
    saleId,
    id,
    sellerId,
    buyerId,
    soldAt,
  );
  await tx.$executeRawUnsafe(
    `INSERT INTO "${scratch}"."user_transactions" ("userId", "type", "amount", "category", "description", "metadata")
     SELECT v.*, 'Scratch', jsonb_build_object('horseId', $1::int)
     FROM (VALUES ($2, 'debit', 100, 'marketplacePurchase'), ($3, 'credit', 100, 'marketplaceSale')) v`,
    id,
    buyerId,
    sellerId,
  );
}

/** The two records of a birth: the breeding names its foal, and the foal's owner gets a notice. */
const recordBreeding = (foalId, mareOwnerId) =>
  prisma.$executeRawUnsafe(
    `INSERT INTO "${scratch}"."breeding_records"
       ("kind", "status", "fee", "foalId", "mareOwnerId", "sireName", "damName", "mareOwnerName", "stallionOwnerName")
     VALUES ('ownPair', 'COMPLETED', 0, $1, $2, 'Sire', 'Dam', 'Mare owner', 'Stallion owner')`,
    foalId,
    mareOwnerId,
  );
const noticeOfBirth = (foalId, playerId) =>
  prisma.$executeRawUnsafe(
    `INSERT INTO "${scratch}"."Notification" ("id", "userId", "type", "payload")
     VALUES ($1, $2, 'foalBorn', jsonb_build_object('foalId', $3::int))`,
    `notice${foalId}`,
    playerId,
    foalId,
  );

/** What deleting an account did until 2026-09-25 (eraseUserAccount), for a player who owns no horse. */
async function deleteAccount(id) {
  for (const sql of [
    '"horse_sales" WHERE "sellerId" = $1 OR "buyerId" = $1',
    '"Notification" WHERE "userId" = $1',
    '"user_transactions" WHERE "userId" = $1',
    '"User" WHERE "id" = $1',
  ]) {
    await prisma.$executeRawUnsafe(`DELETE FROM "${scratch}".${sql}`, id);
  }
}

beforeAll(async () => {
  template.User = (await rows.player()).id;
  template.horses = String((await rows.horse()).id);
  await prisma.$executeRawUnsafe(`CREATE SCHEMA "${scratch}"`);
  for (const table of tables) {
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
    ['user_transactions', 'userId', 'User', 'CASCADE'],
    ['breeding_records', 'foalId', 'horses', 'SET NULL'],
    ['breeding_records', 'mareOwnerId', 'User', 'SET NULL'],
    ['Notification', 'userId', 'User', 'CASCADE'],
  ]) {
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "${scratch}"."${table}" ADD FOREIGN KEY ("${column}") REFERENCES "${scratch}"."${target}"("id") ON DELETE ${whenDeleted}`,
    );
  }
}, 60000);

beforeEach(async () => {
  for (const table of [...tables].reverse()) {
    await prisma.$executeRawUnsafe(`DELETE FROM "${scratch}"."${table}"`);
  }
  for (const id of ['alma', 'ben', 'cleo', 'dora', 'gone']) {
    await put('User', { id, money: 500 });
  }
});

describe('the fill', () => {
  it('runs on a game with no horses', async () => {
    await migrate();
    expect((await allRows()).horses).toEqual([]);
  });

  it('gives each horse the breeder its records prove, and changes nothing else', async () => {
    const leaving = new Set();
    for (const [n, [, horse, sales, , { mareOwner = 'alma', notice, deleted } = {}]] of cases.entries()) {
      await put('horses', { id: horseId(n), breederId: null, ...horse });
      for (const one of sales) {
        await sell(prisma, horseId(n), one);
      }
      if (mareOwner) {
        await recordBreeding(horseId(n), mareOwner);
      }
      if (notice) {
        await noticeOfBirth(horseId(n), notice);
      }
      if (deleted) {
        leaving.add(deleted);
      }
    }
    for (const player of leaving) {
      await deleteAccount(player);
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

  it('leaves a horse empty when one of its sales has no coin ledger lines', async () => {
    await put('horses', { id: 1100, userId: 'ben', breederId: null, ...bred });
    await recordBreeding(1100, 'alma');
    await sell(prisma, 1100, sale(30, 'alma', 'ben'));
    await prisma.$executeRawUnsafe(`DELETE FROM "${scratch}"."user_transactions" WHERE "userId" = 'alma'`);
    await migrate();
    expect(await breederOf(1100)).toBeNull();
  });

  it('run once more after the deploy, it gives a foal the old server bore its breeder', async () => {
    await put('horses', { id: 1101, userId: 'alma', breederId: null, ...bred });
    await recordBreeding(1101, 'alma');
    await migrate();

    await put('horses', { id: 1102, userId: 'ben', breederId: null, ...bred });
    await recordBreeding(1102, 'ben');
    await noticeOfBirth(1102, 'ben');
    await migrate();
    expect([await breederOf(1101), await breederOf(1102)]).toEqual(['alma', 'ben']);
  });
});

/**
 * The game still runs while the migration does. `first` and `then` are the two halves of a player's
 * action on its own connection. The migration starts between them, and waits for the player unless
 * `waits` is false: then it is done before the player goes on.
 */
describe('a player acting while it runs', () => {
  const bredHorse = 2000;
  const other = bredHorse + 1;
  beforeEach(async () => {
    for (const id of [bredHorse, other]) {
      await put('horses', { id, userId: 'alma', breederId: null, ...bred });
      await recordBreeding(id, 'alma');
    }
  });

  const query =
    (sql, ...values) =>
    tx =>
      tx.$executeRawUnsafe(sql, ...values);
  const writeHorse = query(`UPDATE "horses" SET "age" = "age" + 1 WHERE "id" = ${bredHorse}`);
  const writeOther = query(`UPDATE "horses" SET "age" = "age" + 1 WHERE "id" = ${other}`);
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
    ['a foal is born to a mare', writeHorse, tx => put('horses', { id: 2010, userId: 'alma', breederId: 'alma' }, tx)],
    ['a horse is trained, then its owner pays', writeHorse, pay],
    ['a horse is held, groomed, and its owner rewarded', holdHorse, async tx => [await writeHorse(tx), await pay(tx)]],
    // Whichever horse the fill takes first, one of these two deadlocks with it when it locks no table.
    ['a player takes one horse and then another', writeHorse, writeOther],
    ['a player takes the same two the other way round', writeOther, writeHorse],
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
    expect(await both()).toEqual(['alma', 'alma']);
  }, 60000);
});
