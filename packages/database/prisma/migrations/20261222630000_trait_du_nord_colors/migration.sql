-- Equoria-oc271 (Q-DESK-682 B, Q-DESK-760). Trait du Nord: Chestnut gives one 5-point step to Black (E_Extension e/e 0.25 -> 0.20,
-- A_Agouti a/a 0.20 -> 0.25), Grey and Dun come out, rabicano goes to 0 and the derived bay-to-black tendency mean follows the Agouti
-- weights (542 -> 543, the generator rule). The Grulla, Bay Dun and Red Dun shade maps go with the Dun allele. Seed: backend/data/breeds/Trait du Nord.txt. Data only and idempotent: it sets absolute
-- values for these keys, so it is safe to run again. Existing horses keep their stored genes and coats: no horses row is touched.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN jsonb_set(
      "breedGeneticProfile",
      '{appearanceTendencyMeans,bayBlackDistribution}',
      '{"value": 543, "status": "derived"}'::jsonb
    )
    ELSE "breedGeneticProfile"
  END,
  '{booleanModifiersPrevalence}',
  -- Optional keys: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
    THEN "breedGeneticProfile" -> 'booleanModifiersPrevalence'
    ELSE '{}'::jsonb
  END || '{"rabicano": 0}'::jsonb
) || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"D_Dun":["nd1/nd1","nd1/nd2","nd2/nd2"],"G_Gray":["g/g"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"E_Extension":{"e/e":0.2,"E/e":0.48,"E/E":0.32},"A_Agouti":{"a/a":0.25,"A/a":0.375,"A/A":0.18,"A/At":0.09,"At/At":0.01125,"At/a":0.09375},"D_Dun":{"nd1/nd1":0.1,"nd1/nd2":0.15,"nd2/nd2":0.75},"G_Gray":{"g/g":1}}'::jsonb
) || CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
  THEN jsonb_build_object('shadeBias', ("breedGeneticProfile" -> 'shadeBias') - 'Grulla' - 'Bay Dun' - 'Red Dun')
  ELSE '{}'::jsonb
END
WHERE "name" = 'Trait du Nord'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
