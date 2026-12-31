/**
 * Outage time-back: what each moved field does, as SQL (Equoria-puj1e.5,
 * docs/features/admin-time-back.md "Rulebook").
 *
 * Every rule updates its rows with a database-side expression over the row's
 * CURRENT value, under a row lock, and writes one time_back_changes row per
 * changed value (old and new) in the same statement. So a player action that
 * commits during apply is never overwritten (it waits for the lock and then
 * writes its own value) and never shifted twice (a value already at or after
 * the window's end is left alone).
 *
 * The row lock is FOR NO KEY UPDATE, the lock an UPDATE of these columns takes
 * (no moved column is a key), never FOR UPDATE (Equoria-puj1e.5.2): a player
 * write that only references a locked row, such as a show entry naming the
 * horse, takes a key-share lock on it, which FOR UPDATE blocked. A show entry
 * holding its show then waited for the apply's horse while the apply waited for
 * the show: a deadlock.
 *
 * Instants are bound as ISO text and cast through timestamptz to UTC, never as
 * raw Date binds (a non-UTC session shifts those, Equoria-7uphu). Calendar
 * columns (`@db.Date`) move by the pause rounded to whole days, read on the
 * Eastern game calendar (owner ruling 2026-10-09).
 *
 * Table and column names come only from the constant list below, never from a request.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { gameTimeZone } from '../../../utils/gameTime.mjs';
import { careerTickTables } from '../../../utils/staffCareerTicks.mjs';
import { pastEventFields, pendingDeadlineFields } from './timeBackClassification.mjs';
import { birthDateDays, daysFromLaterOutages, daysHere } from './timeBackHorseDays.mjs';
import { trainerCareRules } from './timeBackTrainerRules.mjs';

export { wholeGameWeeks, windowParams } from './timeBackWindow.mjs';

const daysUntilRetirement = 21 * 7; // a horse retires at 21 game-years; 7 days each

/**
 * The moved fields. `key` is the classification key ('Model.field'); `table`,
 * `column` and `id` (the primary key column, 'id' unless given) are the
 * database names. `type` is the SQL type a recorded value is cast back to on
 * undo.
 *
 * `afterCounters`: a staff assignment. Letting a groom or trainer go locks them and then
 * their assignments. The job counters are what first locks a paid-up groom or trainer, so
 * apply and undo move these after the counters (Equoria-n92w8). The counters themselves
 * cannot come earlier: a groom is locked after the shows, as in a show entry.
 */
