-- Equoria-p0by0 (Q-DESK-783 A). Cut the Murgese's white face and leg markings one small step for every horse of the breed.
-- The Italian genetic program (MASAF/ANAMF, Annex 2 Art. 1) lists stripes/blazes, stars, socks/stockings and white hoof as
-- breeding exclusions.
-- Face: none 0.55 -> 0.60; star 0.22 -> 0.20, strip 0.12 -> 0.10, blaze 0.04 -> 0.03 (5 points together), snip 0.07 kept.
-- Legs: the per-leg chance of any marking falls 0.20 -> 0.15. The leg type mix (coronet 0.40, pastern 0.30, sock 0.18,
-- stocking 0.12) is left as it was: white hoof is excluded too, so the evidence gives no leg geometry to move toward.
-- The cap of four marked legs, colors and every other key stay. Data only and idempotent: it sets absolute values, so it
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
    "face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.03, "snip": 0.07},
    "legsGeneralProbability": 0.15
  }'::jsonb
)
WHERE "name" = 'Murgese'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
