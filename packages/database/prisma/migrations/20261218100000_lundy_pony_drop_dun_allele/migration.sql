-- Equoria-fetlv (owner ruling Q-DESK-708): Lundy Pony carries no Dun allele. The first Lundy Pony insert gave the bead's
-- Dun 54 percent to D/nd2 (0.6136) from the color name alone, which the ruling forbids ("Use ordinary base shades until the
-- mechanism is supported"). The D locus goes back to nd2/nd2 only and the Bay Dun and Red Dun shade keys are removed; no
-- other weight moves, so the dun-looking ponies roll as ordinary Bay and Chestnut coats on the same E and A mix. Data only
-- and idempotent: it sets absolute values and deletes keys that may be absent, so it is safe to run again. Existing horses
-- keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,D_Dun}',
    '["nd2/nd2"]'::jsonb
  ),
  '{alleleWeights,D_Dun}',
  '{"nd2/nd2": 1.0}'::jsonb
) #- '{shadeBias,Bay Dun}' #- '{shadeBias,Red Dun}'
WHERE "name" = 'Lundy Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
