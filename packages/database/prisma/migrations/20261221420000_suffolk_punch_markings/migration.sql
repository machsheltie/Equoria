-- Equoria-7u1lo (Q-DESK-783 A). Lower the Suffolk Punch's leg white one small step for every horse of the breed.
-- The Suffolk Horse Society faults white above the fetlock. The per-leg chance (0.04) cannot move 5 points without reaching 0,
-- so the step is inside the leg type mix: five points move from the tall mark to the small one: sock 0.10 -> 0.05,
-- coronet 0.55 -> 0.60 (pastern 0.30 and stocking 0.05 kept). The face, colors and every other key are left as they are.
-- Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.9, "star": 0.06, "strip": 0.02, "blaze": 0, "snip": 0.02},
    "legsGeneralProbability": 0.04,
    "legSpecificProbabilities": {"coronet": 0.60, "pastern": 0.30, "sock": 0.05, "stocking": 0.05}
  }'::jsonb
)
WHERE "name" = 'Suffolk Punch'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
