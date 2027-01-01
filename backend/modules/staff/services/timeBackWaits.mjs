/**
 * Outage time-back: when a wait began, as SQL over the row's alias t (Equoria-p6lzp,
 * docs/features/admin-time-back.md "Rule 2"). Owner ruling Q-DESK-1198: only the days they were
 * here, so a wait begun during the outage gets the time from its start to the outage's end, and
 * one begun after it none. The rulebook (timeBackRules.mjs) names one of these as a rule's
 * `began`; a start it cannot tell (NULL) gives the whole pause.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { msPerWeek } from '../../../constants/time.mjs';
import { gameTimeZone } from '../../../utils/gameTime.mjs';

/** The time (SQL interval) a wait lost to the outage: from its start, or the outage's, to the end. */
export function waitLost(w, began) {
  return Prisma.sql`GREATEST(${w.e} - GREATEST(${began}, ${w.s}), interval '0')`;
}

/**
 * When the horse trained: exactly a week before its wait first ended (trainingController.mjs is
 * the column's only writer). Time-backs may have moved that end since, the newer of two outages
 * first, so this walks its recorded changes back from the value it has now, newest to oldest, each
 * one's old value being the new value of the one before. A horse trained since matches none.
 * An undone time-back counts while its change is still in the value: undo skips a value that a
 * later time-back moved on. One it restored never counts, though a later wait may end at the same
 * millisecond: the undo recorded how many horses it skipped, and which. That list stops at 50, so
 * it tells a restored horse only when it names as many as were skipped.
 * Only a time-back given before waits begun after an outage were left alone can match that way.
 */
export function trainingBegan() {
  const skippedRows = Prisma.sql`
    COALESCE(b."reverseSummary" #> '{skippedRows,Horse.trainingCooldown}', '[]'::jsonb)`;
  const restored = Prisma.sql`EXISTS (
    SELECT 1 FROM "time_backs" b WHERE b."id" = c."timeBackId" AND b."reversedAt" IS NOT NULL
      AND (b."reverseSummary" #>> '{skipped,Horse.trainingCooldown}')::int
        = jsonb_array_length(${skippedRows})
      AND NOT ${skippedRows} @> to_jsonb(c."rowId"))`;
  const change = (value, earlier) => Prisma.sql`
    SELECT c."id", (c."oldValue" #>> '{}')::timestamp(3) AS "was" FROM "time_back_changes" c
    WHERE c."tableName" = 'horses' AND c."field" = 'trainingCooldown' AND c."rowId" = t."id"::text
      AND (c."newValue" #>> '{}')::timestamp(3) = ${value} ${earlier}
      AND NOT ${restored}
    ORDER BY c."id" DESC LIMIT 1`;
  return Prisma.sql`(COALESCE((
    WITH RECURSIVE moved AS (
      (${change(Prisma.sql`t."trainingCooldown"`, Prisma.empty)})
      UNION ALL
      SELECT b."id", b."was" FROM moved
      CROSS JOIN LATERAL (${change(Prisma.sql`moved."was"`, Prisma.sql`AND c."id" < moved."id"`)}) b
    )
    SELECT moved."was" FROM moved ORDER BY moved."id" LIMIT 1
  ), t."trainingCooldown") - make_interval(secs => ${msPerWeek / 1000}::double precision))`;
}

/** When a show opened. Never moved; a show with none on record gets the whole pause. */
export const showBegan = () => Prisma.sql`t."openDate"`;

/** When a vote or voting round opened. One still to open moves whole, so its length stays. */
const voteBegan = w =>
  Prisma.sql`(CASE WHEN t."startsAt" > ${w.now} THEN ${w.s} ELSE t."startsAt" END)`;

/** Both times of a vote. The end moves first: after the start, it would read the start moved. */
const voteRules = (model, undecided) =>
  Object.freeze(
    ['endsAt', 'startsAt'].map(column => ({
      key: `${model}.${column}`,
      table: model,
      column,
      began: voteBegan,
      extra: () => undecided,
    })),
  );

export const clubVoteRules = voteRules('ClubElection', Prisma.sql`t."status" <> 'closed'`);
export const hallOfFameVoteRules = voteRules('HallOfFameRound', Prisma.sql`t."closedAt" IS NULL`);

/** When a quarter's pennants could first be made: 00:00 Eastern on the day after the quarter. */
export const pennantsBegan = () => Prisma.sql`((
    make_date(left(t."quarter", 4)::int, 1, 1)
      + make_interval(months => 3 * right(t."quarter", 1)::int)
  ) AT TIME ZONE ${gameTimeZone}::text AT TIME ZONE 'UTC')`;
