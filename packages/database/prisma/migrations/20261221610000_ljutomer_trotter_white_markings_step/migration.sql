-- Equoria-ksrar (Q-DESK-783 A). Lower the Ljutomer Trotter's face and leg white one small step for every horse of the breed.
-- The Slovenian government breed descriptor prefers minimal white (qualitative, dated), so both white figures were high.
-- Face: no face white 0.40 -> 0.45, given by star 0.24 -> 0.22, strip 0.16 -> 0.15, blaze 0.10 -> 0.09 and snip 0.10 -> 0.09;
-- face white 60% -> 55%. Legs: the per-leg chance 0.35 -> 0.30; the leg type mix and the cap of four legs stay as they are.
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
    "face": {"none": 0.45, "star": 0.22, "strip": 0.15, "blaze": 0.09, "snip": 0.09},
    "legsGeneralProbability": 0.30
  }'::jsonb
)
WHERE "name" = 'Ljutomer Trotter'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
