-- Equoria-v23qv (Codex round r62): the Nivernais bay/black tendency mean follows the stepped Agouti weights.
-- The weights of 20261222420000_nivernais_black_step (a/a 0.99, A/a 0.006, A/A 0.0016, A/At 0.0008, At/At 0.0001, At/a 0.0015) give
-- a derived bayBlackDistribution of 559.85, which rounds to 560; the stored mean was still the old 559. Sooty, pangare and flaxen follow
-- booleanModifiersPrevalence, which did not move. Only appearanceTendencyMeans.bayBlackDistribution is written; absolute value,
-- name-scoped and rerunnable. No horses row is touched, so existing horses keep their stored tendencies.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{appearanceTendencyMeans,bayBlackDistribution}',
  '{"value":560,"status":"derived"}'::jsonb
)
WHERE "name" = 'Nivernais'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans' -> 'bayBlackDistribution') = 'object';

COMMIT;
