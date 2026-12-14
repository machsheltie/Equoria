-- Equoria-kea7f. Correct the Noma horse founder Grey, Extension and Agouti weights only. Existing horses keep their coats.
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
    "E_Extension": {"e/e": 0.42, "E/e": 0.45, "E/E": 0.13},
    "A_Agouti": {"a/a": 0.5, "A/a": 0.37, "A/A": 0.026, "A/At": 0.012, "At/At": 0.002, "At/a": 0.09},
    "G_Gray": {"g/g": 0.63, "G/g": 0.32, "G/G": 0.05}
  }'::jsonb
)
WHERE "name" = 'Noma horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
