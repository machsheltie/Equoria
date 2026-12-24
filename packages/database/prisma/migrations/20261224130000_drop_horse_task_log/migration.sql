-- readersRemovedIn: c77201447facf2c9858c8cc246b28c117cc689f3
-- Equoria-6iqw, landing 2 (owner ruling 2026-12-04, BF-07-FINAL): FoalActivity and GroomInteraction are
-- the only records of groom care. Landing 1 removed every reader and writer of this duplicate count map.
-- No row in foal_activities or groom_interactions is changed, and none is invented.
ALTER TABLE "horses" DROP COLUMN IF EXISTS "taskLog";
