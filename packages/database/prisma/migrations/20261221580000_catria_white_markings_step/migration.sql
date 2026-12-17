-- Equoria-j85xn (Q-DESK-783 A). Lower Catria's leg white one small step for every horse of the breed.
-- The conservation standard lists medium and high stockings as defects, so the tall leg marks were too common.
-- Legs: five points move within the leg type mix from the tall marks to the small one: sock 0.22 -> 0.19, stocking 0.14 -> 0.12,
-- coronet 0.34 -> 0.39 (pastern 0.30 kept). Face, the per-leg chance, the leg cap and colors are left as they are.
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
    "legSpecificProbabilities": {"coronet": 0.39, "pastern": 0.30, "sock": 0.19, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Catria'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
