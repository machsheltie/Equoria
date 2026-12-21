-- Equoria-vy3w6 (Q-DESK-760, Q-DESK-682 B). Pentro horse founders use only colors in the pure breed.
-- Roan: the MASAF 2026 programme (p.16) and the agraria.org standard name no roan, so classic Roan is removed: only rn/rn is
-- allowed and weighted (rn/rn 0.97 -> 1.0, +3 points) and the Red Roan and Blue Roan shade sets go. Grey takes one 5-point step down:
-- G/g 0.07 -> 0.02 and g/g 0.93 -> 0.98 (+5 points), Grey stays allowed. Nothing else moves. Data only and idempotent: it sets
-- absolute values, name-scoped, so it is safe to run again. No horses row is touched, so existing horses keep their genes.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{allowedAlleles}',
      -- Optional keys: a missing one would pass SQL NULL to jsonb_set and erase the profile.
      CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
        THEN "breedGeneticProfile" -> 'allowedAlleles'
        ELSE '{}'::jsonb
      END || '{"Rn_Roan": ["rn/rn"]}'::jsonb
    ),
    '{alleleWeights}',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"G_Gray": {"g/g": 0.98, "G/g": 0.02}, "Rn_Roan": {"rn/rn": 1.0}}'::jsonb
  ),
  '{shadeBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN ("breedGeneticProfile" -> 'shadeBias') - 'Red Roan'::text - 'Blue Roan'::text
    ELSE '{}'::jsonb
  END
)
WHERE "name" = 'Pentro horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
