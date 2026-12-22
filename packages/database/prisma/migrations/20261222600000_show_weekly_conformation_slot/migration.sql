-- Equoria-f9wan (owner rulings Q-DESK-879, Q-DESK-976: the game opens two Conformation Shows
-- a week): which of the week's two shows a row is, e.g. '2026-12-21/1' for the first show of
-- the week that began Monday December 21, 2026 (Eastern). NULL for every other show. Staff may
-- rename a show; this value never changes, and its unique index lets each show open only once.
--
-- Additive: one nullable column and its index. The server still running during the deploy
-- ignores it; a show it opens in those seconds keeps NULL until the weekly job's next run
-- fills it (weeklyConformationShowService.mjs).

ALTER TABLE "shows" ADD COLUMN "weeklyConformationSlot" TEXT;

-- Backfill the weekly shows already opened. A row qualifies only when the game holds it (no
-- host, no creator, no club), it is a Conformation Show, its name is exactly the one the job
-- gives the week it opened in (or that name with the job's " (2)", " (3)" ending), and it
-- takes entries for at least seven days (staff time-back may have moved the close later).
-- Status is not read: a cancelled show still counts as opened. If two rows claim one place,
-- the older keeps it, so the index below cannot fail. No name is ever parsed, only compared.
WITH "opened" AS (
  SELECT
    "id",
    regexp_replace("name", ' \(([2-9]|[1-9][0-9]+)\)$', '') AS "baseName",
    date_trunc('week', "openDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York') AS "monday"
  FROM "shows"
  WHERE "showType" = 'conformation'
    AND "discipline" = 'Conformation'
    AND "hostUserId" IS NULL
    AND "createdByUserId" IS NULL
    AND "createdByClubId" IS NULL
    AND ("closeDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York')::date
      >= ("openDate" AT TIME ZONE 'UTC' AT TIME ZONE 'America/New_York')::date + 7
), "weekly" AS (
  SELECT DISTINCT ON ("opened"."monday", "place"."number")
    "opened"."id",
    to_char("opened"."monday", 'YYYY-MM-DD') || '/' || "place"."number" AS "slot"
  FROM "opened"
  JOIN (VALUES (1, 'One'), (2, 'Two')) AS "place" ("number", "word")
    ON "opened"."baseName" = 'Conformation Show ' || "place"."word" || ', week of '
      || to_char("opened"."monday", 'FMMonth FMDD, YYYY')
  ORDER BY "opened"."monday", "place"."number", "opened"."id"
)
UPDATE "shows" SET "weeklyConformationSlot" = "weekly"."slot"
FROM "weekly"
WHERE "shows"."id" = "weekly"."id";

CREATE UNIQUE INDEX "shows_weeklyConformationSlot_key" ON "shows"("weeklyConformationSlot");
