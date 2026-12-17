-- Equoria-ivsqb (Q-DESK-783 A). Lower the Mallorquín horse's face and leg white one small step for every horse of the breed.
-- The breeding programme (sections 2.1.2-2.1.3) allows only small white on the forehead, calls extensive face white objectionable
-- and makes white on the limbs eliminatory at assessed entry, so both white figures were high.
-- Face: no face white 0.55 -> 0.60, given by strip 0.12 -> 0.10, blaze 0.06 -> 0.04 and snip 0.05 -> 0.04 (star 0.22 kept);
-- face white 45% -> 40%. Legs: the per-leg chance stays 0.05 and the cap stays one leg; five points move within the leg type mix
-- from the tall marks to the small one: sock 0.12 -> 0.09, stocking 0.08 -> 0.06, coronet 0.50 -> 0.55 (pastern 0.30 kept).
-- Colors and every other key are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run
-- again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.60, "star": 0.22, "strip": 0.10, "blaze": 0.04, "snip": 0.04},
    "legsGeneralProbability": 0.05,
    "legSpecificProbabilities": {"coronet": 0.55, "pastern": 0.30, "sock": 0.09, "stocking": 0.06}
  }'::jsonb
)
WHERE "name" = 'Mallorquín horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
