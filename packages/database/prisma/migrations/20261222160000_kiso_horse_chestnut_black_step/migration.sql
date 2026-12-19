-- Equoria-upc1k: Kiso horse, Dot's color audit, Q-DESK-682 B (one 5-point step per color, never a quoted number). Data only;
-- no schema change. Seed: backend/data/breeds/Kiso horse.txt.
--
-- Nakamura et al. 2019 (149 Kiso horses typed 2009-2015: 140 Bay, three Chestnut, six Buckskin) and Takasu et al. 2011
-- (116 of 125 Bay or Dark Bay, four Chestnut) show far less Chestnut and Black than the game, so Chestnut falls one step
-- and Black falls one step; the freed points go to the Bay and Seal Brown family the studies show is typical. Before Dun and
-- Cream: Chestnut 10 -> 5 percent (E_Extension e/e 0.10 -> 0.05, E/e 0.4, E/E 0.5 -> 0.55), Black 9 -> 4 percent (A_Agouti a/a
-- 0.10 -> 0.0421, so Black is 0.95 x 0.0421 = 3.9995), Bay and Seal Brown 81 -> 91 percent. The other A_Agouti genotypes keep
-- the Q-DESK-672 splits (A/A 0.64, A/At 0.32, At/At 0.04 of the A_ group; A/a 0.8, At/a 0.2 of the second group).
-- True Dun (20 percent) is not changed: the studies did not test TBX3. White markings and the single Cream are not changed.
-- Narrow on purpose: only these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same
-- values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.05,"E/e":0.4,"E/E":0.55}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.0421,"A/a":0.3832,"A/A":0.3064,"A/At":0.1533,"At/At":0.0192,"At/a":0.0958}'::jsonb
)
WHERE "name" = 'Kiso horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
