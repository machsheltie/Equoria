-- Equoria-7j4v4: correct the Arabo-Friesian's white markings per the owner-requested breed color audit.
-- Data only; no schema change.
--
-- Old: face none 70 / star 24 / strip 3 / snip 3; marked legs coronet 55 / pastern 30 / sock 10 /
-- stocking 5. New: face none 76 / star 24; marked legs coronet 65 / pastern 35. The studbook admits
-- head white only above the eye line and leg white no higher than 10 cm above the fetlock.
-- The colors (black, nonfading 77 / fading 23) are untouched.
--
-- Only the markingBias key of breeds."breedGeneticProfile" for Arabo-Friesian is replaced, to match
-- backend/data/breeds/Arabo-Friesian.txt; every other key is left as it is. Existing horses keep
-- their markings. A row that already holds the target is skipped, so running it again changes
-- nothing; a database with no Arabo-Friesian row is untouched.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = b."breedGeneticProfile" || jsonb_build_object(
  'markingBias', '{"face":{"none":0.76,"star":0.24,"strip":0,"blaze":0,"snip":0},"legsGeneralProbability":0.05,"legSpecificProbabilities":{"coronet":0.65,"pastern":0.35,"sock":0,"stocking":0},"maxLegsMarked":1}'::jsonb
)
WHERE b."name" = 'Arabo-Friesian'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND b."breedGeneticProfile" -> 'markingBias' IS DISTINCT FROM '{"face":{"none":0.76,"star":0.24,"strip":0,"blaze":0,"snip":0},"legsGeneralProbability":0.05,"legSpecificProbabilities":{"coronet":0.65,"pastern":0.35,"sock":0,"stocking":0},"maxLegsMarked":1}'::jsonb;

COMMIT;
