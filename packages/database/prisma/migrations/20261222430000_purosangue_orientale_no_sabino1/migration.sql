-- Equoria-y1fgr (Q-DESK-760): Purosangue Orientale drops Sabino1. No typed Sabino1 result or count exists for the breed, and the
-- Arabian 0/186 result does not transfer, so a colour with no pure-breed evidence comes out (the Maremmano precedent).
-- SB1_Sabino1 founder weights n/n 0.97, SB1/n 0.03 -> n/n 1, and SB1/n leaves the allowed pairs so breeding cannot produce it.
-- Only the SB1_Sabino1 keys of allowedAlleles and alleleWeights change. Data only, name-scoped and idempotent (absolute values).
-- No horses row is touched, so existing horses keep their genomes, SB1/n carriers included.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    ("breedGeneticProfile" -> 'allowedAlleles') || '{"SB1_Sabino1":["n/n"]}'::jsonb
  ),
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"SB1_Sabino1":{"n/n":1}}'::jsonb
)
WHERE "name" = 'Purosangue Orientale'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
