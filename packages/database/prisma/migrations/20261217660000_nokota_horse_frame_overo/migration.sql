-- Equoria-zzaox (Q-DESK-763). Nokota horse: Frame Overo allowed. The Nokota Horse Conservancy's Nokota Type page calls
-- frame overos, with sabinos, characteristic of the breed, and its registry makes every stallion owner report a Lethal
-- White Overo test. No source gives a share; rough estimate: one copy (O/n) in 5 of 100 founders. The double copy O/O
-- (lethal white) is disallowed and never rolled. Data only and idempotent: it sets absolute values for these keys, so
-- it is safe to run again. Existing horses keep their coats. Tobiano, Gray, Roan and every other key are not touched.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"O_FrameOvero":["n/n","O/n"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"O_FrameOvero":{"n/n":0.95,"O/n":0.05}}'::jsonb,
  'disallowedCombinations',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'disallowedCombinations') = 'object'
    THEN "breedGeneticProfile" -> 'disallowedCombinations'
    ELSE '{}'::jsonb
  END || '{"O_FrameOvero":["O/O"]}'::jsonb
)
WHERE "name" = 'Nokota horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
