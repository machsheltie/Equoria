-- Equoria-3ejh8 (Q-DESK-682 B, Q-DESK-783 A). Lower the Monterufolino's visible Chestnut and its broad and high white one small
-- step each per Dot's color audit. The norms' Black or dark Bay scope: the recessive Chestnut pair e/e falls 0.25 -> 0.20 (5
-- points), given to E/E 0.30 -> 0.35 (Black and Bay); the hidden carriers E/e stay 0.45. Eligibility is not changed.
-- The Italian AIA technical norms disfavor broad white on the head and medium or high stockings, so the strip and blaze
-- (broad face white) and the sock and stocking (high leg white) fall by 5 points together, given to the small marks:
-- face strip 0.14 -> 0.11 and blaze 0.06 -> 0.04 go to none 0.50 -> 0.55 (star 0.22 and snip 0.08 stay); leg types sock
-- 0.20 -> 0.17 and stocking 0.14 -> 0.12 go to coronet 0.36 -> 0.38 and pastern 0.30 -> 0.33. The per-leg chance (0.25) and
-- the four-leg cap are not changed, and no coat color weight is. Data only and idempotent: it sets absolute values, so it is
-- safe to run again. Existing horses keep their coats and markings.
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
      "E_Extension": {"e/e": 0.2, "E/e": 0.45, "E/E": 0.35}
    }'::jsonb
  ),
  '{markingBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.55, "star": 0.22, "strip": 0.11, "blaze": 0.04, "snip": 0.08},
    "legSpecificProbabilities": {"coronet": 0.38, "pastern": 0.33, "sock": 0.17, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Monterufolino'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
