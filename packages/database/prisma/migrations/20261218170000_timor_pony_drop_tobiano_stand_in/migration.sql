-- Equoria-053k3 fix round 1 (Q-DESK-684). Timor Pony: the unsupported tobiano stand-in for the bead's "Pinto 5%" is removed.
-- The bead's pinto share has no gene evidence, and no stand-in pattern is used until Dot clears it, so TO_Tobiano goes back to
-- to/to only (TO/to 0.05 is removed) and the 5 percent is redistributed proportionally: every other locus (gray 0.1263, dun
-- 0.0964, cream, extension, agouti) was fitted on the horses the pinto share leaves, so dropping the pair scales every other coat's
-- share by 100 / 95 with no other weight moved. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,TO_Tobiano}',
    '["to/to"]'::jsonb
  ),
  '{alleleWeights,TO_Tobiano}',
  '{"to/to": 1.0}'::jsonb
)
WHERE "name" = 'Timor Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
