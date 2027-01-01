/**
 * Outage time-back: what follows from a horse's moved birth date (Equoria-wa1ze,
 * docs/features/admin-time-back.md) — its age, its sex and its stud listing. Apply
 * works them out from the birth dates the rulebook moved (timeBackRules.mjs) and
 * records each change; undo puts them back with the birth date or not at all.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { gameDateKey } from '../../../utils/gameTime.mjs';
import { maxActiveAgeYears, minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { listedStudStatuses, studStatuses } from '../../../constants/schema.mjs';
import { releaseRetiredHorseStaffTx } from './retiredStaffPort.mjs';
import { declineStudRequestsTx } from './studRequestPort.mjs';
import { ownerAgeChangeField } from './timeBackHorseDays.mjs';
import { birthDateExpressions, daysUntilRetirement, updateAndRecordTx } from './timeBackRules.mjs';

/**
 * Values that follow a moved birth date, recorded like every other change. Undo
 * puts them back with the birth date, never on their own (restoreBirthDatesTx).
 * A stud listing is two columns, counted once, under its status.
 */
const horseAgeRule = Object.freeze({ key: 'Horse.age', table: 'horses', column: 'age' });
const horseSexRule = Object.freeze({ key: 'Horse.sex', table: 'horses', column: 'sex' });
const studFeeRule = Object.freeze({ key: 'Horse.studFee', table: 'horses', column: 'studFee' });
const studStatusRule = Object.freeze({
  key: 'Horse.studStatus',
  table: 'horses',
  column: 'studStatus',
});

/**
 * The mark an owner's own stud decision leaves on a time-back that ended the listing
 * (Equoria-bo6o4). Not a column of horses: undo reads it and never restores it.
 */
const ownerStudChangeField = 'studListingByOwner';

/** The summary key for the stud requests an apply declines, which no undo reopens. */
const declinedRequestsKey = 'BreedingRecord.declined';

/** The game-years a horse born on `born` (SQL) is today, as the apply stores them. */
const ageOn = (w, born) =>
  Prisma.sql`GREATEST(FLOOR((${w.todayDate}::date - ${born}) / 7.0), 0)::int`;

/** A horse (alias t) listed at stud whose given age (SQL) is under 3. */
const listedUnder3 = age => Prisma.sql`
  t."studStatus" IN (${Prisma.join([...listedStudStatuses])}) AND ${age} < ${minActiveAgeYears}::int`;

/** A horse (alias t) an apply would take off stud: listed, and under 3 once its birth date moves. */
function willLeaveStud(w) {
  const { newValue, condition } = birthDateExpressions(w);
  return Prisma.sql`${condition} AND ${listedUnder3(ageOn(w, Prisma.sql`(${newValue})`))}`;
}

/**
 * The players (alias u) an apply would tell that their stud request was declined, for its
 * one ascending-id account pass (lockApplyAccountsTx), before it takes any horse.
 */
export function studRequestPlayers(w) {
  return Prisma.sql`u."id" IN (
    SELECT r."mareOwnerId" FROM "breeding_records" r JOIN "horses" t ON t."id" = r."sireId"
    WHERE r."status" = 'PENDING' AND ${willLeaveStud(w)})`;
}

/** The stud listings an apply would end and the requests it would decline (preview; reads only). */
export async function countStudEndings(client, w) {
  const [{ listings, requests }] = await client.$queryRaw`
    SELECT count(*)::int AS "listings", COALESCE(sum((
      SELECT count(*) FROM "breeding_records" r
      WHERE r."sireId" = t."id" AND r."status" = 'PENDING')), 0)::int AS "requests"
    FROM "horses" t WHERE ${willLeaveStud(w)}`;
  return { [studStatusRule.key]: listings, [declinedRequestsKey]: requests };
}

/**
 * Preview: the horses that are 21 or older now but under 21 once the birth-date rule has moved
 * them (`horsesUnretired`), and how many of those did not turn 21 during the outage
 * (`horsesUnretiredOtherwise`): after it ended, or by an age set since. A horse turned 21 during
 * the outage when its 147th day fell after the outage's start date and no later than its end date
 * (Eastern game days; one 21 on the start date is not moved at all).
 *
 * The birth date is read as it is now: a horse that a later outage's days moved was still under
 * 21 when that one began, so it turned 21 after this one ended with or without those days.
 */
