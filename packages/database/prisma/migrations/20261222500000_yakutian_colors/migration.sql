-- Equoria-3h6v5 (Q-DESK-682 B). Yakutian horse founders: Grey takes one 5-point step up (g/g 0.72 -> 0.67,
-- G/g 0.28 -> 0.33) and rabicano takes one 5-point step down (0.08 -> 0.03). Nothing else moves. Data only and idempotent:
-- it sets absolute values, name-scoped, so it is safe to run again. No horses row is touched, so existing horses keep their genes.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional keys: a missing one would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{"G_Gray": {"g/g": 0.67, "G/g": 0.33}}'::jsonb
  ),
  '{booleanModifiersPrevalence}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
    THEN "breedGeneticProfile" -> 'booleanModifiersPrevalence'
    ELSE '{}'::jsonb
  END || '{"rabicano": 0.03}'::jsonb
)
WHERE "name" = 'Yakutian horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
