-- Equoria-nixgi (Q-DESK-682 B). Correct the Noma horse founder Grey, Extension and Agouti weights so that no family
-- moves more than 5 points from the pre-kea7f mix (Bay family 55.2 -> 50.4, Grey 8 -> 10.5, Chestnut 18.4 -> 20.6).
-- It replaces the first redo (20261217340000), which moved Bay by 10 points. Data only and idempotent: it sets
-- absolute weights, so it is safe from either earlier setting. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    -- Optional keys: a missing one would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"G_Gray": ["g/g", "G/g", "G/G"]}'::jsonb
  ),
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "E_Extension": {"e/e": 0.23, "E/e": 0.42, "E/E": 0.35},
    "A_Agouti": {"a/a": 0.268, "A/a": 0.354, "A/A": 0.185, "A/At": 0.093, "At/At": 0.012, "At/a": 0.088},
    "G_Gray": {"g/g": 0.895, "G/g": 0.095, "G/G": 0.01}
  }'::jsonb
)
WHERE "name" = 'Noma horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
