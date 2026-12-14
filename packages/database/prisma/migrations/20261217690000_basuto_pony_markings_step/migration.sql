-- Equoria-wrwob (Dot color audit 2026-12-11, Q-DESK-682 B). The cited research describes the Basotho pony's white marks as
-- uncommon and small, so cut the Basuto Pony's white face and leg markings one small step for every horse of the breed,
-- keeping the small forehead star. The step is the color rule's size: no marking family moves over 5 points.
-- Face: strip 0.12 -> 0.10, blaze 0.05 -> 0.04, snip 0.08 -> 0.06 (5 points together, cut in proportion), given to
-- none 0.55 -> 0.60; star stays 0.20. Legs: the per-leg chance of any marking falls 0.25 -> 0.20; the type mix and the
-- cap of four marked legs stay. Colors and every other key are left as they are. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.04, "snip": 0.06},
    "legsGeneralProbability": 0.2
  }'::jsonb
)
WHERE "name" = 'Basuto Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
