-- Equoria-94p7p (Dot color audit, Q-DESK-783 A). The AIA breed standard tolerates only narrow stripes and small stars and
-- leg white only to about mid-cannon, so cut the Cavallo Romano della Maremma Laziale's white face and leg markings one
-- small step for every horse of the breed, keeping the small forehead star. The step is the color rule's size: no marking
-- family moves over 5 points.
-- Face: strip 0.10 -> 0.08, blaze 0.05 -> 0.04, snip 0.08 -> 0.06 (5 points together, cut in proportion), given to
-- none 0.60 -> 0.65; star stays 0.17. Legs: the per-leg chance of any marking falls 0.20 -> 0.15; the type mix and the
-- cap of two marked legs stay. Colors and every other key are left as they are. Data only and idempotent: it sets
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
    "face": {"none": 0.65, "star": 0.17, "strip": 0.08, "blaze": 0.04, "snip": 0.06},
    "legsGeneralProbability": 0.15
  }'::jsonb
)
WHERE "name" = 'Cavallo Romano della Maremma Laziale'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
