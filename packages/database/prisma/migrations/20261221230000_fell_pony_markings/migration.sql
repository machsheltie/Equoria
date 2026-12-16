-- Equoria-bptf3 (Q-DESK-783 A). Lower the Fell Pony's broad face white and high leg white one small step per Dot's color audit.
-- The Fell Pony Society standard sends wide face white and front-leg white to Section X, so the strip and blaze fall
-- and the sock and stocking fall by 5 points each, given to the small marks: face strip 0.10 -> 0.07 and blaze 0.04
-- -> 0.02 go to none 0.60 -> 0.65 (star 0.18 and snip 0.08 stay); leg types sock 0.18 -> 0.15 and stocking 0.12 ->
-- 0.10 go to coronet 0.40 -> 0.43 and pastern 0.30 -> 0.32. The per-leg chance (0.20) and the four-leg cap are not
-- changed, and no coat color weight is. Data only and idempotent: it sets absolute values. Existing horses keep
-- their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.65, "star": 0.18, "strip": 0.07, "blaze": 0.02, "snip": 0.08},
    "legSpecificProbabilities": {"coronet": 0.43, "pastern": 0.32, "sock": 0.15, "stocking": 0.1}
  }'::jsonb
)
WHERE "name" = 'Fell pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
