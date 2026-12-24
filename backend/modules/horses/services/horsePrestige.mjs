/**
 * Horse Prestige and the Prestige Event Ledger (Equoria-jyf8c, audit COMP-04).
 *
 * Owner rulings Q-3F-3 and Q-3F-3-FINAL (2026-12-04) make the competition bible
 * vol 13 V6 calculation canon, plus an overall repeat-win streak bonus:
 *
 *   award = roundHalfUp(Placement Base x Field Weight x Level Weight x Event-Class Weight)
 *           + min(3, consecutive valid overall wins - 1)   (wins only)
 *
 * - A field is Prestige-valid with at least 5 competing horses owned by at least
 *   5 different owners at the run (Equoria-vc855); a withdrawn horse (no placing, Q-DESK-482)
 *   is not in the field. An invalid field awards 0 and neither advances nor resets
 *   the streak. A valid non-win resets it.
 * - The level is the level of the class the horse entered, never its level today.
 * - Every settled, non-withdrawn result writes ONE immutable ledger row inside the
 *   settlement transaction (zero awards too: they carry the streak evidence). The
 *   unique [showId, horseId] makes a replay write nothing more.
 * - Prestige is the sum of a horse's ledger rows, overall and by discipline. Results
 *   settled before the ledger existed have no row, so they earn nothing (no backfill).
 * - [LOCKED] Prestige never changes a score, placement or genetics: nothing in the
 *   competition scorers reads this file.
 *
 * The ledger table is read and written with tagged-template SQL so the insert can be
 * `ON CONFLICT DO NOTHING` (idempotent replay). Every number lives in
 * horsePrestigeRules. Weights are held in hundredths so the arithmetic is exact
 * (10 x 1.65 = 16.5 rounds to 17, never to 16 through a binary fraction).
 * Out of scope until their own work (Equoria-jyf8c.1, Equoria-73rm9): rank
 * thresholds, title bonuses, Conformation Legend credentials.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/** Stored on every ledger row so a later rules change can be told apart. */
export const horsePrestigeRulesVersion = 'v6Q3f3Final.1';

export const horsePrestigeRules = Object.freeze({
  /** V6 Placement Base: 1st 10, 2nd 6, 3rd 4, anything else 0. */
  placementBase: Object.freeze({ 1: 10, 2: 6, 3: 4 }),
  /** V6 validity: both minimums must hold or the class awards no Prestige. */
  validity: Object.freeze({ minimumHorses: 5, minimumOwners: 5 }),
  /** V6 Field Weight (hundredths), by final competing field size, largest band first. */
  fieldWeightBands: Object.freeze([
    Object.freeze({ minimumHorses: 51, hundredths: 180 }),
    Object.freeze({ minimumHorses: 36, hundredths: 165 }),
    Object.freeze({ minimumHorses: 21, hundredths: 145 }),
    Object.freeze({ minimumHorses: 13, hundredths: 125 }),
    Object.freeze({ minimumHorses: 8, hundredths: 110 }),
    Object.freeze({ minimumHorses: 5, hundredths: 100 }),
  ]),
  /** V6 Level Weight = 1 + 0.04 x (level - 1), capped at 1.40 (hundredths). */
  levelWeight: Object.freeze({ perLevelHundredths: 4, capHundredths: 140 }),
  /** V6 Event-Class Weight (hundredths). Do not invent classes (bible DO-NOT-DRIFT). */
  eventClassWeights: Object.freeze({
    regular: 100,
    seasonalEvent: 125,
    qualifier: 135,
    championship: 165,
    prestigeInvitational: 175,
    registryChampionship: 175,
    seasonalChampionship: 200,
  }),
  /** Q-3F-3-FINAL: the repeat-win bonus is capped at +3. */
  repeatWin: Object.freeze({ maximumBonus: 3 }),
});

