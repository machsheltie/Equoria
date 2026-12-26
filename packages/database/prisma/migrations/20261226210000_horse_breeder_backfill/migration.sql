-- Equoria-xx1rz: who bred each horse born before the game stored it at the birth. Data only.
--
-- A horse with both parents and no breeder yet is filled only when the records prove who bred it:
--   its birth notice still exists: the player who got it (an account keeps its newest 100 notices);
--   or all of these agree:
--     a breeding record names it as its foal. Only a birth writes that, and only since 2026-10-28;
--     each of its sales has its two coin ledger lines, and each line its sale;
--     its sales run unbroken to the player who owns it now, or it has none;
--     the player it starts from is the mare's owner on the breeding record.
-- Every other horse stays empty.
--
-- Its sales alone prove nothing. Until 2026-09-25 a player could delete their account, and that
-- removed every sale they were part of; the other player's ledger line is what still shows it.
-- Older horses can have changes that left no trace, so without a notice they stay empty: a sale
-- before the ledger (2026-04-15) by a since deleted account, and parents given to a horse that was
-- never born in the game (possible until 2026-09-30).
--
-- "horses" is locked first, so everyone already holding a horse finishes before this file holds
-- anything. The update is a statement of its own, so it sees every sale that finished by then; a
-- sale that has not reached its horse yet waits, and its horse is still the seller's.
--
-- The build card asked for "User" IN SHARE ROW EXCLUSIVE MODE. Measured with two connections
-- (horseBreederBackfillMigration.integration.test.mjs), that deadlocks (40P01) with a player who
-- holds a horse and then writes "User", as training and grooming do; so does "User" IN EXCLUSIVE
-- MODE. With no lock at all it deadlocks with a player who takes two horses. This lock passed all.
--
-- One clash is left: a transaction that holds a breeder's "User" row FOR UPDATE and then takes a
-- horse (a staff horse rename, a Time Back). Postgres then stops one side whole. If that is this
-- file, nothing of it stays, but Prisma refuses every later deploy until someone runs, in
-- packages/database against that database:
--   npx prisma migrate resolve --rolled-back 20261226210000_horse_breeder_backfill
-- and then deploys again.
--
-- It is safe to run again: it never touches a horse that has a breeder. Run it once more after the
-- deploy for a foal the old server bore while the new one started (its notice proves it):
--   npx prisma db execute --schema prisma --file \
--     prisma/migrations/20261226210000_horse_breeder_backfill/migration.sql

BEGIN;

LOCK TABLE "horses" IN EXCLUSIVE MODE;

WITH "notices" AS (
  SELECT "payload" ->> 'foalId' AS "horseId", MIN("userId") AS "playerId"
  FROM "Notification"
  WHERE "type" = 'foalBorn'
  GROUP BY 1
  HAVING COUNT(DISTINCT "userId") = 1
), "sales" AS (
  SELECT "horseId", "sellerId", "buyerId", "soldAt", "id",
    LAG("buyerId") OVER (PARTITION BY "horseId" ORDER BY "soldAt", "id") AS "buyerBefore"
  FROM "horse_sales"
), "histories" AS (
  SELECT "horseId",
    (ARRAY_AGG("sellerId" ORDER BY "soldAt", "id"))[1] AS "firstSeller",
    (ARRAY_AGG("buyerId" ORDER BY "soldAt" DESC, "id" DESC))[1] AS "lastBuyer",
    BOOL_AND("buyerBefore" IS NULL OR "buyerBefore" = "sellerId") AS "unbroken"
  FROM "sales"
  GROUP BY "horseId"
), "saleSides" AS (
  SELECT "horseId"::text AS "horseId", "sellerId" AS "playerId", 'marketplaceSale' AS "side", 1 AS "count"
  FROM "horse_sales"
  UNION ALL
  SELECT "horseId"::text, "buyerId", 'marketplacePurchase', 1 FROM "horse_sales"
  UNION ALL
  SELECT "metadata" ->> 'horseId', "userId", "category", -1 FROM "user_transactions"
  WHERE "category" IN ('marketplaceSale', 'marketplacePurchase')
), "mismatches" AS (
  SELECT "horseId" FROM "saleSides" GROUP BY "horseId", "playerId", "side" HAVING SUM("count") <> 0
), "breeders" AS (
  SELECT h."id",
    CASE
      WHEN n."playerId" IS NOT NULL THEN n."playerId"
      WHEN EXISTS (SELECT 1 FROM "mismatches" AS m WHERE m."horseId" = h."id"::text) THEN NULL
      WHEN s."horseId" IS NULL AND r."mareOwnerId" = h."userId" THEN h."userId"
      WHEN s."unbroken" AND s."lastBuyer" = h."userId" AND r."mareOwnerId" = s."firstSeller"
        THEN s."firstSeller"
    END AS "breederId"
  FROM "horses" AS h
  LEFT JOIN "notices" AS n ON n."horseId" = h."id"::text
  LEFT JOIN "breeding_records" AS r ON r."foalId" = h."id"
  LEFT JOIN "histories" AS s ON s."horseId" = h."id"
  WHERE h."breederId" IS NULL AND h."sireId" IS NOT NULL AND h."damId" IS NOT NULL
)
UPDATE "horses" AS h
SET "breederId" = b."breederId"
FROM "breeders" AS b
WHERE b."id" = h."id" AND b."breederId" IS NOT NULL;

COMMIT;
