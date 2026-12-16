-- Equoria-an13r (Q-DESK-783 A). Lower the Gidran's broad and high white one small step per Dot's color audit.
-- The Gidran association breeding program (1.6) prefers a star or narrow strip and few small leg marks, so the strip
-- and blaze (broad face white) and the sock and stocking (high leg white) fall by 5 points each pair, given to the
-- small marks: face strip 0.16 -> 0.14 and blaze 0.14 -> 0.11 go to none 0.30 -> 0.35 (star 0.26 and snip 0.14 stay);
-- leg types sock 0.25 -> 0.22 and stocking 0.20 -> 0.18 go to coronet 0.28 -> 0.31 and pastern 0.27 -> 0.29. The
-- per-leg chance (0.45) and the four-leg cap are not changed, and no coat color weight is. Data only and idempotent:
-- it sets absolute values, so it is safe to run again. Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.35, "star": 0.26, "strip": 0.14, "blaze": 0.11, "snip": 0.14},
    "legSpecificProbabilities": {"coronet": 0.31, "pastern": 0.29, "sock": 0.22, "stocking": 0.18}
  }'::jsonb
)
WHERE "name" = 'Gidran'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
