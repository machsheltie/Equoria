/**
 * storeRowAfter (Equoria-vj44f), on a temporary table laid so that rewriting the row one
 * transaction at a time never gets it past the other: its page has room for two more versions,
 * and Postgres frees the one just left before the page can overflow. A temporary table, so no
 * other session's open transaction can hold that space back. Real DB.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

import { PrismaClient } from '../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../packages/database/dbPoolConfig.mjs';
import { storeRowAfter } from './storeRowAfter.mjs';

const table = 'storedAfterCase';
const lower = 1;
const higher = 5;

// One connection: a temporary table is seen only by the session that made it.
const url = new URL(buildDatabaseUrl(process.env.DATABASE_URL, process.env));
url.searchParams.set('connection_limit', '1');
const client = new PrismaClient({ datasources: { db: { url: url.toString() } }, log: [] });

const places = () =>
  client.$queryRaw`
    SELECT "id", ("ctid"::text::point)[0]::int AS "page", ("ctid"::text::point)[1]::int AS "slot"
    FROM "storedAfterCase" WHERE "id" IN (${lower}, ${higher}) ORDER BY "id"`;

beforeAll(async () => {
  await client.$executeRaw`
    CREATE TEMP TABLE "storedAfterCase" ("id" int PRIMARY KEY, "updatedAt" timestamptz, "filler" text)`;
  await client.$executeRaw`ALTER TABLE "storedAfterCase" ALTER COLUMN "filler" SET STORAGE PLAIN`;
  // Four rows fill a page, so the fifth starts the second one.
  for (let id = lower; id <= higher; id += 1) {
    await client.$executeRaw`INSERT INTO "storedAfterCase" VALUES (${id}, now(), repeat('x', 1900))`;
  }
  await client.$executeRaw`DELETE FROM "storedAfterCase" WHERE "id" IN (2, 3)`;
}, 30_000);

afterAll(async () => {
  await client.$disconnect();
});

describe('storeRowAfter', () => {
  it('a rewrite in a transaction of its own never gets the row past the other', async () => {
    for (let tries = 0; tries < 200; tries += 1) {
      await client.$executeRaw`
        UPDATE "storedAfterCase" SET "updatedAt" = "updatedAt" WHERE "id" = ${lower}`;
    }

    const [first, second] = await places();
    expect([first.page, second.page]).toEqual([0, 1]);
  }, 60_000);

  it('stops with a clear message at the limit, and rewrites nothing', async () => {
    const before = await places();

    await expect(storeRowAfter(client, lower, higher, { table, rewrites: 1 })).rejects.toThrow(
      'storeRowAfter: "storedAfterCase" row 1 is still not stored after row 5 after 1 rewrites',
    );
    expect(await places()).toEqual(before);
  });

  it('stores the row after the other one', async () => {
    await storeRowAfter(client, lower, higher, { table });

    const [first, second] = await places();
    expect(first.page > second.page || (first.page === second.page && first.slot > second.slot)).toBe(true);
  });
});
