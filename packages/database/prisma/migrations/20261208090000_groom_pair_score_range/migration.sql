-- Equoria-zchsq: the groom pair's familiarity (groom_horse_synergies."synergyScore")
-- is a 0..100 scale, like the rider and trainer familiarity rows, whose score
-- CHECKs came with Equoria-40uae (20261207180000_horse_staff_familiarity). The
-- groom pair predates the scale, so a stored score may sit outside it.
--
-- Data change first: cap any stored score above 100 at 100 and any below 0 at 0
-- (the service already reads a score above 100 as 100), then add the bound.

UPDATE "groom_horse_synergies" SET "synergyScore" = 100 WHERE "synergyScore" > 100;
UPDATE "groom_horse_synergies" SET "synergyScore" = 0 WHERE "synergyScore" < 0;

ALTER TABLE "groom_horse_synergies"
  ADD CONSTRAINT "groom_horse_synergies_synergyScore_range" CHECK ("synergyScore" BETWEEN 0 AND 100);
