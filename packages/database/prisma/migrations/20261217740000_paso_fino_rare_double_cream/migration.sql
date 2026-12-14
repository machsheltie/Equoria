-- Equoria-egmvc (Q-DESK-681 A, Q-DESK-756 C). Paso Fino double Cream (Cremello, Perlino and the other double-Cream coats)
-- becomes a very rare founder roll, about 1 in 200 (0.005). PFHA documents both appearances in its color chart and a
-- named pure Puerto Rican Cremello stallion is a registered purebred, so the gene is known (Cr/Cr). The evidence is an
-- occurrence, not a frequency, so single Cream stays at 0.1 and the 0.005 comes from n/n alone (0.9 -> 0.895). No Dun,
-- Frame, Sabino, Tobiano, Roan, Grey or marking change. Also removes the leftover dun shade tables (Grulla, Red Dun,
-- Bay Dun) that Q-DESK-756 C left behind. Data only and idempotent: it sets absolute values and removes keys, so it is
-- safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":["n/n","n/Cr","Cr/Cr"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":{"n/n":0.895,"n/Cr":0.1,"Cr/Cr":0.005}}'::jsonb
)
  || CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN jsonb_build_object('shadeBias', ("breedGeneticProfile" -> 'shadeBias') - 'Grulla' - 'Red Dun' - 'Bay Dun')
    ELSE '{}'::jsonb
  END
WHERE "name" = 'Paso Fino'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