/**
 * The V6 event class of a show and the occurrence it belongs to, as stored on the show row
 * (Equoria-jyf8c.3). Only game code stores a class; every other show is `regular`.
 *
 * A ledger row is never rewritten, so a class that cannot be trusted throws and stops the
 * settlement; it is never read as `regular`. That covers a class the rules do not know, an
 * event without an occurrence key, and a class on a show that a player or a club made.
 *
 * Club shows (a regular club show, a Club Showcase and a Club Championship) are
 * not a separate class and are not excluded. Q-DESK-803 says the special club
 * shows "change no scoring or Prestige rules": they earn Horse Prestige under
 * exactly the same rules as any other show of their type, so `clubShowKind` is
 * deliberately not read here (orchestrator reading of Q-DESK-803, 2026-12-17;
 * pinned by prestigeSettlement.integration.test.mjs).
 *
 * @param {{ id: number, prestigeEventClass: string, prestigeOccurrenceKey: string|null,
 *   hostUserId: string|null, createdByUserId: string|null, createdByClubId: number|null }} row
 * @returns {{ eventClass: keyof typeof horsePrestigeRules.eventClassWeights,
 *   occurrenceKey: string|null }}
 */
export function prestigeEventOf(row) {
  if (!row) {
    throw new Error('There is no show to read a Prestige event class from');
  }
  const { prestigeEventClass: eventClass, prestigeOccurrenceKey: occurrenceKey } = row;
  if (!Object.hasOwn(horsePrestigeRules.eventClassWeights, eventClass)) {
    throw new Error(`Show ${row.id} has an unknown Prestige event class: ${eventClass}`);
  }
  if (eventClass !== 'regular') {
    if (!occurrenceKey?.trim()) {
      throw new Error(`Show ${row.id} is a ${eventClass} but has no occurrence key`);
    }
    if (row.hostUserId || row.createdByUserId || row.createdByClubId) {
      throw new Error(`Show ${row.id} is a ${eventClass} but was made by a player or a club`);
    }
  }
  return { eventClass, occurrenceKey };
}

/**
 * The competition level of the class: the show's level (a created show runs one
 * level, levelMin == levelMax). An open legacy bracket (1..999) is level 1.
 *
 * @param {{ levelMin: number }} show
 * @returns {number}
 */
export function prestigeEventLevelOf(show) {
  if (!Number.isInteger(show?.levelMin)) {
    throw new Error(`Show ${show?.id} has no level to weigh its Prestige`);
  }
  return Math.max(1, show.levelMin);
}

