-- Equoria-o2tnd (Q-DESK-967 A). Freiberger leg white takes one small step up: the per-leg chance of any marking rises
-- 0.40 -> 0.45. Federici et al. 2015 (Schweizer Archiv fuer Tierheilkunde 157(7):391-398) recorded white on 63.8% of
-- 3,896 legs of 974 horses in 2009; the move is one step, never to the quoted number. Face, leg type mix, the cap of four
-- marked legs, colors and every other key stay. Data only and idempotent: it sets an absolute value, so it is safe to run
-- again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{"legsGeneralProbability": 0.45}'::jsonb
)
WHERE "name" = 'Freiberger'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
