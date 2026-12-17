-- Equoria-z7dz1 (Q-DESK-682 B, Q-DESK-783 A). Move the Uzunyayla's coat mix and white one small step each per Dot's color audit.
-- The Yilmaz breed paper reports Bay as the usual color, then Black and Grey, with Chestnut rare, and face and leg white
-- disfavored. Colors: Black falls one 5-point step before Grey (47.5 -> 42.5 of the starting horses) and Bay with Seal Brown
-- rises the same 5 points (47.5 -> 52.5): a/a 0.5 -> 0.4474 and the other Agouti weights scale up together (A/a 0.3714, A/A
-- 0.0566, A/At 0.0283, At/At 0.0035, At/a 0.0928, sum 1). Chestnut (E_Extension) and Grey are unchanged. Face: 5 points move to
-- none (0.55 -> 0.60) from star 0.22 -> 0.20, strip 0.12 -> 0.10, blaze 0.04 -> 0.03. Legs: the per-leg chance falls one 5-point
-- step, 0.20 -> 0.15; the leg type mix stays. Every shade table and every other key are left as they are. Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{
      "A_Agouti": {"a/a": 0.4474, "A/a": 0.3714, "A/A": 0.0566, "A/At": 0.0283, "At/At": 0.0035, "At/a": 0.0928}
    }'::jsonb
  ),
  '{markingBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.03, "snip": 0.07},
    "legsGeneralProbability": 0.15
  }'::jsonb
)
WHERE "name" = 'Uzunyayla'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
