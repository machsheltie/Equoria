-- Equoria-o1jtt (Q-DESK-783 A). Cut the Highland pony's white face and leg markings one small step for every horse of
-- the breed, keeping the small star. The historic home studbook records 92% of ponies unmarked and no leg white, and the
-- UK standard allows only a small star.
-- Face: strip 0.12 -> 0.09, blaze 0.05 -> 0.04, snip 0.08 -> 0.07 (5 points together), given to none 0.55 -> 0.60;
-- star stays 0.20. Legs: the per-leg chance of any marking falls 0.25 -> 0.20; the type mix and the cap of four marked
-- legs stay. Colors and every other key are left as they are. Data only and idempotent: it sets absolute values, so it
-- is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.09, "blaze": 0.04, "snip": 0.07},
    "legsGeneralProbability": 0.2
  }'::jsonb
)
WHERE "name" = 'Highland pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
