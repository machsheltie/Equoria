-- Equoria-0tncf (Q-DESK-760: pure-breed evidence only). Removes the Tobiano roll that 20261217570000 gave British
-- Warmblood. Its only support was Volatis Defiant, a stallion designated by the ZfdP and merely approved by WBS-UK, and
-- no pure British Warmblood in the home studbook was shown to be Tobiano. Tobiano goes back to locked at to/to. The
-- single Cream roll (Cr_Cream) is not touched. Data only and idempotent: it sets absolute values for these keys, so it
-- is safe to run again. Existing horses keep their stored genes and coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"TO_Tobiano":["to/to"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"TO_Tobiano":{"to/to":1.0}}'::jsonb
)
WHERE "name" = 'British Warmblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
