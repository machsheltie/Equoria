-- Equoria-tknio (Q-DESK-683). American Miniature Horse white-marking gene carrier rates: W13 (Dominant White Sabino) carriers 1.25% added (1 of 80 in a random draw of banked DNA).
-- Existing horses keep their coats. Data-only, rerunnable, scoped to the breed name.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    -- A missing key would pass SQL NULL to jsonb_set and erase the profile, so fall back to an empty object.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"W_DominantWhite":["w/w","W13/w"]}'::jsonb
  ),
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"W_DominantWhite":{"w/w":0.9875,"W13/w":0.0125}}'::jsonb
)
WHERE "name" = 'American Miniature Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
