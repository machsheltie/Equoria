-- Equoria-oa8ic (Q-DESK-682 B). Ndiaye's Senegal veterinary thesis (1978, p. 22) describes the Fleuve as generally
-- Fleabitten, dark or light Grey, and the African breed synthesis (section 11.2.2.1.19) also describes shades of Grey, so
-- Grey (22 percent of starters) is too rare. One fixed step of 5 points: G_Gray g/g 0.78 to 0.73, G/g 0.18 to 0.22 and
-- G/G 0.04 to 0.05 (the 5 points come proportionally from every other coat family). No number is quoted as a target; every
-- other locus, marking, modifier and shade is unchanged. Data only and idempotent: absolute values make repeat application
-- safe. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"G_Gray":{"g/g":0.73,"G/g":0.22,"G/G":0.05}}'::jsonb
)
WHERE "name" = 'Fleuve'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