export async function countHorsesUnretired(client, w) {
  if (w.days === 0) {
    return { horsesUnretired: 0, horsesUnretiredOtherwise: 0 };
  }
  const { newValue, condition } = birthDateExpressions(w);
  const [counted] = await client.$queryRaw`
    SELECT count(*)::int AS "horsesUnretired",
      count(*) FILTER (
        WHERE q."turned" <= ${w.startDate}::date OR q."turned" > ${w.endDate}::date
      )::int AS "horsesUnretiredOtherwise"
    FROM (
      SELECT t."dateOfBirth" + ${daysUntilRetirement}::int AS "turned" FROM "horses" t
      WHERE ${condition}
        AND (${w.todayDate}::date - t."dateOfBirth") >= ${daysUntilRetirement}::int
        AND (${w.todayDate}::date - (${newValue})) < ${daysUntilRetirement}::int
    ) q`;
  return counted;
}

/**
 * The horses this time-back did take from 21 or older to under 21, read from the birth dates
 * it recorded (Equoria-vzc92). A count made before the horses are held can include one whose
 * age the Owner sets in between, which the rule then leaves alone.
 */
async function countRecordedUnretired(tx, timeBackId, w) {
  const [{ n }] = await tx.$queryRaw`
    SELECT count(*)::int AS n FROM "time_back_changes"
    WHERE "timeBackId" = ${timeBackId} AND "tableName" = 'horses' AND "field" = 'dateOfBirth'
      AND (${w.todayDate}::date - ("oldValue" #>> '{}')::date) >= ${daysUntilRetirement}::int
      AND (${w.todayDate}::date - ("newValue" #>> '{}')::date) < ${daysUntilRetirement}::int`;
  return n;
}

/**
 * Recompute Horse.age for each birth date moved by this time-back, and for a horse
 * that is under 3 again (Equoria-wa1ze): call it a filly or colt again (the nightly
 * pass stored Mare or Stallion when it turned 3 inside the window) and end its stud
 * listing as its owner would, declining the pending requests (owner ruling S-Q2).
 * The horses are already locked, by the birth-date rule.
 *
 * @param {Set<string>} lockedAccounts the accounts locked before the horses: a request from
 *   anyone else (sent in between) throws `studRequestOwnersChanged`, and apply starts again
 * @returns {Promise<{ changes: Array<{ key: string, changed: number }>,
 *   notifications: object[], horsesUnretired: number }>} `notifications`: to finalize after
 *   the commit
 */
export async function applyDerivedRulesTx(tx, timeBackId, w, lockedAccounts) {
  const moved = Prisma.sql`
    SELECT ("rowId")::int FROM "time_back_changes"
    WHERE "timeBackId" = ${timeBackId} AND "tableName" = 'horses' AND "field" = 'dateOfBirth'`;
  const ageExpr = ageOn(w, Prisma.sql`t."dateOfBirth"`);
  const age = await updateAndRecordTx(
    tx,
    timeBackId,
    horseAgeRule,
    Prisma.sql`
      SELECT t."id" AS rid, t."age" AS old, ${ageExpr} AS nv FROM "horses" t
      WHERE t."id" IN (${moved}) AND t."age" IS DISTINCT FROM ${ageExpr}
      FOR NO KEY UPDATE OF t`,
  );
  const sex = await updateAndRecordTx(
    tx,
    timeBackId,
    horseSexRule,
    Prisma.sql`
      SELECT t."id" AS rid, t."sex" AS old,
        CASE t."sex" WHEN 'Mare' THEN 'Filly' ELSE 'Colt' END AS nv
      FROM "horses" t
      WHERE t."id" IN (${moved}) AND t."sex" IN ('Mare', 'Stallion')
        AND ${ageExpr} < ${minActiveAgeYears}::int
      FOR NO KEY UPDATE OF t`,
  );
  const leavingStud = Prisma.sql`t."id" IN (${moved}) AND ${listedUnder3(ageExpr)}`;
  // The fee first, while the status still says which horses are listed.
  await updateAndRecordTx(
    tx,
    timeBackId,
    studFeeRule,
    Prisma.sql`
      SELECT t."id" AS rid, t."studFee" AS old, 0 AS nv FROM "horses" t
      WHERE ${leavingStud} FOR NO KEY UPDATE OF t`,
  );
  const stud = await updateAndRecordTx(
    tx,
    timeBackId,
    studStatusRule,
    Prisma.sql`
      SELECT t."id" AS rid, t."studStatus" AS old, ${studStatuses.none}::text AS nv FROM "horses" t
      WHERE ${leavingStud} FOR NO KEY UPDATE OF t`,
  );
  const notifications = [];
  if (stud.changed > 0) {
    const left = await tx.$queryRaw`
      SELECT "rowId"::int AS "sireId" FROM "time_back_changes"
      WHERE "timeBackId" = ${timeBackId} AND "tableName" = 'horses' AND "field" = 'studStatus'
      ORDER BY 1`;
    for (const { sireId } of left) {
      notifications.push(
        ...(await declineStudRequestsTx(tx, {
          sireId,
          reason: 'listingChanged',
          lockedOwnerIds: lockedAccounts,
        })),
      );
    }
  }
  return {
    changes: [age, sex, stud, { key: declinedRequestsKey, changed: notifications.length }],
    notifications,
    horsesUnretired: await countRecordedUnretired(tx, timeBackId, w),
  };
}

