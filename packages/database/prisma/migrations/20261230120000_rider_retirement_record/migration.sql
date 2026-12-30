-- Equoria-75ypl.1 (Q-DESK-1275 A, Q-DESK-1276 A): when a rider retired and whom it worked for,
-- and the table of riders chosen for the rider Hall of Fame, one row for each Eastern month.
--
-- Additive: one new table, two nullable columns, no backfill. Nothing recorded either fact
-- before, so riders already retired keep NULL. The server still running during the deploy
-- names neither the columns nor the table.
--
-- "User" is locked before "riders", the order the game takes a player and then a rider, so a
-- hire in flight cannot deadlock with this.

BEGIN;

CREATE TABLE "rider_hall_of_fame" (
    "id" SERIAL NOT NULL,
    "monthKey" TEXT NOT NULL,
    "riderId" INTEGER,
    "firstName" TEXT,
    "lastName" TEXT,
    "totalWins" INTEGER,
    "totalCompetitions" INTEGER,
    "keepsakeUserId" TEXT,
    "keepsakeGrantedAt" TIMESTAMP(3),
    "chosenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rider_hall_of_fame_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rider_hall_of_fame_monthKey_key" ON "rider_hall_of_fame"("monthKey");

CREATE UNIQUE INDEX "rider_hall_of_fame_riderId_key" ON "rider_hall_of_fame"("riderId");

ALTER TABLE "rider_hall_of_fame" ADD CONSTRAINT "rider_hall_of_fame_keepsakeUserId_fkey" FOREIGN KEY ("keepsakeUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "rider_hall_of_fame" ADD CONSTRAINT "rider_hall_of_fame_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "riders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "riders" ADD COLUMN "retiredAt" TIMESTAMP(3),
ADD COLUMN "retiredFromUserId" TEXT;

COMMIT;