const fieldRules = Object.freeze([
  // Equoria-0p4lt: first, so apply locks a player's membership and job before any horse. Undo
  // locks horses first, so no other transaction may lock both a horse and one of these rows.
  {
    key: 'PremiumMembership.endsAt',
    table: 'premium_memberships',
    column: 'endsAt',
    id: 'userId',
    // Not one given after the outage began, nor one the Owner ended.
    extra: w => Prisma.sql`t."startsAt" < ${w.s} AND t."endedAt" IS NULL`,
  },
  { key: 'PlayerJob.pickedAt', table: 'player_jobs', column: 'pickedAt', id: 'userId' },
  // Rule 1: past events.
  {
    key: 'Horse.dateOfBirth',
    table: 'horses',
    column: 'dateOfBirth',
    type: 'date',
    ...birthDateDays, // Only horses under 21 at the start; one that turned 21 inside goes back to 20.
    extra: w => Prisma.sql`t."dateOfBirth" > (${w.startDate}::date - ${daysUntilRetirement}::int)`,
  },
  {
    key: 'Horse.traitRevealCompletedAt',
    table: 'horses',
    column: 'traitRevealCompletedAt',
    // q391 / Equoria-z4v77.2: reset the final completion receipt, never the roll cursor.
    clearInWindow: true,
  },
  { key: 'Horse.lastBredDate', table: 'horses', column: 'lastBredDate', type: 'date' },
  { key: 'Horse.lastVettedDate', table: 'horses', column: 'lastVettedDate', type: 'date' },
  { key: 'Horse.inFoalSinceDate', table: 'horses', column: 'inFoalSinceDate' },
  { key: 'Horse.lastGroomed', table: 'horses', column: 'lastGroomed' },
  { key: 'Horse.lastShod', table: 'horses', column: 'lastShod' },
  { key: 'Horse.lastFedDate', table: 'horses', column: 'lastFedDate' },
  { key: 'TrainingLog.trainedAt', table: 'training_logs', column: 'trainedAt' },
  {
    key: 'GroomAssignment.createdAt',
    table: 'groom_assignments',
    column: 'createdAt',
    afterCounters: true,
  },
  {
    key: 'GroomAssignment.startDate',
    table: 'groom_assignments',
    column: 'startDate',
    afterCounters: true,
  },
  // Interactions inside the trailing care windows (the longest is 60 days).
  {
    key: 'GroomInteraction.timestamp',
    table: 'groom_interactions',
    column: 'timestamp',
    extra: w => Prisma.sql`t."timestamp" > ${w.careWindowStart}`,
  },
  {
    key: 'GroomInteraction.createdAt',
    table: 'groom_interactions',
    column: 'createdAt',
    extra: w => Prisma.sql`t."timestamp" > ${w.careWindowStart}`,
  },
  ...trainerCareRules,
  {
    key: 'StaffMarketplaceState.lastRefresh',
    table: 'staff_marketplace_state',
    column: 'lastRefresh',
  },
  // Owner ruling q383 (2026-11-18): the clocks added after the survey.
  { key: 'Horse.hungerSince', table: 'horses', column: 'hungerSince' },
  { key: 'Rider.freeAgentSince', table: 'riders', column: 'freeAgentSince' },
  {
    key: 'GroomRetirementSchedule.noticeSentAt',
    table: 'groom_retirement_schedules',
    column: 'noticeSentAt',
    id: 'groomId',
  },
  {
    key: 'RiderRetirementSchedule.noticeSentAt',
    table: 'rider_retirement_schedules',
    column: 'noticeSentAt',
    id: 'riderId',
  },
  // Rule 2: pending deadlines.
  { key: 'Horse.trainingCooldown', table: 'horses', column: 'trainingCooldown' },
  {
    key: 'Show.closeDate',
    table: 'shows',
    column: 'closeDate',
    extra: () => Prisma.sql`t."status" = 'open'`,
  },
  {
    key: 'Show.runDate',
    table: 'shows',
    column: 'runDate',
    extra: () => Prisma.sql`t."status" = 'open'`,
  },
  {
    key: 'ClubElection.startsAt',
    table: 'ClubElection',
    column: 'startsAt',
    extra: () => Prisma.sql`t."status" <> 'closed'`,
  },
  {
    key: 'ClubElection.endsAt',
    table: 'ClubElection',
    column: 'endsAt',
    extra: () => Prisma.sql`t."status" <> 'closed'`,
  },
  // Bucketed by pay week: the pause moves it in whole weeks only.
  { key: 'Groom.feeUnpaidSince', table: 'grooms', column: 'feeUnpaidSince', weekly: true },
  // q383: mirrors Groom.feeUnpaidSince (a rider's unpaid pay week).
  { key: 'Rider.feeUnpaidSince', table: 'riders', column: 'feeUnpaidSince', weekly: true },
  // q383: a Hall of Fame round (weekly or run-off) still being voted on.
  {
    key: 'HallOfFameRound.startsAt',
    table: 'HallOfFameRound',
    column: 'startsAt',
    extra: () => Prisma.sql`t."closedAt" IS NULL`,
  },
  {
    key: 'HallOfFameRound.endsAt',
    table: 'HallOfFameRound',
    column: 'endsAt',
    extra: () => Prisma.sql`t."closedAt" IS NULL`,
  },
  // Equoria-m1wpx (Q-DESK-581 A): a waiting reward gets the lost time added to its deadline. Only
  // a set whose week had started when the outage began has a reward waiting; a future week's
  // deadline stays tied to its own week ('YYYY-MM-DD' keys compare in date order).
  {
    key: 'WeeklyTaskSet.claimClosesAt',
    table: 'WeeklyTaskSet',
    column: 'claimClosesAt',
    extra: w => Prisma.sql`t."weekKey" <= ${w.startDate}`,
  },
  // Equoria-sanaf: the last moment to make a quarter's pennant. One already past never reopens.
  {
    key: 'ClubPrestigeQuarter.closesAt',
    table: 'club_prestige_quarters',
    column: 'closesAt',
  },
]);

