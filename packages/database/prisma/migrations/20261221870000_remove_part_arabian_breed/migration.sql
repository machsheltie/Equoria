-- Equoria-gf764 (owner ruling Q-DESK-943, 2026-12-18): the Part-Arabian is not a breed or an official cross,
-- so it leaves the game. Data only; no schema change.
-- horses."breedId" is the only column that references breeds (ON DELETE SET NULL). The row is deleted only
-- while no horse points at it, so a player horse can never lose its breed through this migration: if one
-- exists, the row stays and the owner decides what happens to that horse. Scoped by name; a second run, or
-- a database that never had the row, changes nothing. The seed file, the starter stats and the sample
-- breed list no longer name the breed, so nothing recreates the row.

DELETE FROM "breeds" AS gone
 WHERE gone."name" = 'Part-Arabian'
   AND NOT EXISTS (SELECT 1 FROM "horses" AS h WHERE h."breedId" = gone.id);
