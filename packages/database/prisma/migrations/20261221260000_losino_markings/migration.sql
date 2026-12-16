-- Equoria-hkyfk (Q-DESK-783 A). Lower the Losino's face white and high leg white one small step per Dot's color audit.
-- The Spanish breeding programme limits white (males a star only; females small narrow marks, no white above half the
-- cannon): face strip 0.04 -> 0.015 and snip 0.04 -> 0.015 go to none 0.70 -> 0.75 (star 0.22 and blaze 0.00 stay), and
-- 5 points of the leg type mix move from sock and stocking to coronet and pastern (coronet 0.48, pastern 0.32, sock 0.12,
-- stocking 0.08). The per-leg chance (0.08), the two-leg cap and every coat color weight are not changed. Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.75, "star": 0.22, "strip": 0.015, "blaze": 0.00, "snip": 0.015},
    "legSpecificProbabilities": {"coronet": 0.48, "pastern": 0.32, "sock": 0.12, "stocking": 0.08}
  }'::jsonb
)
WHERE "name" = 'Losino horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
