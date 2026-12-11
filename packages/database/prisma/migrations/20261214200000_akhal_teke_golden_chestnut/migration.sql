-- Equoria-e1x06: correct the Akhal-Teke's chestnut shades per the breed color audit. Data only; no schema change.
--
-- The association's coat guide notes that chestnuts in the breed often lean golden, but the
-- Chestnut shade table never rolled Golden Chestnut. The table now carries four keys
-- (light 0.24, golden 0.20, medium 0.32, dark 0.24); the other keys and every other locus are
-- untouched. The change is scoped to this breed's row and to this one key, so running it again
-- changes nothing. No horses row is touched; stored horses keep the shade they were born with.
-- The seed file is backend/data/breeds/Akhal-Teke.txt.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{shadeBias,Chestnut}',
  '{"light":0.24,"golden":0.2,"medium":0.32,"dark":0.24}'::jsonb,
  true
)
WHERE "name" = 'Akhal-Teke'
  AND "breedGeneticProfile" -> 'shadeBias' IS NOT NULL;

COMMIT;