const ruleOf = key =>
  pastEventFields.includes(key)
    ? 'pastEvent'
    : pendingDeadlineFields.includes(key)
      ? 'pendingDeadline'
      : null;

for (const rule of fieldRules) {
  if (!ruleOf(rule.key)) {
    throw new Error(`timeBackRules: ${rule.key} is not classified as moved`);
  }
}

/** Every moved field's rule, with its classification attached. */
export const movedFieldRules = Object.freeze(
  fieldRules.map(rule => Object.freeze({ id: 'id', ...rule, rule: ruleOf(rule.key) })),
);

/** The moved fields in the order apply and undo lock them: these, the job counters, the rest. */
export const rulesBeforeCounters = Object.freeze(movedFieldRules.filter(r => !r.afterCounters));
export const rulesAfterCounters = Object.freeze(movedFieldRules.filter(r => r.afterCounters));

/**
 * Rule 3: job counters. Each row gives back exactly the career weeks the weekly
 * pass recorded for it inside the window (staff_career_ticks, written with each
 * increment; backend/utils/staffCareerTicks.mjs), never a week the pass did not
 * add (Codex r2 #2/#3). A retired staff member keeps its weeks: its retirement
 * stands, like every other irreversible effect.
 *
 * Each recorded week is given back at most once (Equoria-puj1e.5.1): apply
 * marks every week it gives back with one time_back_changes row (table
 * `staff_career_ticks`, the week's id, field `givenBack`), and a week marked by
 * a time-back that has not been undone is never given back again. Undo adds
 * back exactly the weeks its apply took (`counter: true` below), whatever the
 * count is now, and its marks stop counting once the time-back is undone.
 */
export const jobCounterRules = Object.freeze(
  [
    { key: 'Groom.careerWeeks', staffKind: 'groom' },
    { key: 'Rider.careerWeeks', staffKind: 'rider' },
    { key: 'Trainer.careerWeeks', staffKind: 'trainer' },
  ].map(rule =>
    Object.freeze({ ...rule, table: careerTickTables[rule.staffKind], column: 'careerWeeks' }),
  ),
);

/**
 * Whether the career-week record is complete for the whole window: it starts
 * no earlier than the record does (staff_career_tick_ledger). Otherwise a pass
 * may have added weeks nobody recorded, so the counters are left alone.
 */
export async function careerTicksCoverWindow(client, window) {
  const rows = await client.$queryRaw`
    SELECT "completeSince" FROM "staff_career_tick_ledger" WHERE "id" = 1`;
  const since = rows[0]?.completeSince;
  // No `instanceof Date`: a Prisma Date may come from another realm (Equoria-s20o).
  return (
    since !== null && since !== undefined && window.start.getTime() >= new Date(since).getTime()
  );
}

const birthDateKey = 'Horse.dateOfBirth';

const restorableField = r => ({
  key: r.key,
  table: r.table,
  column: r.column,
  id: r.id,
  type: r.type ?? 'timestamp(3)',
});

/**
 * Active columns and retired audit keys undo restores one by one. A horse's birth
 * date and what follows from it are restored together by restoreBirthDatesTx (timeBackBirthDates.mjs).
 * The order is apply's lock order.
 */
