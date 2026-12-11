-- readersRemovedIn: 933d9f131
--
-- Owner ruling 2026-12-03 #3 (Equoria-2yb2b.3, phase 2 = Equoria-f96c0): staff are fixed NPCs
-- that earn no XP, and a hired rider's week or trainer's session costs the price of its star
-- level (backend/constants/staffLevels.mjs staffLevelFee), never a stored rate. Four columns
-- are therefore retired and dropped here:
--
--   riders.weeklyRate     (INTEGER NOT NULL DEFAULT 200)
--   riders.experience     (INTEGER NOT NULL DEFAULT 0)
--   trainers.sessionRate  (INTEGER NOT NULL DEFAULT 150)
--   trainers.experience   (INTEGER NOT NULL DEFAULT 0)
--
-- Deploy order (docs/migration-deploy-checklist.md, two deploys): deploy 1 (Equoria-onszr,
-- 933d9f131) took the four fields out of the Rider and Trainer Prisma models, so the server
-- names none of them in any SELECT, RETURNING, UPDATE or INSERT column list, and it is on
-- master and live. This migration is deploy 2 and ships alone.
--
-- Nothing else references these columns: no index, no CHECK constraint (each has only its own
-- NOT NULL), no view and no foreign key. The 20261028180000_staff_level_is_stars migration that
-- once wrote the stored rates from "starLevel" has already run. The groom table keeps its own
-- "experience" and "sessionRate"; they are separate columns and are not touched.
--
-- The tables hold no history that depends on the dropped values: the amounts paid to riders
-- ("rider_salary_payments"."amount") and the fees in the ledger are stored on their own rows,
-- and cached marketplace offers (staff_marketplace_state.offers, JSON) are not columns.

ALTER TABLE "riders" DROP COLUMN "weeklyRate",
DROP COLUMN "experience";

ALTER TABLE "trainers" DROP COLUMN "sessionRate",
DROP COLUMN "experience";
