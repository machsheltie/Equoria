-- Equoria-imhdj (Q-DESK-681, Q-DESK-682 B). Guoxia: the 2022 whole-genome screen of 52 Chinese ponies, 27 of them Debao
-- (Current Biology 2022, TBX3 body-size study, PMC8796118, Data S2L), found no Dun allele, so the Debao survey's 3.27%
-- "dun" category (phenotype only, rabbit-brown and sandy coats) does not support 4.1% true Dun carriers. Lowered, not
-- removed (27 typed ponies cannot exclude a 1-in-200 allele): D/nd1 0.0205 -> 0.0025 and D/nd2 0.0205 -> 0.0025 (true Dun
-- carriers 4.1% -> 0.5%); the freed 3.6 points go to nd2/nd2 0.709 -> 0.745. nd1/nd1 0.10 and nd1/nd2 0.15 do not move, so
-- the horses with primitive marks and no dilution stay 25%. Roan, tobiano, every other locus, markings, modifiers and
-- shades do not move. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses
-- keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"D_Dun": {"D/nd1": 0.0025, "D/nd2": 0.0025, "nd1/nd1": 0.1, "nd1/nd2": 0.15, "nd2/nd2": 0.745}}'::jsonb
)
WHERE "name" = 'Guoxia'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
