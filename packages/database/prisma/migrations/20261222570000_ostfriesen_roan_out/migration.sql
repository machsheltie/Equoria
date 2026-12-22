-- Equoria-br6eq (Q-DESK-965 A, Stacey 2026-12-21): no starter Ostfriesen is roan. Classic Roan Rn/rn 0.03 -> 0, rn/rn 0.97 -> 1.
-- The 2025 Ostfriesisches / Alt-Oldenburger breeding programme lists only Black, Bay, Chestnut and Grey, and no registered roan was found.
-- alleleWeights.Rn_Roan only. Rn/rn stays an allowed pair and the Roan shade sets stay: no horses row is touched, so existing roan horses
-- keep their coats, and a foal of an existing roan Ostfriesen can still be roan (inheritance reads the parents' genes; foaling only swaps
-- out pairs the breed does not allow). Data only, name-scoped and rerunnable.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"Rn_Roan":{"rn/rn":1,"Rn/rn":0}}'::jsonb
)
WHERE "name" = 'Ostfriesen'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
