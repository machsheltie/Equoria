-- Equoria-xx1rz: who bred each horse born before the game stored it at the birth. Data only.
--
-- Only a horse with both parents and no breeder yet is filled:
--   never sold: the player who owns it now (none when nobody does);
--   sold, each seller being the buyer before and the last buyer owning it now: the first seller;
--   any other sold horse: left empty, because its sales do not prove who had it first.
-- A second run matches no row it filled.
--
-- "horses" is locked first, so everyone already holding a horse finishes before this file holds
-- anything. The update is a statement of its own, so it sees every sale that finished by then; a
-- sale that has not reached its horse yet waits, and its horse is still the seller's.
--
-- The build card asked for "User" IN SHARE ROW EXCLUSIVE MODE. Measured with two connections
-- (horseBreederBackfillMigration.integration.test.mjs), that deadlocks (40P01) with a player who
-- holds a horse and then writes "User", as training and grooming do; so does "User" IN EXCLUSIVE
-- MODE. This lock passed every case.
--
-- One clash is left: a transaction that holds a breeder's "User" row FOR UPDATE and then takes a
-- horse (a staff horse rename, a Time Back). Postgres then stops one side whole. If that is this
-- file, nothing of it stays, and it can be run again.

BEGIN;

LOCK TABLE "horses" IN EXCLUSIVE MODE;

WITH "sales" AS (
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
), "breeders" AS (
  SELECT h."id",
    CASE
      WHEN s."horseId" IS NULL THEN h."userId"
      WHEN s."unbroken" AND s."lastBuyer" = h."userId" THEN s."firstSeller"
    END AS "breederId"
  FROM "horses" AS h
  LEFT JOIN "histories" AS s ON s."horseId" = h."id"
  WHERE h."breederId" IS NULL AND h."sireId" IS NOT NULL AND h."damId" IS NOT NULL
)
UPDATE "horses" AS h
SET "breederId" = b."breederId"
FROM "breeders" AS b
WHERE b."id" = h."id" AND b."breederId" IS NOT NULL;

COMMIT;
