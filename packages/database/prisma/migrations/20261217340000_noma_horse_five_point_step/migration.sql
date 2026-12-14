-- Equoria-nixgi (Q-DESK-682 B). Move the Noma horse founder Grey, Extension and Agouti weights one 5-point step per
-- family in the direction of the published genotype counts, replacing the Equoria-kea7f weights that were set to the
-- quoted counts. Existing horses keep their coats.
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
    "E_Extension": {"e/e": 0.27, "E/e": 0.42, "E/E": 0.31},
    "A_Agouti": {"a/a": 0.29, "A/a": 0.34, "A/A": 0.18, "A/At": 0.09, "At/At": 0.012, "At/a": 0.088},
    "G_Gray": {"g/g": 0.87, "G/g": 0.12, "G/G": 0.01}
  }'::jsonb
)
WHERE "name" = 'Noma horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
