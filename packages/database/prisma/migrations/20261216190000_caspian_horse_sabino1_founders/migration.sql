-- Equoria-5i1ok. Admit Sabino 1 (SB1/n) to the Caspian horse founders at the rare default of 1 in 100
-- (Q-DESK-752). Existing horses keep their coats; rerunnable; touches only the Caspian horse row.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,SB1_Sabino1}',
    '["n/n", "SB1/n"]'::jsonb
  ),
  '{alleleWeights,SB1_Sabino1}',
  '{"n/n": 0.99, "SB1/n": 0.01}'::jsonb
)
WHERE "name" = 'Caspian horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
