/**
 * Which unpaid grooms and riders a time-back met without moving their mark (Equoria-ywieu.6).
 * timeBackRules.mjs moves the marks; unpaidStaffState.mjs reads both back to name the day to pay.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';

/** The unpaid mark of a groom or rider, and the record that a time-back left one alone. */
export const unpaidMarkField = 'feeUnpaidSince';
export const unpaidMarkStoodField = 'unpaidMarkStood';

/**
 * Record the unpaid grooms or riders whose mark this time-back left alone, of those an earlier one
 * had moved: the page named their day from there, and this one moves that day on. A record only, like
 * the `givenBack` career weeks: the mark stays, so undo has nothing to put back. Call it after the
 * mark's own rule. It locks nothing: a let go or a hire that commits meanwhile counts as before or
 * after it.
 *
 * @param {Object} tx - the apply transaction
 * @param {number} timeBackId
 * @param {{table: 'grooms'|'riders'}} rule - the mark's rule
 */
export function recordMarksThatStoodTx(tx, timeBackId, { table }) {
  return tx.$executeRaw`
    INSERT INTO "time_back_changes" ("timeBackId", "tableName", "rowId", "field", "oldValue", "newValue")
    SELECT ${timeBackId}, ${table}, t."id"::text, ${unpaidMarkStoodField}, NULL, 'true'::jsonb
    FROM ${Prisma.raw(`"${table}"`)} t
    WHERE t."feeUnpaidSince" IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM "time_back_changes" c
        WHERE c."tableName" = ${table} AND c."field" = ${unpaidMarkField} AND c."rowId" = t."id"::text
      )
      AND NOT EXISTS (
        SELECT 1 FROM "time_back_changes" c
        WHERE c."tableName" = ${table} AND c."field" = ${unpaidMarkField} AND c."rowId" = t."id"::text
          AND c."timeBackId" = ${timeBackId}
      )`;
}
