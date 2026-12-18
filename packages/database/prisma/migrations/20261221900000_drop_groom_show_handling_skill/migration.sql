-- readersRemovedIn: 70c3d1b2745a481a5230753ea447e8e1233288ab
-- Equoria-car5d.8, deploy 2 of the Groom.showHandlingSkill retirement (owner ruling 2026-12-04, Q-G6-FINAL).
-- Conformation Show Handling now comes from the live GroomGrowthProfile and is snapshotted into
-- ShowEntry.groomSnapshot; nothing reads or writes this column any more.
ALTER TABLE "grooms" DROP COLUMN IF EXISTS "showHandlingSkill";
