-- Equoria-c77w3 (Q-DESK-783 A). Cut the Hucul pony's white face and leg markings one small step for every horse of the
-- breed. The PZHK Hucul breeding programme 2023 (pr-hodow-hc-2023.pdf, section 3.2) allows stallions no white markings
-- except forehead grey and calls them undesired in mares.
-- Face: none 0.55 -> 0.60, star 0.20 -> 0.15 (5 points); strip 0.12, blaze 0.05 and snip 0.08 stay.
-- Legs: the per-leg chance of any marking falls 0.25 -> 0.20. The leg type mix (coronet 0.40, pastern 0.30, sock 0.18,
-- stocking 0.12) is left as it was. The cap of four marked legs, colors and every other key stay. Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.15, "strip": 0.12, "blaze": 0.05, "snip": 0.08},
    "legsGeneralProbability": 0.2,
    "legSpecificProbabilities": {"coronet": 0.40, "pastern": 0.30, "sock": 0.18, "stocking": 0.12}
  }'::jsonb
)
WHERE "name" = 'Hucul pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