export const restorableColumns = Object.freeze([
  ...rulesBeforeCounters.filter(r => r.key !== birthDateKey).map(restorableField),
  ...jobCounterRules.map(r => ({
    key: r.key,
    table: r.table,
    column: r.column,
    id: 'id',
    type: 'int',
    counter: true,
  })),
  ...rulesAfterCounters.map(restorableField),
  // Audit labels only. Earlier releases recorded time_back_changes rows under
  // these two names; Equoria-z4v77.4 dropped both columns, so undo reports
  // those rows as skipped from time_back_changes alone and never reads or
  // writes foal_development (restoreColumnTx `retired`).
  {
    key: 'FoalDevelopment.currentDay',
    table: 'foal_development',
    column: 'currentDay',
    retired: true,
  },
  {
    key: 'FoalDevelopment.finalDayEvaluatedAt',
    table: 'foal_development',
    column: 'finalDayEvaluatedAt',
    retired: true,
  },
]);

const ident = name => Prisma.raw(`"${name}"`);

/**
 * A UTC timestamp column moved `weeks` Eastern calendar weeks at the same
 * Eastern clock time (not 168 hours each). Postgres reads a moved time that
 * the clocks skip an hour later, and one they repeat as the second.
 */
function inGameWeeks(col, weeks) {
  const zone = Prisma.sql`${gameTimeZone}::text`;
  const wall = Prisma.sql`((${col} AT TIME ZONE 'UTC') AT TIME ZONE ${zone})`;
  return Prisma.sql`(((${wall} + make_interval(days => ${weeks * 7}::int)) AT TIME ZONE ${zone}) AT TIME ZONE 'UTC')`;
}

/** The new-value expression and the WHERE condition of a moved field. */
function fieldExpressions(rule, w) {
  const col = Prisma.sql`t.${ident(rule.column)}`;
  let newValue;
  let condition;
  if (rule.type === 'date') {
    const later = rule.laterDays?.(w) ?? Prisma.sql`0`;
    const ed = Prisma.sql`(${w.endDate}::date + ${later})`;
    const moved = Prisma.sql`${col} + ${rule.days?.(w) ?? Prisma.sql`${w.days}::int`}`;
    newValue = Prisma.sql`CASE WHEN ${col} <= ${w.startDate}::date + ${later} THEN ${moved} ELSE LEAST(${moved}, ${ed}) END`;
    condition = Prisma.sql`${col} IS NOT NULL AND ${col} < ${ed}`;
  } else if (rule.rule === 'pastEvent') {
    // An event inside the window lands on its end, or is undone (clearInWindow).
    const inWindow = rule.clearInWindow ? Prisma.sql`NULL` : w.e;
    newValue = Prisma.sql`CASE WHEN ${col} <= ${w.s} THEN ${col} + ${w.pause} ELSE ${inWindow} END`;
    condition = Prisma.sql`${col} IS NOT NULL AND ${col} < ${w.e}`;
  } else {
    newValue = rule.weekly ? inGameWeeks(col, w.weeks) : Prisma.sql`${col} + ${w.pause}`;
    condition = Prisma.sql`${col} IS NOT NULL AND ${col} > ${w.s}`;
  }
  if (rule.extra) {
    condition = Prisma.sql`${condition} AND ${rule.extra(w)}`;
  }
  // A row whose value would not change is not touched or recorded.
  condition = Prisma.sql`${condition} AND (${newValue}) IS DISTINCT FROM ${col}`;
  return { newValue, condition };
}

/** The birth-date rule as SQL (`newValue`, `condition`) over horses alias t, for what follows from it. */
export function birthDateExpressions(w) {
  return fieldExpressions(
    movedFieldRules.find(rule => rule.key === birthDateKey),
    w,
  );
}

/** Whether a moved field's rule does nothing for this pause (e.g. under a week). */
export function ruleIsIdle(rule, w) {
  return Boolean(rule.weekly) && w.weeks === 0;
}

/**
 * Lock, update and record one rule's rows: returns how many values changed.
 * `select` yields (rid, old, nv) rows from alias t; the rows are locked FOR NO
 * KEY UPDATE OF t and their new values are recomputed on the locked version.
 */
