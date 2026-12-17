-- Equoria-rcosd (Q-DESK-682 B, Q-DESK-783 A). Lower the Yonaguni horse's Chestnut and its face and leg white one small step each
-- per Dot's color audit. The JEAA registration table describes Bay, Dark Bay, Chestnut and Black with no head or leg white, and the
-- conservation association describes mainly Bay shades. Chestnut (e/e) falls 0.60 -> 0.55 (5 points), given to the carriers E/e
-- 0.32 -> 0.37; E/E stays 0.08. Agouti and every shade table stay, so Bay and Black rise in proportion. Face: star 0.22 -> 0.20,
-- strip 0.12 -> 0.10 and snip 0.07 -> 0.06 go to none 0.55 -> 0.60 (blaze 0.04 stays). Legs: one move only, the per-leg chance
-- 0.20 -> 0.15; the leg type mix stays. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats and markings.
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
      "E_Extension": {"e/e": 0.55, "E/e": 0.37, "E/E": 0.08}
    }'::jsonb
  ),
  '{markingBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.04, "snip": 0.06},
    "legsGeneralProbability": 0.15
  }'::jsonb
)
WHERE "name" = 'Yonaguni horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
