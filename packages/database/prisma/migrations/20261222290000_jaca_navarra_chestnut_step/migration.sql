-- Equoria-8nfmy: Jaca Navarra E_Extension, one 5-point step in the direction the typed registered sample shows.
-- Evidence: Rendo, Iriondo, Manzano and Estonba 2009, BMC Research Notes 2:255, Table 1: 56 typed registered purebred Jaca Navarra,
-- E/E 20, E/e 34, E/ea 2, e/e 0 (carriers 64 percent, visible chestnut 0 of 56). Q-DESK-682 B: never to a quoted number.
-- Visible Chestnut (e/e) falls 0.10 -> 0.05; the hidden carriers (E/e, look like E/E) rise 0.42 -> 0.47; E/E stays 0.48.
-- alleleWeights.E_Extension only: no allowed pair, marking, modifier, shade, rating or temperament moves. Name-scoped and rerunnable.
-- No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.05,"E/e":0.47,"E/E":0.48}}'::jsonb
)
WHERE "name" = 'Jaca Navarra'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