export async function updateAndRecordTx(tx, timeBackId, { table, column, key, id = 'id' }, select) {
  const pk = ident(id);
  const recorded = await tx.$executeRaw`
    WITH target AS (${select}),
    upd AS (
      UPDATE ${ident(table)} u SET ${ident(column)} = target.nv
      FROM target WHERE u.${pk} = target.rid
      RETURNING u.${pk} AS rid, target.old AS old, u.${ident(column)} AS new
    )
    INSERT INTO "time_back_changes" ("timeBackId", "tableName", "rowId", "field", "oldValue", "newValue")
    SELECT ${timeBackId}, ${table}, upd.rid::text, ${column}, to_jsonb(upd.old), to_jsonb(upd.new) FROM upd`;
  return { key, changed: recorded };
}

/**
 * Apply one moved-field rule inside the apply transaction.
 * @param {number[]} [heldIds] move only these rows: for a horse rule, the horses already held
 *   (lockHorsesForApplyTx), never one saved since
 */
export function applyFieldRuleTx(tx, timeBackId, rule, w, heldIds) {
  const { newValue, condition } = fieldExpressions(rule, w);
  const onlyHeld = heldIds
    ? Prisma.sql`AND t.${ident(rule.id)} = ANY(${heldIds}::int[])`
    : Prisma.empty;
  const select = Prisma.sql`
    SELECT t.${ident(rule.id)} AS rid, t.${ident(rule.column)} AS old, ${newValue} AS nv
    FROM ${ident(rule.table)} t WHERE ${condition} ${onlyHeld} FOR NO KEY UPDATE OF t`;
  return updateAndRecordTx(tx, timeBackId, rule, select);
}

/** How many rows a moved-field rule would change, without locking or writing. */
export async function countFieldRule(client, rule, w) {
  const { condition } = fieldExpressions(rule, w);
  const [{ n }] = await client.$queryRaw`
    SELECT count(*)::int AS n FROM ${ident(rule.table)} t WHERE ${condition}`;
  return n;
}

const tickTable = 'staff_career_ticks';
const givenBackField = 'givenBack';

/**
 * The weeks one counter's pass recorded inside the window that no standing
 * (not undone) time-back has given back yet: rows ("id", "staffId", "tickedAt").
 * The given-back lookup uses the (tableName, field, rowId) index.
 */
function openTicks(rule, w) {
  return Prisma.sql`
    SELECT tk."id", tk."staffId", tk."tickedAt" FROM "staff_career_ticks" tk
    WHERE tk."staffKind" = ${rule.staffKind} AND tk."tickedAt" >= ${w.s} AND tk."tickedAt" < ${w.e}
      AND NOT EXISTS (
        SELECT 1 FROM "time_back_changes" g JOIN "time_backs" b ON b."id" = g."timeBackId"
        WHERE g."tableName" = ${tickTable} AND g."field" = ${givenBackField}
          AND g."rowId" = tk."id"::text AND b."reversedAt" IS NULL
      )`;
}

/**
 * The rows of one counter that the weekly pass aged inside the window, with
 * how many of those weeks are not yet given back, as FROM-clause SQL over
 * aliases t and k.
 */
function tickedRows(rule, w) {
  return Prisma.sql`
    ${ident(rule.table)} t
    JOIN (
      SELECT o."staffId", count(*)::int AS weeks FROM (${openTicks(rule, w)}) o
      GROUP BY o."staffId"
    ) k ON k."staffId" = t."id"
    WHERE t."retired" = false AND t.${ident(rule.column)} > 0`;
}

/**
 * Give back the career weeks one counter's pass recorded inside the window and
 * not yet given back: one statement lowers each row, records the change, and
 * marks the weeks it gave back as given back by this time-back.
 *
 * Rows are locked in ascending id order (Equoria-tosyd): `target` is
 * MATERIALIZED, so its sorted, locked rows are produced before any is updated.
 * A count never goes below 0; when that floor stops it short, only as many
 * weeks as it took (old minus new, latest first) are marked, and the rest stay
 * open for a later time-back.
 */
