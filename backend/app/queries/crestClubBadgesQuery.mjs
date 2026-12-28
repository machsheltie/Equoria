/**
 * Club crests for the screens that name clubs (application query layer; Equoria-0npnn.2; owner
 * ruling Q-DESK-914). The community module owns the club and never reads what its crest says; the
 * users module owns the crest's public view. So the two meet here, as players' crests do.
 *
 * Read live, never copied: a crest the president changes changes beside old results too.
 */

import prisma from '../../../packages/database/prismaClient.mjs';
import { toPublicCrest } from '../../modules/users/index.mjs';

/**
 * One statement over the unique ids. A club with no crest and an id that names no club both
 * answer `null`.
 *
 * @param {number[]} clubIds clubs the calling page already names
 * @param {object} [options]
 * @param {object} [options.client] a Prisma client; tests pass one that records statements
 * @param {object} [options.catalog] the crest catalog (for retired-part render data)
 * @returns {Promise<Record<string, object|null>>} one entry per unique requested id
 */
export async function getPublicClubCrests(clubIds, { client = prisma, catalog } = {}) {
  const unique = [...new Set(clubIds)];
  const crests = Object.fromEntries(unique.map(id => [id, null]));
  if (unique.length === 0) {
    return crests;
  }
  const rows = await client.club.findMany({
    where: { id: { in: unique } },
    select: { id: true, crest: true },
  });
  for (const row of rows) {
    crests[row.id] = toPublicCrest(row.crest, catalog);
  }
  return crests;
}
