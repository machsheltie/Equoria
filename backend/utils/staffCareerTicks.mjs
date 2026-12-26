/**
 * The career-week record (Equoria-puj1e.5, Codex r2 #2/#3;
 * docs/features/admin-time-back.md, rule 3).
 *
 * Every career week a weekly staff pass adds to a groom, rider or trainer is
 * recorded in staff_career_ticks in the SAME statement or transaction as the
 * increment, so a record exists exactly when the week was added. An outage
 * time-back gives back only the weeks recorded inside its window, to the staff
 * they were added to — never a week the pass skipped (an inactive groom) or
 * failed to add (a per-groom error, or the trainers' half failing after the
 * riders' half committed).
 *
 * The record is also what keeps a year to a week (Equoria-bvddn.18): given `onceSince`, a pass
 * adds no week to staff who have one recorded since then, so a second run in the same game week
 * ages nobody again. A week a time-back gave back still counts: its undo adds that week again.
 *
 * Instants are bound as ISO text through timestamptz to UTC, never as raw Date
 * binds (a non-UTC session shifts those, Equoria-7uphu).
 */

import { Prisma } from '../../packages/database/prismaClient.mjs';

/** The staff table each recorded kind's week was added to. */
export const careerTickTables = Object.freeze({
  groom: 'grooms',
  rider: 'riders',
  trainer: 'trainers',
});

const utcInstant = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/**
 * Add one career week to the `staffKind` rows matching `condition` (SQL over
 * the staff table) and record each, in one statement: both happen or neither
 * does. Resolves to how many were aged.
 */
function tickStaff(client, staffKind, condition, at) {
  const table = Prisma.raw(`"${careerTickTables[staffKind]}"`);
  const when = utcInstant(at);
  return client.$executeRaw`
    WITH ticked AS (
      UPDATE ${table} SET "careerWeeks" = "careerWeeks" + 1, "updatedAt" = ${when}
      WHERE ${condition}
      RETURNING "id"
    )
    INSERT INTO "staff_career_ticks" ("staffKind", "staffId", "tickedAt")
    SELECT ${staffKind}, "id", ${when} FROM ticked`;
}

/** One career week for one staff member, recorded. Resolves to 1, or 0 when there is no such row. */
export function tickOneStaff(client, staffKind, staffId, at = new Date()) {
  return tickStaff(client, staffKind, Prisma.sql`"id" = ${staffId}`, at);
}

/**
 * Has this staff member a career week recorded since `since`? Ask while holding its row lock, on
 * the client that holds it: every week is recorded under that lock.
 */
export async function tickedSince(client, staffKind, staffId, since) {
  const tick = await client.staffCareerTick.findFirst({
    where: { staffKind, staffId, tickedAt: { gte: since } },
    select: { id: true },
  });
  return tick !== null;
}

/**
 * One career week for every staff member of `staffKind` not retired, each recorded. A new
 * rider waiting in the pool for its first hire does not age (Equoria-cs5sh.3); one a player
 * holds, or ever held, does. The player check covers a rider hired by an older server
 * during a deploy, which has no hire date.
 *
 * With `onceSince`, staff with a week recorded since then are passed over. Two passes at the same
 * moment do not see each other's weeks: the job lock keeps them apart.
 */
export function tickEveryActiveStaff(
  client,
  staffKind,
  at = new Date(),
  { onceSince = null } = {},
) {
  const active =
    staffKind === 'rider'
      ? Prisma.sql`"retired" = false AND ("userId" IS NOT NULL OR "hiredAt" IS NOT NULL)`
      : Prisma.sql`"retired" = false`;
  const table = Prisma.raw(`"${careerTickTables[staffKind]}"`);
  const condition = onceSince
    ? Prisma.sql`${active} AND NOT EXISTS (
        SELECT 1 FROM "staff_career_ticks" AS tick
        WHERE tick."staffKind" = ${staffKind} AND tick."staffId" = ${table}."id"
          AND tick."tickedAt" >= ${utcInstant(onceSince)})`
    : active;
  return tickStaff(client, staffKind, condition, at);
}