/**
 * Mark every standing time-back that changed `changedField` of this horse, once each. Call it in
 * the transaction of the change it stands for, once that holds the horse. Apply and undo hold
 * the horse too, so each is either seen here or sees this mark. The mark's foreign key takes a
 * key-share lock on the time-back, which undoTimeBack's own lock on that row allows.
 */
async function markStandingTimeBacksTx(tx, horseId, changedField, markField) {
  await tx.$executeRaw`
    INSERT INTO "time_back_changes" ("timeBackId", "tableName", "rowId", "field", "oldValue", "newValue")
    SELECT c."timeBackId", c."tableName", c."rowId", ${markField}, NULL, 'true'::jsonb
    FROM "time_back_changes" c JOIN "time_backs" b ON b."id" = c."timeBackId"
    WHERE c."tableName" = 'horses' AND c."field" = ${changedField} AND c."rowId" = ${String(horseId)}
      AND b."reversedAt" IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "time_back_changes" m
        WHERE m."timeBackId" = c."timeBackId" AND m."tableName" = c."tableName"
          AND m."rowId" = c."rowId" AND m."field" = ${markField})`;
}

/**
 * The game's Owner has just set this horse's age by hand: mark every standing time-back that had
 * moved its birth date (Equoria-vzc92). Their days are no longer in the date, so an older outage
 * does not count them (daysFromLaterOutages), and undoing one leaves the date as the Owner set
 * it. The dates alone cannot show it: a set age can fall on a date a time-back wrote.
 */
export async function recordOwnerAgeChangeTx(tx, horseId) {
  await markStandingTimeBacksTx(tx, horseId, 'dateOfBirth', ownerAgeChangeField);
}

/**
 * His owner has just listed this stallion or taken him off stud: mark every time-back
 * that ended his listing and still stands, once each, so undoing it leaves his listing as
 * the owner has it (Equoria-bo6o4). The values alone cannot show it: listed and taken off
 * again, he looks exactly as the apply left him.
 */
export async function recordOwnerStudChangeTx(tx, horseId) {
  await markStandingTimeBacksTx(tx, horseId, 'studStatus', ownerStudChangeField);
}

/**
 * Undo the birth dates and everything that follows from them, horse by horse, all
 * or none (Equoria-wa1ze). A horse whose birth date still holds what the apply
 * wrote gets it back, and then:
 *  - age: its recorded value if untouched since. If the nightly pass has aged it
 *    since, the age of the restored birth date. However far behind the recorded value was,
 *    never less than the age that date gave the day before: what a nightly pass would have
 *    stored by then. So liveHorseAgeYears gives the horse's true age on the day of `now` and on
 *    the next one, also when the undo commits after midnight (Equoria-2eho9). A birthday on the
 *    day itself is left to the coming pass, which retires a horse that turns 21; one already 21
 *    is retired by the undo (lockRetiredStaffTx, releaseRetiredStaffTx).
 *  - sex: the word for the age that results.
 *  - stud listing: its recorded value if he is 3 or older again by the recorded age, or by
 *    the pass's where one has aged him since, is still off stud,
 *    and since the apply his owner has neither listed him nor taken him off
 *    (recordOwnerStudChangeTx) nor sold him (a listing is its owner's decision, so a
 *    buyer never gets the seller's). Requests declined by the apply stay declined.
 * A horse whose birth date changed since, or whose age the Owner set since, even to that same
 * date (recordOwnerAgeChangeTx), keeps all four as they are now.
 *
 * Two statements: the first takes the rows, the second reads them once held, so a
 * sale or a staff change that committed while this waited is seen.
 *
 * A sale after the time-back leaves the seller's stud listing off. Both dates come from the
 * application's clock while the horse is held: Prisma sends `soldAt` when it writes the sale, and
 * the time-back writes `appliedAt` before it lets the horse go.
 *
 * @param {Date} now - its Eastern day is the day the ages are judged on
 * @returns {Promise<{ outcomes: Record<string, { restored: number, skipped: number,
 *   skippedRows: string[] }>, wentBackIds: number[] }>} `wentBackIds`: the horses, still held,
 *   whose birth date was put back
 */
