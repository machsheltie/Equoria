-- Equoria-yc3bp (Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Estonian Native: EHKAS names Silver Black, Silver Bay and Rokk E051
-- (tested Silver plus one Cream), so single Silver (Z/n) and single Cream (n/Cr) are each a one-copy founder roll of about 1 in
-- 200 (0.005; the other copy keeps 0.995). Classic Roan is uncommon in the guide, so it takes one 5-point step down
-- (Rn/rn 0.10 -> 0.05, rn/rn 0.90 -> 0.95); the 5 freed points go to rn/rn, the only weight that rises by 5.
-- Writes allowedAlleles (Cr_Cream, Z_Silver) and alleleWeights (Cr_Cream, Z_Silver, Rn_Roan) only; every other key, white
-- marking, modifier, shade, rating and temperament stays. Name-scoped, absolute values, rerunnable.
-- No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    ("breedGeneticProfile" -> 'alleleWeights') || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"Z_Silver":{"n/n":0.995,"Z/n":0.005},"Rn_Roan":{"rn/rn":0.95,"Rn/rn":0.05}}'::jsonb
  ),
  '{allowedAlleles}',
  ("breedGeneticProfile" -> 'allowedAlleles') || '{"Cr_Cream":["n/n","n/Cr"],"Z_Silver":["n/n","Z/n"]}'::jsonb
)
WHERE "name" = 'Estonian Native'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
