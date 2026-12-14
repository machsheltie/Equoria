-- Equoria-63q08. Clydesdale: the unsupported 45% Sabino 1 carriers are removed, and W20 (a documented
-- Clydesdale white-marking input) starts at the rare default per Q-DESK-752 (1 in 100 founders).
-- Existing horses keep their coats; only the breed row changes. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Weights are optional. A missing key would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"SB1_Sabino1": {"n/n": 1.0}, "W_DominantWhite": {"w/w": 0.99, "W20/w": 0.01, "W20/W20": 0}}'::jsonb
  ),
  '{allowedAlleles}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"SB1_Sabino1": ["n/n"], "W_DominantWhite": ["w/w", "W20/w", "W20/W20"]}'::jsonb
)
WHERE "name" = 'Clydesdale'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
