-- Owner ruling q399 (2026-11-20, Stacey), following q394: W20/W20 horses live,
-- so no breed forbids them. Data only; no schema change.
--
-- Removes "W20/W20" from "breedGeneticProfile".disallowedCombinations.W_DominantWhite
-- for the five breeds that listed it. Their other entries stay: W4/W4, W10/W10
-- and W22/W22. The same lists are in backend/data/breeds/*.txt.
-- Existing horses are not touched: nothing about a living horse changes.
--
-- Idempotent: a breed whose list no longer holds "W20/W20" is left alone, as is
-- a row without an object profile or an array list.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{disallowedCombinations,W_DominantWhite}',
  ("breedGeneticProfile" #> '{disallowedCombinations,W_DominantWhite}') - 'W20/W20'
)
WHERE "name" IN (
    'American Indian Horse',
    'American Paint Horse',
    'American Quarter Horse',
    'American Saddlebred',
    'American Warmblood'
  )
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" #> '{disallowedCombinations,W_DominantWhite}') = 'array'
  AND ("breedGeneticProfile" #> '{disallowedCombinations,W_DominantWhite}') ? 'W20/W20';

COMMIT;
