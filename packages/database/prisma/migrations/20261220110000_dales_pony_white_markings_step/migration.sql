-- Equoria-51hk6 (Q-DESK-783 A). Lower the Dales Pony's broad and high white one small step per Dot's color audit.
-- The Dales Pony Society standard allows only a star and/or snip on the face and leg white confined to the hind
-- fetlocks, so the strip and blaze (broad face white) and the sock and stocking (high leg white) fall by 5 points
-- each, given to the small marks: face strip 0.12 -> 0.09 and blaze 0.05 -> 0.03 go to none 0.55 -> 0.60 (star 0.20
-- and snip 0.08 stay); leg types sock 0.18 -> 0.15 and stocking 0.12 -> 0.10 go to coronet 0.40 -> 0.43 and pastern
-- 0.30 -> 0.32. The per-leg chance (0.25) and the four-leg cap are not changed, and no coat color weight is. Data
-- only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats and
-- markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.09, "blaze": 0.03, "snip": 0.08},
    "legSpecificProbabilities": {"coronet": 0.43, "pastern": 0.32, "sock": 0.15, "stocking": 0.1}
  }'::jsonb
)
WHERE "name" = 'Dales Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
