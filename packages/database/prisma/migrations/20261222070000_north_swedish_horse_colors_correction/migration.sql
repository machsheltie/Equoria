-- Equoria-eku31 (Q-DESK-681 A). Add rare progressive Grey to the North Swedish Horse per Dot's color audit. The breed's own approved
-- breeding programme (3.30) allows grey traceable to the Norwegian blue-colour line and NordGen lists grey; no rate is published, so Grey is about 1 founder in 200:
-- G/g 0.005, g/g 0.995 (game estimate, never shown to players). Every other key, weight, shade table and marking is left as it
-- is. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    -- Optional keys: a missing one would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END || '{"G_Gray": ["g/g", "G/g"]}'::jsonb
  ),
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"G_Gray": {"g/g": 0.995, "G/g": 0.005}}'::jsonb
)
WHERE "name" = 'North Swedish Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
