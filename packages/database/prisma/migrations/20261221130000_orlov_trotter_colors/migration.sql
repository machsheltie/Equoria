-- Equoria-eiarx (Q-DESK-680, Q-DESK-681 A). Gritsenko and Sorokin typed six selected, related Orlov Trotters of the
-- Boltik line and found Cream in five of them; the Zadorova and Khabarova pedigree study corroborates rare cream-colored
-- stock in the breed. That establishes Cream in the home-country studbook but not a population rate, so one-copy
-- n/Cr becomes a very rare starter roll, about 1 in 200 (0.005). Double Cream is not seeded: no double-cream horse is
-- named in the sources. Grey, Roan, Pinto, Silver, markings and modifiers do not move. Data only and idempotent:
-- absolute values make repeat application safe. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":["n/n","n/Cr"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005}}'::jsonb
)
WHERE "name" = 'Orlov Trotter'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
