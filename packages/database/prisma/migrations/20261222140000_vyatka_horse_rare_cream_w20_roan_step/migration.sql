-- Equoria-dqf5d (Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Vyatka horse: Belousova 2023 (2,949 records, 86 DNA-tested horses) and
-- Belousova 2020 (31 tested, 11 D/D) show no Roan in the purebred scope, so Roan takes one 5-point step down (Rn/rn 0.10 -> 0.05,
-- rn/rn 0.90 -> 0.95). Single Cream (n/Cr) and W20 (W20/w) are each known from a few tested horses: one-copy founder rolls of about
-- 1 in 200 (0.005; the other copy keeps 0.995). Two-copy Dun D/D 0.05 takes one 5-point step from nd2/nd2 (0.15 -> 0.10).
-- Writes allowedAlleles (Cr_Cream, D_Dun, W_DominantWhite) and alleleWeights (Cr_Cream, D_Dun, Rn_Roan, W_DominantWhite) only;
-- every other key, white marking, modifier, shade, rating and temperament stays. Name-scoped, absolute values, rerunnable.
-- No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    ("breedGeneticProfile" -> 'alleleWeights') || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"D_Dun":{"D/D":0.05,"D/nd1":0.4,"D/nd2":0.22,"nd1/nd1":0.1,"nd1/nd2":0.13,"nd2/nd2":0.1},"Rn_Roan":{"rn/rn":0.95,"Rn/rn":0.05},"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb
  ),
  '{allowedAlleles}',
  ("breedGeneticProfile" -> 'allowedAlleles') || '{"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/D","D/nd1","D/nd2","nd1/nd1","nd1/nd2","nd2/nd2"],"W_DominantWhite":["w/w","W20/w"]}'::jsonb
)
WHERE "name" = 'Vyatka horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object';

COMMIT;
