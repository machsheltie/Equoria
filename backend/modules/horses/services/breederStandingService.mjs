/**
 * Naming the breeders of standing in each breed (Equoria-2xni0.4), once each and for good. What a
 * breeder needs is decided by rules/breederStandingRules.mjs alone.
 *
 * Judged from the Prestige ledger, by the breeder stored with each horse at its birth, so a sale
 * changes nothing. Every breeder is looked at every time and nothing is remembered between runs: a
 * missed night is made up by the next. Never add a date filter.
 *
 * Standings are only ever inserted, never updated or deleted. No score, breeding, price or trait
 * code may read them: they are recognition, not a benefit (Q-DESK-765).
 *
 * Locks: none on a horse, a show or a ledger row. Each breeder and breed is its own short
 * transaction, which takes only the shared key locks on that player (before the ban is read) and
 * on that breed (by the insert).
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { bannedUserIds } from '../../staff/index.mjs';
import {
  breederStandingRulesVersion,
  breederStandings,
  horsesForStanding,
  judgeBreederStandings,
} from '../rules/breederStandingRules.mjs';
import { isInBreedRegistry } from './breedRegistryService.mjs';

/**
 * The results that can count. A show still paying its placings is left out until the last one is
 * paid, so that no standing gives a result away early.
 */
const countingResults = Prisma.sql`
  FROM "horse_prestige_events" e
  JOIN "horses" h ON h."id" = e."horseId"
  JOIN "shows" s ON s."id" = e."showId"
  WHERE e."showType" = 'conformation'
    AND e."prestigeValid"
    AND e."placement" BETWEEN 1 AND 3
    AND s."stagedOrdering" IS NULL
    AND h."breederId" IS NOT NULL
    AND h."breedId" IS NOT NULL`;

/** Each breeder and breed with enough horses for a standing and a standing still to reach. */
const findCandidates = userIds => prisma.$queryRaw`
  SELECT h."breederId" AS "userId", h."breedId"
  ${countingResults}
    ${userIds ? Prisma.sql`AND h."breederId" = ANY(${userIds}::text[])` : Prisma.empty}
    AND NOT EXISTS (
      SELECT 1 FROM "breeder_standings" b
      WHERE b."userId" = h."breederId" AND b."breedId" = h."breedId"
        AND b."standing" = ${breederStandings.at(-1)}
    )
  GROUP BY h."breederId", h."breedId"
  HAVING COUNT(DISTINCT e."horseId") >= ${horsesForStanding}
  ORDER BY h."breederId", h."breedId"`;

/** The counting results of the horses this player bred that are in the breed's registry. */
async function readResults(tx, { userId, breedId }) {
  const results = await tx.$queryRaw`
    SELECT e."id", e."horseId", e."showType", e."eventClass", e."placement", e."prestigeValid",
           e."settledAt"
    ${countingResults}
      AND h."breederId" = ${userId}
      AND h."breedId" = ${breedId}`;
  const horses = await tx.horse.findMany({
    where: { breederId: userId, breedId, prestigeEvents: { some: {} } },
    select: { id: true, breedId: true, breed: { select: { name: true } }, colorGenotype: true },
  });
  const registered = new Set(horses.filter(isInBreedRegistry).map(({ id }) => id));
  return results.filter(({ horseId }) => registered.has(horseId));
}

/**
 * Write every standing this player has reached in this breed and does not hold. A banned player is
 * named the first night after the ban ends, and keeps what they had (Q-DESK-1128 A). Two runs at
 * once both get here: the unique key lets one of them write.
 *
 * The player is locked before the ban is read: a steward writes a ban under FOR UPDATE on that row
 * (staffConductController runAction), so a ban still committing is waited for and then seen. The
 * key lock is the one the insert takes anyway, so money actions on the player are not held up.
 *
 * @returns {Promise<number>} how many were written now
 */
const nameBreeder = ({ userId, breedId }) =>
  prisma.$transaction(
    async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR KEY SHARE`;
      if ((await bannedUserIds(tx, [userId])).has(userId)) {
        return 0;
      }
      const reached = judgeBreederStandings(await readResults(tx, { userId, breedId }));
      const holding = await tx.breederStanding.findMany({
        where: { userId, breedId },
        select: { standing: true },
      });
      const held = new Set(holding.map(({ standing }) => standing));
      const missing = reached.filter(({ standing }) => !held.has(standing));
      if (missing.length === 0) {
        return 0;
      }
      const written = await tx.breederStanding.createManyAndReturn({
        data: missing.map(found => ({
          ...found,
          userId,
          breedId,
          rulesVersion: breederStandingRulesVersion,
        })),
        skipDuplicates: true,
        select: { id: true },
      });
      return written.length;
    },
    { timeout: 30_000 },
  );

/**
 * Name every breeder who has reached a standing they do not hold yet. One that fails does not hold
 * up the others, and the run then fails with every error, so the next night tries again.
 *
 * @param {{ userIds?: string[] }} [options] - `userIds` scopes the run (tests own their fixtures
 *   that way); omitted, every breeder is considered
 * @returns {Promise<{ named: number }>} how many standings this run wrote
 */
export async function nameBreederStandings({ userIds } = {}) {
  let named = 0;
  const failures = [];
  for (const candidate of await findCandidates(userIds)) {
    try {
      named += await nameBreeder(candidate);
    } catch (error) {
      const { userId, breedId } = candidate;
      failures.push(
        new Error(`player ${userId}, breed ${breedId}: ${error.message}`, { cause: error }),
      );
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} breeders could not be judged: ${failures
        .map(({ message }) => message)
        .join('; ')}`,
    );
  }
  return { named };
}
