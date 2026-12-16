-- Equoria-4vnp4 (Q-DESK-682 B, Q-DESK-783 A). Lower the Sanfratellano's visible Chestnut and its face and leg white one small
-- step each per Dot's color audit. The MASAF/ANAREAI 2026 standard accepts only Bay and Black coats and no fixed white except a
-- few forehead hairs. Visible Chestnut (e/e) falls 0.03 -> 0 (3 points, within the 5-point cap), given to E/E 0.72 -> 0.75; the
-- hidden carriers E/e stay 0.25 and e/e stays an allowed genotype, so carrier pairings can still produce it. Face: strip 0.02 ->
-- 0.01 and snip 0.02 -> 0.01 go to none 0.90 -> 0.92 (star 0.06 stays). Legs: the per-leg chance (0.04) stays; 5 points move
-- within the leg type mix from the tall marks to the small one: sock 0.10 -> 0.08, stocking 0.05 -> 0.02, coronet 0.55 -> 0.60.
-- Agouti, every shade table and every other key are left as they are. Data only and idempotent: it sets absolute values, so it
-- is safe to run again. Existing horses keep their coats and markings.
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
      "E_Extension": {"e/e": 0, "E/e": 0.25, "E/E": 0.75}
    }'::jsonb
  ),
  '{markingBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.92, "star": 0.06, "strip": 0.01, "blaze": 0, "snip": 0.01},
    "legSpecificProbabilities": {"coronet": 0.6, "pastern": 0.3, "sock": 0.08, "stocking": 0.02}
  }'::jsonb
)
WHERE "name" = 'Sanfratellano'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