export async function applyCounterRuleTx(tx, timeBackId, rule, w) {
  const col = Prisma.sql`t.${ident(rule.column)}`;
  const column = ident(rule.column);
  const [{ changed }] = await tx.$queryRaw`
    WITH target AS MATERIALIZED (
      SELECT t."id" AS rid, ${col} AS old, GREATEST(${col} - k.weeks, 0) AS nv
      FROM ${tickedRows(rule, w)}
      ORDER BY t."id"
      FOR NO KEY UPDATE OF t
    ),
    upd AS (
      UPDATE ${ident(rule.table)} u SET ${column} = target.nv
      FROM target WHERE u."id" = target.rid
      RETURNING u."id" AS rid, target.old AS old, u.${column} AS new
    ),
    counted AS (
      INSERT INTO "time_back_changes" ("timeBackId", "tableName", "rowId", "field", "oldValue", "newValue")
      SELECT ${timeBackId}, ${rule.table}, upd.rid::text, ${rule.column}, to_jsonb(upd.old), to_jsonb(upd.new)
      FROM upd
      RETURNING 1
    ),
    given AS (
      INSERT INTO "time_back_changes" ("timeBackId", "tableName", "rowId", "field", "oldValue", "newValue")
      SELECT ${timeBackId}, ${tickTable}, o."id"::text, ${givenBackField}, NULL, 'true'::jsonb
      FROM (
        SELECT o."id", o."staffId",
          row_number() OVER (PARTITION BY o."staffId" ORDER BY o."tickedAt" DESC, o."id" DESC) AS n
        FROM (${openTicks(rule, w)}) o
      ) o
      JOIN upd ON upd.rid = o."staffId"
      WHERE o.n <= upd.old - upd.new
      RETURNING 1
    )
    SELECT (SELECT count(*)::int FROM counted) AS changed, (SELECT count(*)::int FROM given) AS marked`;
  return { key: rule.key, changed };
}

/** How many counter rows giving the weeks back would change. */
export async function countCounterRule(client, rule, w) {
  const [{ n }] = await client.$queryRaw`SELECT count(*)::int AS n FROM ${tickedRows(rule, w)}`;
  return n;
}

/** Horses that are 21 or older now but go back under 21 when their birth date moves. */
export async function countHorsesUnretired(client, w) {
  if (w.days === 0) {
    return 0;
  }
  const [{ n }] = await client.$queryRaw`
    SELECT count(*)::int AS n FROM "horses" t
    WHERE t."dateOfBirth" <= ${w.startDate}::date + ${daysFromLaterOutages(w)}
      AND t."dateOfBirth" > (${w.startDate}::date - ${daysUntilRetirement}::int)
      AND (${w.todayDate}::date - t."dateOfBirth") >= ${daysUntilRetirement}::int
      AND (${w.todayDate}::date - (t."dateOfBirth" + ${daysHere(w)})) < ${daysUntilRetirement}::int`;
  return n;
}

/**
 * Undo one column: restore each recorded old value only where the field still
 * holds the value the time-back wrote. Returns restored and skipped counts and
 * up to 50 skipped row ids: every recorded row the undo did not restore (play
 * changed it since, even back to its old value, or it is gone).
 *
 * A career-week counter (`counter`) instead gets back exactly the weeks the
 * apply took from it, added to whatever it holds now (weeks gained since stay).
 */
