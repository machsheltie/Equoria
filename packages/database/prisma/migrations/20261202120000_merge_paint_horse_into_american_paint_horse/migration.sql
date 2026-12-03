-- Owner ruling q441 (2026-12-02): 'Paint Horse' duplicated 'American Paint Horse'.
-- Merge them: every horse on 'Paint Horse' moves to 'American Paint Horse'
-- (the breed the game keeps), then the 'Paint Horse' row is deleted. The seed
-- file and starter stats for 'Paint Horse' are removed in the same change.
-- horses."breedId" is the only column that references breeds.
-- Guarded: nothing happens unless both rows exist, and the row is deleted only
-- once no horse points at it. A second run changes nothing.

UPDATE "horses" AS h
   SET "breedId" = keep.id
  FROM "breeds" AS gone, "breeds" AS keep
 WHERE gone.name = 'Paint Horse'
   AND keep.name = 'American Paint Horse'
   AND h."breedId" = gone.id;

DELETE FROM "breeds" AS gone
 WHERE gone.name = 'Paint Horse'
   AND EXISTS (SELECT 1 FROM "breeds" AS keep WHERE keep.name = 'American Paint Horse')
   AND NOT EXISTS (SELECT 1 FROM "horses" AS h WHERE h."breedId" = gone.id);
