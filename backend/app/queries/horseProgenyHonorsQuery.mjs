/**
 * What each of a horse's foals is known for (application query layer; Equoria-vdsgk.1): a Hall
 * of Fame place, its highest Prestige rank (Equoria-vdsgk.4), its Conformation title and its one
 * best show result, for the Progeny tab.
 *
 * Owner rulings: show results are public (q205, Q-DESK-918 B), so owner and visitor get the same
 * answer; a title needs five horses and five owners (Q-DESK-767 A), which is the ledger's
 * `prestigeValid`; a title won again is one title (Q-DESK-990 A); nothing about breeders or
 * earlier owners (Q-DESK-852 C).
 *
 * The best result is the first of these a foal has:
 *   1. a title: the greatest event, then the newest
 *   2. first to third in a Qualifier or greater: the greatest event, the best place, the newest
 *   3. its newest first place in any other show
 *
 * A show still paying its placements tells nobody its outcome, the foal's owner included
 * (Equoria-54vp8): both ledger reads leave it out with the same `stagedOrdering` rule as
 * `resultsOfSettledShows`. A rank completed by such a result is held back the same way:
 * `shownPrestigeRanks` is never asked for the owner's early view here.
 */
import prisma from '../../../packages/database/prismaClient.mjs';
import {
  credentialLevelOf,
  prestigeRankAtLeast,
  prestigeScopeOf,
} from '../../constants/prestigeRanks.mjs';
import { horsePrestigeRules, shownPrestigeRanks } from '../../modules/horses/index.mjs';

const { eventClassWeights, titlePrestige } = horsePrestigeRules;

/** Qualifier or greater, and every other class. */
const majorClasses = Object.keys(eventClassWeights).filter(
  name => credentialLevelOf(name) !== null,
);
const ordinaryClasses = Object.keys(eventClassWeights).filter(
  name => credentialLevelOf(name) === null,
);

/** The words players read. An ordinary show has none: its own name says what it was. */
const eventWords = Object.freeze({
  qualifier: 'Qualifier',
  championship: 'Championship',
  prestigeInvitational: 'Prestige Invitational',
  registryChampionship: 'Registry Championship',
  seasonalChampionship: 'Seasonal Championship',
});

/** The newest of each foal's top-three places in each major class and competition. */
const majorPlacings = (tx, foalIds) => tx.$queryRaw`
  SELECT DISTINCT ON (e."horseId", e."eventClass", e."showType", e."discipline", e."placement")
         e."id", e."horseId", e."eventClass", e."showType", e."discipline", e."placement",
         e."settledAt", s."name" AS "showName"
  FROM "horse_prestige_events" e
  JOIN "shows" s ON s."id" = e."showId" AND s."stagedOrdering" IS NULL
  WHERE e."horseId" = ANY(${foalIds}::int[])
    AND e."eventClass" = ANY(${majorClasses}::text[])
    AND e."placement" BETWEEN 1 AND 3
    AND e."prestigeValid"
  ORDER BY e."horseId", e."eventClass", e."showType", e."discipline", e."placement",
           e."settledAt" DESC, e."id" DESC`;

/** Each foal's newest first place in an ordinary show, one row a foal however long its career. */
const newestOrdinaryWins = (tx, foalIds) => tx.$queryRaw`
  SELECT win.*
  FROM unnest(${foalIds}::int[]) AS foal("id")
  CROSS JOIN LATERAL (
    SELECT e."id", e."horseId", e."eventClass", e."showType", e."discipline", e."placement",
           e."settledAt", s."name" AS "showName"
    FROM "horse_prestige_events" e
    JOIN "shows" s ON s."id" = e."showId" AND s."stagedOrdering" IS NULL
    WHERE e."horseId" = foal."id"
      AND e."placement" = 1
      AND e."prestigeValid"
      AND e."eventClass" = ANY(${ordinaryClasses}::text[])
    ORDER BY e."settledAt" DESC, e."id" DESC
    LIMIT 1
  ) AS win`;

