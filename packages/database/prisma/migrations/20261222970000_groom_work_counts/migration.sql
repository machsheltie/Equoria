-- Equoria-0p4lt, for Equoria-ywieu.1: how many days of each kind of work a groom has done and how
-- many horses they have shown, 0 for every groom. The last days are Eastern day numbers, null
-- until the first.

BEGIN;

-- AlterTable
ALTER TABLE "groom_growth_profiles"
  ADD COLUMN "careDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bondingDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "youngstockDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "horsesPresented" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastCareDay" INTEGER,
  ADD COLUMN "lastBondingDay" INTEGER,
  ADD COLUMN "lastYoungstockDay" INTEGER,
  ADD CONSTRAINT "groom_growth_profiles_careDays_check" CHECK ("careDays" >= 0),
  ADD CONSTRAINT "groom_growth_profiles_bondingDays_check" CHECK ("bondingDays" >= 0),
  ADD CONSTRAINT "groom_growth_profiles_youngstockDays_check" CHECK ("youngstockDays" >= 0),
  ADD CONSTRAINT "groom_growth_profiles_horsesPresented_check" CHECK ("horsesPresented" >= 0);

COMMIT;
