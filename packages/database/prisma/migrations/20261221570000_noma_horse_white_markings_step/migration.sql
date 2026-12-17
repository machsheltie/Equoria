-- Equoria-i776x (Q-DESK-783 A). Lower the Noma horse's face and leg white one small step for every horse of the breed.
-- The Japanese native-breed standard states no white on the head or limbs, so both white figures were high.
-- Face: no face white 0.55 -> 0.60, given by star 0.22 -> 0.20, strip 0.12 -> 0.10 and blaze 0.04 -> 0.03 (snip 0.07 kept);
-- face white 45% -> 40%. Legs: the per-leg chance falls 0.20 -> 0.15 and five points move within the leg type mix from the
-- tall marks to the small one: sock 0.18 -> 0.15, stocking 0.12 -> 0.10, coronet 0.40 -> 0.45 (pastern 0.30 kept); the cap of
-- four marked legs stays. Colors and every other key are left as they are. Data only and idempotent: it sets absolute
-- values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.03, "snip": 0.07},
    "legsGeneralProbability": 0.15,
    "legSpecificProbabilities": {"coronet": 0.45, "pastern": 0.3, "sock": 0.15, "stocking": 0.1}
  }'::jsonb
)
WHERE "name" = 'Noma horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