export async function restoreColumnTx(
  tx,
  timeBackId,
  { table, column, id = 'id', type, counter, retired },
) {
  if (counter) {
    return restoreCounterTx(tx, timeBackId, { table, column });
  }
  const changes = Prisma.sql`
    SELECT "id", "rowId", "oldValue", "newValue" FROM "time_back_changes"
    WHERE "timeBackId" = ${timeBackId} AND "tableName" = ${table} AND "field" = ${column}`;
  // A later change proves a cleared receipt was reissued in between: apply
  // never records an already-NULL receipt. Keep that evidence even if the
  // later time-back was undone. The exclusive job barrier serializes applies
  // and undos, so the change IDs order the writes to this receipt.
  const receiptGuard =
    table === 'horses' && column === 'traitRevealCompletedAt'
      ? Prisma.sql`AND (c."newValue" IS NOT NULL OR NOT EXISTS (
          SELECT 1 FROM "time_back_changes" later
          WHERE later."tableName" = ${table} AND later."field" = ${column}
            AND later."rowId" = c."rowId" AND later."id" > c."id"
        ))`
      : Prisma.empty;
  const [{ total }] = await tx.$queryRaw`
    SELECT count(*)::int AS total FROM "time_back_changes"
    WHERE "timeBackId" = ${timeBackId} AND "tableName" = ${table} AND "field" = ${column}`;
  if (total === 0) {
    return { restored: 0, skipped: 0, skippedRows: [] };
  }
  if (retired) {
    const rows = await tx.timeBackChange.findMany({
      where: { timeBackId, tableName: table, field: column },
      orderBy: { rowId: 'asc' },
      select: { rowId: true },
      take: 50,
    });
    return { restored: 0, skipped: total, skippedRows: rows.map(row => row.rowId) };
  }
  const cast = Prisma.raw(type);
  const pk = ident(id);
  const [{ restored, skippedRows }] = await tx.$queryRaw`
    WITH c AS (${changes}),
    locked AS (
      SELECT u.${pk} AS "lockedId" FROM ${ident(table)} u JOIN c ON u.${pk}::text = c."rowId"
      WHERE u.${ident(column)} IS NOT DISTINCT FROM (c."newValue" #>> '{}')::${cast}
      ${receiptGuard}
      FOR NO KEY UPDATE OF u
    ),
    upd AS (
      UPDATE ${ident(table)} u SET ${ident(column)} = (c."oldValue" #>> '{}')::${cast}
      FROM c WHERE u.${pk}::text = c."rowId" AND u.${pk} IN (SELECT "lockedId" FROM locked)
      RETURNING u.${pk}::text AS "rowId"
    )
    SELECT (SELECT count(*)::int FROM upd) AS restored,
      ARRAY(
        SELECT c."rowId" FROM c WHERE c."rowId" NOT IN (SELECT "rowId" FROM upd)
        ORDER BY c."rowId" LIMIT 50
      ) AS "skippedRows"`;
  return { restored, skipped: total - restored, skippedRows };
}

/**
 * Undo one career-week counter: add back to each row the weeks this time-back
 * took from it (recorded old minus new), never lowering a value and touching
 * only rows the apply changed. A row that is gone, or that the addition would
 * overflow, is skipped and listed. The weeks' given-back marks stop counting
 * when the time-back is marked undone, so a later time-back may give them back.
 *
 * Rows are locked in ascending id order (Equoria-tosyd), whatever order the
 * change rows were recorded in: `locked` is MATERIALIZED and sorted, and the
 * update touches only rows it has produced.
 */
async function restoreCounterTx(tx, timeBackId, { table, column }) {
  const col = ident(column);
  const [{ total, restored, skippedRows }] = await tx.$queryRaw`
    WITH c AS (
      SELECT "rowId", (("oldValue" #>> '{}')::int - ("newValue" #>> '{}')::int)::bigint AS taken
      FROM "time_back_changes"
      WHERE "timeBackId" = ${timeBackId} AND "tableName" = ${table} AND "field" = ${column}
    ),
    locked AS MATERIALIZED (
      SELECT u."id" AS "lockedId", c.taken FROM ${ident(table)} u JOIN c ON u."id" = c."rowId"::int
      WHERE c.taken > 0
      ORDER BY u."id"
      FOR NO KEY UPDATE OF u
    ),
    upd AS (
      UPDATE ${ident(table)} u SET ${col} = (u.${col} + l.taken)::int
      FROM locked l WHERE u."id" = l."lockedId" AND u.${col} + l.taken <= 2147483647
      RETURNING u."id"::text AS "rowId"
    )
    SELECT (SELECT count(*)::int FROM c) AS total, (SELECT count(*)::int FROM upd) AS restored,
      ARRAY(
        SELECT c."rowId" FROM c WHERE c."rowId" NOT IN (SELECT "rowId" FROM upd)
        ORDER BY c."rowId" LIMIT 50
      ) AS "skippedRows"`;
  return { restored, skipped: total - restored, skippedRows };
}