export async function restoreBirthDatesTx(tx, timeBackId, now) {
  const recorded = field => Prisma.sql`
    SELECT "rowId"::int AS "horseId", "oldValue" #>> '{}' AS "old", "newValue" #>> '{}' AS "new"
    FROM "time_back_changes"
    WHERE "timeBackId" = ${timeBackId} AND "tableName" = 'horses' AND "field" = ${field}`;
  const held = await tx.$queryRaw`
    SELECT h."id" FROM "horses" h JOIN (${recorded('dateOfBirth')}) b ON b."horseId" = h."id"
    WHERE h."dateOfBirth" = b."new"::date
      AND NOT EXISTS (
        SELECT 1 FROM (${recorded(ownerAgeChangeField)}) m WHERE m."horseId" = h."id"
      )
    ORDER BY h."id"
    FOR NO KEY UPDATE OF h`;
  const heldIds = held.map(row => row.id);
  const daysOld = Prisma.sql`(${gameDateKey(now)}::date - b."old"::date)`;
  const restoredHorses = await tx.$queryRaw`
    WITH aged AS (
      SELECT h."id", b."old"::date AS "born",
        CASE
          WHEN a."horseId" IS NULL THEN h."age"
          WHEN h."age" IS NOT DISTINCT FROM a."new"::int THEN a."old"::int
          ELSE GREATEST(h."age", LEAST(${maxActiveAgeYears}::int, FLOOR(${daysOld} / 7.0)::int))
        END AS "givenAge",
        GREATEST(FLOOR((${daysOld} - 1) / 7.0), 0)::int AS "ageTheDayBefore",
        s."old" AS "studStatus", f."old"::int AS "studFee",
        s."horseId" IS NOT NULL AND h."studStatus" = s."new"
          AND h."studFee" IS NOT DISTINCT FROM f."new"::int
          AND NOT EXISTS (
            SELECT 1 FROM "horse_sales" sale JOIN "time_backs" tb ON tb."id" = ${timeBackId}
            WHERE sale."horseId" = h."id" AND sale."soldAt" >= tb."appliedAt"
          )
          AND NOT EXISTS (
            SELECT 1 FROM (${recorded(ownerStudChangeField)}) m WHERE m."horseId" = h."id"
          ) AS "stillOffStud"
      FROM "horses" h
      JOIN (${recorded('dateOfBirth')}) b ON b."horseId" = h."id"
      LEFT JOIN (${recorded('age')}) a ON a."horseId" = h."id"
      LEFT JOIN (${recorded('studStatus')}) s ON s."horseId" = h."id"
      LEFT JOIN (${recorded('studFee')}) f ON f."horseId" = h."id"
      WHERE h."id" = ANY(${heldIds}::int[])
    ),
    resulting AS (
      SELECT aged.*, GREATEST("givenAge", "ageTheDayBefore") AS "age",
        GREATEST("givenAge", "ageTheDayBefore") >= ${minActiveAgeYears}::int AS "grown",
        "stillOffStud" AND "givenAge" >= ${minActiveAgeYears}::int AS "relisted"
      FROM aged
    )
    UPDATE "horses" u SET
      "dateOfBirth" = r."born",
      "age" = r."age",
      "sex" = CASE
        WHEN r."grown" AND u."sex" = 'Filly' THEN 'Mare'
        WHEN r."grown" AND u."sex" = 'Colt' THEN 'Stallion'
        WHEN NOT r."grown" AND u."sex" = 'Mare' THEN 'Filly'
        WHEN NOT r."grown" AND u."sex" = 'Stallion' THEN 'Colt'
        ELSE u."sex" END,
      "studStatus" = CASE WHEN r."relisted" THEN r."studStatus" ELSE u."studStatus" END,
      "studFee" = CASE WHEN r."relisted" THEN r."studFee" ELSE u."studFee" END
    FROM resulting r WHERE u."id" = r."id"
    RETURNING u."id", r."relisted"`;

  const wentBack = new Set(restoredHorses.map(row => row.id));
  const relisted = new Set(restoredHorses.filter(row => row.relisted).map(row => row.id));
  const outcomes = {};
  for (const [key, field, back] of [
    ['Horse.dateOfBirth', 'dateOfBirth', wentBack],
    [horseAgeRule.key, horseAgeRule.column, wentBack],
    [horseSexRule.key, horseSexRule.column, wentBack],
    [studStatusRule.key, studStatusRule.column, relisted],
  ]) {
    const rows = await tx.$queryRaw`${recorded(field)} ORDER BY 1`;
    const skippedRows = rows.filter(row => !back.has(row.horseId)).map(row => String(row.horseId));
    outcomes[key] = {
      restored: rows.length - skippedRows.length,
      skipped: skippedRows.length,
      skippedRows: skippedRows.slice(0, 50),
    };
  }
  return { outcomes, wentBackIds: [...wentBack] };
}

