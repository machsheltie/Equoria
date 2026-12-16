-- Equoria-4f9dv (Q-DESK-680, Q-DESK-681 A, Q-DESK-684). The Latvian breed association names Grey as
-- characteristic, and registered purebred examples cover both the driving type and sport type. They establish Grey in
-- the current home-country main studbook but do not establish a population rate or a homozygous founder, so one-copy
-- G/g becomes a very rare starter roll, about 1 in 200 (0.005). G/G is not seeded in starters; the existing inheritance
-- rule still keeps a viable G/G foal from two G/g parents because both genes belong to the breed. The cited `rudi salna`
-- label does not establish classic Roan, so no Roan or other locus changes. Data only and idempotent: absolute values
-- make repeat application safe. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"G_Gray":["g/g","G/g"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"G_Gray":{"g/g":0.995,"G/g":0.005}}'::jsonb
)
WHERE "name" = 'Latvian horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