const isTitle = row => row.placement === 1 && Object.hasOwn(titlePrestige, row.eventClass);

/** Greater event first, then the better place, then the newest. */
const byGreatness = (a, b) =>
  eventClassWeights[b.eventClass] - eventClassWeights[a.eventClass] ||
  a.placement - b.placement ||
  b.settledAt - a.settledAt ||
  b.id - a.id;

/** The overall rank, unless one kind of competition is higher; null for a foal without any. */
function highestRankOf(ranks = []) {
  const overall = ranks.find(held => held.showType === null) ?? null;
  return ranks.reduce(
    (best, next) => (best && prestigeRankAtLeast(best.rank, next.rank) ? best : next),
    overall,
  );
}

/** The one result shown for a foal with these major placings, or else this ordinary win. */
function bestResultOf(placings, ordinaryWin) {
  const titles = placings.filter(isTitle);
  const [best = ordinaryWin] = (titles.length > 0 ? titles : placings).toSorted(byGreatness);
  if (!best) {
    return null;
  }
  const differentTitles = new Set(
    titles.map(row => `${row.eventClass}/${prestigeScopeOf(row).scopeKey}`),
  );
  const { showType, discipline } = prestigeScopeOf(best);
  return {
    event: eventWords[best.eventClass] ?? null,
    showType,
    discipline,
    placement: best.placement,
    showName: best.showName,
    date: best.settledAt,
    moreTitles: Math.max(0, differentTitles.size - 1),
  };
}

/**
 * The foals among `foalIds` with something to show, in the order asked for. An id that is not a
 * foal of the horse is left out, as is a foal with nothing notable.
 *
 * @param {number} horseId
 * @param {number[]} foalIds - at most 24 (the route's limit)
 * @param {{ client?: object }} [options]
 * @returns {Promise<Array<{ id: number, hallOfFame: boolean, conformationTitle: string|null,
 *   rank: { showType: string|null, discipline: string|null, rank: string }|null,
 *   result: { event: string|null, showType: string, discipline: string, placement: number,
 *     showName: string, date: Date, moreTitles: number }|null }>|null>} null: no such horse
 */
export async function getHorseProgenyHonors(horseId, foalIds, { client = prisma } = {}) {
  // One snapshot, so a show that settles between two reads is in all of them or in none.
  const read = await client.$transaction(
    async tx => {
      const parent = await tx.horse.findUnique({ where: { id: horseId }, select: { id: true } });
      if (!parent) {
        return null;
      }
      const foals = await tx.horse.findMany({
        where: { id: { in: foalIds }, OR: [{ sireId: horseId }, { damId: horseId }] },
        select: { id: true, currentTitle: true, hallOfFameInduction: { select: { id: true } } },
      });
      const ownIds = foals.map(foal => foal.id);
      return {
        foals,
        placings: await majorPlacings(tx, ownIds),
        wins: await newestOrdinaryWins(tx, ownIds),
        ranks: await shownPrestigeRanks(tx, ownIds),
      };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
  if (!read) {
    return null;
  }
  const placingsByFoal = Map.groupBy(read.placings, row => row.horseId);
  const winByFoal = new Map(read.wins.map(row => [row.horseId, row]));
  return read.foals
    .toSorted((a, b) => foalIds.indexOf(a.id) - foalIds.indexOf(b.id))
    .map(foal => ({
      id: foal.id,
      hallOfFame: Boolean(foal.hallOfFameInduction),
      conformationTitle: foal.currentTitle ?? null,
      rank: highestRankOf(read.ranks.get(foal.id)),
      result: bestResultOf(placingsByFoal.get(foal.id) ?? [], winByFoal.get(foal.id)),
    }))
    .filter(foal => foal.hallOfFame || foal.rank || foal.conformationTitle || foal.result);
}