/**
 * The horses an undo made 21 or over again get what turning 21 gives (Equoria-2eho9, owner
 * rulings 2026-10-23): their groom, rider and trainer assignments end, by the horses module's own
 * step. A player could assign them while the time-back had the horse under 21, and the nightly
 * pass skips a horse whose stored age is already current. A mare in foal keeps hers until she
 * foals.
 *
 * This finds those horses and takes their staff rows, grooms, riders, then trainers, each lowest
 * id first. Call it with the horses held (assigning needs the horse, so no assignment is added),
 * after their in-foal dates are back and before any assignment is restored: letting a groom or
 * trainer go holds its row and then waits for its assignments, so the row comes first here too.
 *
 * @param {object} tx - the undo's transaction
 * @param {number[]} horseIds - the horses whose birth date the undo put back
 * @param {Date} now - its Eastern day is the day their age is judged on
 * @returns {Promise<number[]>} the horses to release, for releaseRetiredStaffTx
 */
export async function lockRetiredStaffTx(tx, horseIds, now) {
  const retirees = await tx.$queryRaw`
    SELECT h."id" FROM "horses" h
    WHERE h."id" = ANY(${horseIds}::int[]) AND h."inFoalSinceDate" IS NULL
      AND (${gameDateKey(now)}::date - h."dateOfBirth") >= ${daysUntilRetirement}::int
      AND (
        EXISTS (SELECT 1 FROM "groom_assignments" a WHERE a."foalId" = h."id" AND a."isActive")
        OR EXISTS (SELECT 1 FROM "rider_assignments" a WHERE a."horseId" = h."id" AND a."isActive")
        OR EXISTS (SELECT 1 FROM "trainer_assignments" a WHERE a."horseId" = h."id" AND a."isActive")
      )
    ORDER BY h."id"`;
  if (retirees.length === 0) {
    return [];
  }
  const ids = retirees.map(row => row.id);
  await tx.$queryRaw`
    SELECT "id" FROM "grooms" WHERE "id" IN (
      SELECT "groomId" FROM "groom_assignments" WHERE "foalId" = ANY(${ids}::int[]) AND "isActive")
    ORDER BY "id" FOR NO KEY UPDATE`;
  await tx.$queryRaw`
    SELECT "id" FROM "riders" WHERE "id" IN (
      SELECT "riderId" FROM "rider_assignments" WHERE "horseId" = ANY(${ids}::int[]) AND "isActive")
    ORDER BY "id" FOR NO KEY UPDATE`;
  await tx.$queryRaw`
    SELECT "id" FROM "trainers" WHERE "id" IN (
      SELECT "trainerId" FROM "trainer_assignments"
      WHERE "horseId" = ANY(${ids}::int[]) AND "isActive")
    ORDER BY "id" FOR NO KEY UPDATE`;
  return ids;
}

/**
 * End the assignments of the horses lockRetiredStaffTx returned, horse by horse, lowest id first.
 *
 * @param {object} tx - the undo's transaction
 * @param {number[]} horseIds
 * @param {Date} now - its Eastern day is the day their age is judged on
 */
export async function releaseRetiredStaffTx(tx, horseIds, now) {
  for (const id of horseIds) {
    await releaseRetiredHorseStaffTx(tx, id, now);
  }
}
