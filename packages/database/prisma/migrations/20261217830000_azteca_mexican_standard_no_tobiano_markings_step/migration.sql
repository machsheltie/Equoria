-- Equoria-bjpoc (Q-DESK-680 A, Q-DESK-783 A). The Azteca stands for the Mexican AMCCRA main studbook, which excludes
-- Pinto and prefers minimal white. Remove Tobiano (allowed to/to only, weight 1) and cut the white face and leg
-- markings one small step: strip 0.16 -> 0.14, blaze 0.18 -> 0.16, snip 0.14 -> 0.13 (5 points together) given to
-- none 0.28 -> 0.33; star stays 0.24; legs 0.50 -> 0.45; the type mix and cap stay. Every other key is left as it is.
-- Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats
-- and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{allowedAlleles,TO_Tobiano}',
      '["to/to"]'::jsonb
    ),
    '{alleleWeights,TO_Tobiano}',
    '{"to/to": 1}'::jsonb
  ),
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.33, "star": 0.24, "strip": 0.14, "blaze": 0.16, "snip": 0.13},
    "legsGeneralProbability": 0.45
  }'::jsonb
)
WHERE "name" = 'Azteca'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
