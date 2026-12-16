-- Equoria-imz6x (Q-DESK-783 A). Lower the Messara horse's broad face white and high leg white one small step per Dot's color audit.
-- The Amalthia breed account describes no white body marks and a forehead star as very rare, so the strip and blaze fall
-- and the sock and stocking fall by 5 points each, given to the small marks: face strip 0.14 -> 0.11 and blaze 0.08
-- -> 0.06 go to none 0.45 -> 0.50 (star 0.24 and snip 0.09 stay); leg types sock 0.22 -> 0.19 and stocking 0.14 ->
-- 0.12 go to coronet 0.34 -> 0.37 and pastern 0.30 -> 0.32. The per-leg chance (0.30) and the four-leg cap are not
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
    "face": {"none": 0.5, "star": 0.24, "strip": 0.11, "blaze": 0.06, "snip": 0.09},
    "legSpecificProbabilities": {"coronet": 0.37, "pastern": 0.32, "sock": 0.19, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Messara horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
