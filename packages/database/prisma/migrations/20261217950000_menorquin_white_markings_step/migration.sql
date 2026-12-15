-- Equoria-27npk (Q-DESK-783 A). Lower the Menorquin horse's broad and high white one small step per Dot's color audit.
-- The Spanish MAPA 2025 program permits only small forehead marks and low leg white, so the strip and blaze (broad face
-- white) and the sock and stocking (high leg white) fall by 5 points each, given to the small marks: face strip 0.12 -> 0.09
-- and blaze 0.06 -> 0.04 go to none 0.55 -> 0.60 (star 0.22 and snip 0.05 stay); leg types sock 0.15 -> 0.12 and stocking
-- 0.10 -> 0.08 go to coronet 0.45 -> 0.48 and pastern 0.30 -> 0.32. The per-leg chance (0.08) and the two-leg cap are not
-- changed, and no coat color weight is. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.22, "strip": 0.09, "blaze": 0.04, "snip": 0.05},
    "legSpecificProbabilities": {"coronet": 0.48, "pastern": 0.32, "sock": 0.12, "stocking": 0.08}
  }'::jsonb
)
WHERE "name" = 'Menorquín horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
