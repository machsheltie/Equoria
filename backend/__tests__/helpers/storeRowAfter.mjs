/**
 * Stores one row physically after another (a higher ctid), for tests where a statement that asks
 * for no order must meet the other row first (Equoria-vj44f).
 *
 * The row is rewritten in ONE transaction. Rewriting it in a transaction each time can go round
 * for ever: Postgres gives the space of the version just left to a later one, so the row moves
 * about on its early page. It cannot reuse space left by a transaction still open, so here every
 * page with room fills up and the row ends up past the other one.
 */

import { Prisma } from '../../../packages/database/prismaClient.mjs';

/**
 * @param {object} client - Prisma client
 * @param {number} id - row to store last
 * @param {number} otherId - row it must be stored after
 * @param {{ table?: string, rewrites?: number }} [options] - `table` needs "id" and "updatedAt";
 *   no value in it changes. Throws after `rewrites`, and then nothing was rewritten.
 */
export async function storeRowAfter(
  client,
  id,
  otherId,
  { table = 'horses', rewrites = 5000 } = {},
) {
  const rows = Prisma.raw(`"${table}"`);
  await client.$transaction(
    async tx => {
      const [start] = await tx.$queryRaw`
        SELECT a."ctid" > b."ctid" AS "after" FROM ${rows} a, ${rows} b
        WHERE a."id" = ${id} AND b."id" = ${otherId}`;
      if (!start) {
        throw new Error(
          `storeRowAfter: "${table}" does not hold both row ${id} and row ${otherId}`,
        );
      }
      let { after } = start;
      for (let done = 0; !after && done < rewrites; done += 1) {
        [{ after }] = await tx.$queryRaw`
          UPDATE ${rows} SET "updatedAt" = "updatedAt" WHERE "id" = ${id}
          RETURNING "ctid" > (SELECT b."ctid" FROM ${rows} b WHERE b."id" = ${otherId}) AS "after"`;
      }
      if (!after) {
        throw new Error(
          `storeRowAfter: "${table}" row ${id} is still not stored after row ${otherId} after ${rewrites} rewrites`,
        );
      }
    },
    { maxWait: 20_000, timeout: 60_000 },
  );
}
