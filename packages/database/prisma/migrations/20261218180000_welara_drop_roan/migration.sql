-- Equoria-9t0au (fix round 1, Q-DESK-760). Welara: classic roan comes out. The first version carried Rn/rn 0.0253 (2 percent of the
-- whole breed) only through the Welsh lines, which is cross-breed color evidence; the owner rules that only colors active in the pure
-- breed are used. Rn_Roan goes back to rn/rn only, and the 2 percent is redistributed proportionally (every other locus was fitted
-- on the horses roan leaves, so no other weight moves). Cream (Q-DESK-740 A) is untouched. Data only and idempotent: it sets
-- absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,Rn_Roan}',
    '["rn/rn"]'::jsonb
  ),
  '{alleleWeights,Rn_Roan}',
  '{"rn/rn": 1.0}'::jsonb
)
WHERE "name" = 'Welara'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