/** round(numerator / denominator) with halves rounded up, for non-negative integers. */
function roundHalfUp(numerator, denominator) {
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

function fieldWeightHundredths(fieldSize, rules) {
  return rules.fieldWeightBands.find(band => fieldSize >= band.minimumHorses)?.hundredths ?? null;
}

/**
 * One result's ledger facts (pure).
 *
 * @param {{ placement: number, fieldSize: number, distinctOwnerCount: number,
 *   eventLevel: number, eventClass: string, streakBefore: number }} input
 * @param {typeof horsePrestigeRules} [rules]
 */
export function scoreHorsePrestigeEvent(input, rules = horsePrestigeRules) {
  const { placement, fieldSize, distinctOwnerCount, eventLevel, eventClass, streakBefore } = input;
  const classHundredths = rules.eventClassWeights[eventClass];
  if (!Number.isInteger(classHundredths)) {
    throw new Error(`Unknown Prestige event class: ${eventClass}`);
  }
  const levelHundredths = Math.min(
    rules.levelWeight.capHundredths,
    100 + rules.levelWeight.perLevelHundredths * (Math.max(1, eventLevel) - 1),
  );
  const placementBase = rules.placementBase[placement] ?? 0;
  const prestigeValid =
    fieldSize >= rules.validity.minimumHorses && distinctOwnerCount >= rules.validity.minimumOwners;
  const fieldHundredths = prestigeValid ? fieldWeightHundredths(fieldSize, rules) : null;

  let basePrestige = 0;
  let repeatWinBonus = 0;
  let streakAfter = streakBefore;
  if (prestigeValid) {
    basePrestige = roundHalfUp(
      placementBase * fieldHundredths * levelHundredths * classHundredths,
      100 * 100 * 100,
    );
    if (placement === 1) {
      streakAfter = streakBefore + 1;
      repeatWinBonus = Math.min(rules.repeatWin.maximumBonus, streakAfter - 1);
    } else {
      streakAfter = 0;
    }
  }
  return {
    placement,
    fieldSize,
    distinctOwnerCount,
    eventLevel,
    eventClass,
    prestigeValid,
    placementBase,
    fieldWeight: fieldHundredths === null ? null : fieldHundredths / 100,
    levelWeight: levelHundredths / 100,
    eventClassWeight: classHundredths / 100,
    basePrestige,
    repeatWinBonus,
    streakBefore,
    streakAfter,
    prestigeAwarded: basePrestige + repeatWinBonus,
  };
}

/**
 * Write one horse's ledger row for a settled result, inside the settlement
 * transaction. `field` is every horse that ran in the class with its placing and its
 * owner at the run (null: nobody owned it then; never its owner today); a withdrawn
 * horse (null placing) is not in the field and gets no row. Returns the Prestige
 * awarded, or null when nothing was written (withdrawn, or the row already exists).
 *
 * The row keeps the run facts the settlement saved at the run: the owner, every club that
 * player was in then, and when the show ran (Equoria-o9d15, Equoria-ay5wq). A missing one is
 * stored as NULL, "not known"; `ownerId` may fall back to the entrant, so it never fills one.
 *
 * @param {object} tx - Prisma transaction client.
 * @param {{ show: { id: number, discipline: string, showType: string, levelMin: number },
 *   field: Array<{ horseId: number, ownerId: string|null, placement: number|null,
 *     runOwnerId?: string|null, runOwnerClubIds?: number[]|null, ranAt?: Date|string|null }>,
 *   horseId: number, settledAt: Date }} input
 * @returns {Promise<number|null>}
 */
export async function recordHorsePrestigeTx(tx, { show, field, horseId, settledAt }) {
  const competing = field.filter(f => Number.isInteger(f.placement));
  const mine = competing.find(f => f.horseId === horseId);
  if (!mine) {
    return null;
  }
  // A horse nobody owned at the run is not a known owner, so it cannot make the field valid.
  const distinctOwnerCount = new Set(competing.map(f => f.ownerId).filter(Boolean)).size;

  // Serialize this horse's streak: its settlements take the horse row first.
  await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;
  const [last] = await tx.$queryRaw`
    SELECT "streakAfter" FROM "horse_prestige_events"
    WHERE "horseId" = ${horseId}
    ORDER BY "settledAt" DESC, "id" DESC
    LIMIT 1`;
  // Read here, not from `show`: the shared client never reads these columns out. No lock, a
  // show's class is set when it is created and never changes.
  const [event] = await tx.$queryRaw`
    SELECT "id", "prestigeEventClass", "prestigeOccurrenceKey",
           "hostUserId", "createdByUserId", "createdByClubId"
    FROM "shows" WHERE "id" = ${show.id}`;
  const { eventClass, occurrenceKey } = prestigeEventOf(event);

  const e = scoreHorsePrestigeEvent({
    placement: mine.placement,
    fieldSize: competing.length,
    distinctOwnerCount,
    eventLevel: prestigeEventLevelOf(show),
    eventClass,
    streakBefore: last?.streakAfter ?? 0,
  });
  // Saved with a ranking as text, handed over by a direct run as a Date.
  const ranAt = mine.ranAt ? new Date(mine.ranAt).toISOString() : null;
  const inserted = await tx.$queryRaw`
    INSERT INTO "horse_prestige_events" (
      "horseId", "showId", "discipline", "showType", "eventClass", "eventLevel",
      "fieldSize", "distinctOwnerCount", "placement", "prestigeValid", "placementBase",
      "fieldWeight", "levelWeight", "eventClassWeight", "basePrestige", "repeatWinBonus",
      "streakBefore", "streakAfter", "prestigeAwarded", "rulesVersion", "settledAt",
      "prestigeOccurrenceKey", "runOwnerId", "runOwnerClubIds", "ranAt")
    VALUES (
      ${horseId}, ${show.id}, ${show.discipline}, ${show.showType}, ${e.eventClass}, ${e.eventLevel},
      ${e.fieldSize}, ${e.distinctOwnerCount}, ${e.placement}, ${e.prestigeValid}, ${e.placementBase},
      ${e.fieldWeight}::numeric, ${e.levelWeight}::numeric, ${e.eventClassWeight}::numeric, ${e.basePrestige}, ${e.repeatWinBonus},
      ${e.streakBefore}, ${e.streakAfter}, ${e.prestigeAwarded}, ${horsePrestigeRulesVersion},
      (${settledAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'),
      ${occurrenceKey}, ${mine.runOwnerId ?? null}, ${mine.runOwnerClubIds ?? null}::integer[],
      (${ranAt}::timestamptz AT TIME ZONE 'UTC'))
    ON CONFLICT ("showId", "horseId") DO NOTHING
    RETURNING "prestigeAwarded"`;
  return inserted.length === 1 ? inserted[0].prestigeAwarded : null;
}

/**
 * Write the ledger rows of a whole settled class (the conformation settlement
 * settles every horse in one transaction), in ascending horse id order. A placed horse that
 * is gone (`horseGone`, Equoria-cjz1j.1) still counts in the field but can hold no row.
 */
export async function recordClassPrestigeTx(tx, { show, field, settledAt }) {
  const horseIds = field
    .filter(f => Number.isInteger(f.placement) && !f.horseGone)
    .map(f => f.horseId)
    .sort((a, b) => a - b);
  for (const horseId of horseIds) {
    await recordHorsePrestigeTx(tx, { show, field, horseId, settledAt });
  }
}

/**
 * A horse's overall Prestige: the sum of its ledger rows.
 *
 * @param {number} horseId
 * @param {object} [client] - Prisma client or transaction.
 * @returns {Promise<number>}
 */
export async function computeHorsePrestige(horseId, client = prisma) {
  const [row] = await client.$queryRaw`
    SELECT COALESCE(SUM("prestigeAwarded"), 0)::int AS "total"
    FROM "horse_prestige_events" WHERE "horseId" = ${horseId}`;
  return row.total;
}

/**
 * A horse's Prestige by discipline/type (bible: recorded in the discipline and
 * overall; overall is the sum of these, never a second grant). A show still paying its
 * placements counts once the last one is paid (Equoria-54vp8), unless the horse's own
 * owner is reading.
 *
 * @param {number} horseId
 * @param {object} [client]
 * @param {{ includeUnsettled?: boolean }} [options] true only for the horse's owner
 * @returns {Promise<Array<{ showType: string, discipline: string, prestige: number }>>}
 */
export async function horsePrestigeByDiscipline(
  horseId,
  client = prisma,
  { includeUnsettled = false } = {},
) {
  return client.$queryRaw`
    SELECT "showType", "discipline", SUM("prestigeAwarded")::int AS "prestige"
    FROM "horse_prestige_events" e
    WHERE "horseId" = ${horseId}
      AND (${includeUnsettled} OR NOT EXISTS (
        SELECT 1 FROM "shows" s WHERE s."id" = e."showId" AND s."stagedOrdering" IS NOT NULL
      ))
    GROUP BY "showType", "discipline"
    ORDER BY "showType", "discipline"`;
}

/**
 * A horse's Prestige record for its page (Equoria-2eylq, Q-DESK-850 A): the
 * overall total, the total per competition type, and the shows that earned it,
 * newest settled first. Only rows that awarded Prestige are listed as earning
 * shows; the totals are sums of the same ledger rows, so they always agree. Any player
 * may read it, so a show still paying its placements is in none of the three
 * (Equoria-54vp8). The horse's own owner, already paid and told, sees it in all three.
 * No rank (ranks do not exist yet, Equoria-jyf8c.1) and no ownership history.
 *
 * @param {number} horseId
 * @param {object} [client]
 * @param {{ includeUnsettled?: boolean }} [options] true only for the horse's owner
 * @returns {Promise<{ total: number,
 *   byType: Array<{ showType: string, discipline: string, prestige: number }>,
 *   shows: Array<{ showId: number, showName: string|null, showType: string,
 *     discipline: string, placement: number, prestigeAwarded: number, settledAt: Date }> }>}
 */
export async function getHorsePrestigeRecord(
  horseId,
  client = prisma,
  { includeUnsettled = false } = {},
) {
  // One snapshot for both reads: a Prestige row committed between them (a show
  // settling) is seen by both of them or by neither, so the total always equals the sum of
  // the per-type totals and of the listed shows. A caller already inside a transaction
  // keeps its own snapshot.
  const read = async db => {
    const byType = await horsePrestigeByDiscipline(horseId, db, { includeUnsettled });
    const total = byType.reduce((sum, type) => sum + type.prestige, 0);
    const shows = await db.$queryRaw`
      SELECT e."showId", s."name" AS "showName", e."showType", e."discipline",
             e."placement", e."prestigeAwarded", e."settledAt"
      FROM "horse_prestige_events" e
      LEFT JOIN "shows" s ON s."id" = e."showId"
      WHERE e."horseId" = ${horseId} AND e."prestigeAwarded" > 0
        AND (${includeUnsettled} OR s."stagedOrdering" IS NULL)
      ORDER BY e."settledAt" DESC, e."id" DESC`;
    return { total, byType: byType.filter(t => t.prestige > 0), shows };
  };
  if (typeof client.$transaction !== 'function') {
    return read(client);
  }
  return client.$transaction(read, { isolationLevel: 'RepeatableRead' });
}

/**
 * One page of a horse's Prestige ledger, oldest first (Equoria-eonrf), every
 * input and weight that made each row, for staff audit. Read-only.
 *
 * @param {number} horseId
 * @param {{ limit: number, offset: number }} page
 * @param {object} [client]
 * @returns {Promise<{ total: number, rows: Array<object> }>}
 */
export async function listHorsePrestigeLedger(horseId, { limit, offset }, client = prisma) {
  const [[count], rows] = await Promise.all([
    client.$queryRaw`
      SELECT COUNT(*)::int AS "total" FROM "horse_prestige_events" WHERE "horseId" = ${horseId}`,
    client.$queryRaw`
      SELECT e."id", e."showId", s."name" AS "showName", e."discipline", e."showType",
             e."eventClass", e."eventLevel", e."fieldSize", e."distinctOwnerCount",
             e."placement", e."prestigeValid", e."placementBase",
             e."fieldWeight"::float8 AS "fieldWeight", e."levelWeight"::float8 AS "levelWeight",
             e."eventClassWeight"::float8 AS "eventClassWeight", e."basePrestige",
             e."repeatWinBonus", e."streakBefore", e."streakAfter", e."prestigeAwarded",
             e."rulesVersion", e."settledAt", e."createdAt"
      FROM "horse_prestige_events" e
      LEFT JOIN "shows" s ON s."id" = e."showId"
      WHERE e."horseId" = ${horseId}
      ORDER BY e."settledAt" ASC, e."id" ASC
      LIMIT ${limit} OFFSET ${offset}`,
  ]);
  return { total: count.total, rows };
}
