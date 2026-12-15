-- Equoria-dkjwv (Q-DESK-703, Q-DESK-683, Q-DESK-684). Petiso Argentino: the frame overo and Sabino 1 founder rolls are removed.
-- The first build split the 7 percent "overo or painted" category into frame overo 4 and sabino 3 as a documented default,
-- but the owner ruled that frame and Sabino 1 are not inferred from the generic overo category: the painted 7 percent stays a
-- research target and unsupported alleles are held pending breed evidence. O_FrameOvero and SB1_Sabino1 go back to n/n only,
-- and the O/O exclusion that existed only for frame is cleared. Every other weight is left as it was, so the held 7 percent
-- falls into the plain pool with gray and roan scaled alongside it. Data only and idempotent: it sets absolute values, so it
-- is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          "breedGeneticProfile",
          '{allowedAlleles,O_FrameOvero}',
          '["n/n"]'::jsonb
        ),
        '{allowedAlleles,SB1_Sabino1}',
        '["n/n"]'::jsonb
      ),
      '{alleleWeights,O_FrameOvero}',
      '{"n/n": 1.0}'::jsonb
    ),
    '{alleleWeights,SB1_Sabino1}',
    '{"n/n": 1.0}'::jsonb
  ),
  '{disallowedCombinations}',
  '{}'::jsonb
)
WHERE "name" = 'Petiso Argentino'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
