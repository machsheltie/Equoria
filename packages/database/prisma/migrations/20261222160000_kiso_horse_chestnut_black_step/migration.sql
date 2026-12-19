-- Equoria-upc1k: Kiso horse, Dot's color audit, Q-DESK-682 B (one 5-point step per color, never a quoted number). Data only;
-- no schema change. Seed: backend/data/breeds/Kiso horse.txt.
--
-- Nakamura et al. 2019 (149 Kiso horses typed 2009-2015: 140 Bay, three Chestnut, six Buckskin; no Black) and Takasu et al. 2011
-- (116 of 125 Bay or Dark Bay, four Chestnut) show far less Black than the game, so Black falls ONE 5-point step and the freed
-- points go to the Bay and Seal Brown family the studies show is typical; the family rises by one step as well, so no color moves
-- more than 5 points. Chestnut is not changed this round (E_Extension untouched, e/e 0.10). Before Dun and Cream: Black 9 -> 4
-- percent (A_Agouti a/a 0.10 -> 0.0445, so Black is 0.90 x 0.0445 = 4.005), Bay and Seal Brown 81 -> 85.995 percent. The other
-- A_Agouti genotypes keep the Q-DESK-672 splits (A/A 0.64, A/At 0.32, At/At 0.04 of the A_ group; A/a 0.8, At/a 0.2 of the
-- second group). True Dun (20 percent) is not changed: the studies did not test TBX3. White markings and the single Cream are
-- not changed.
-- Narrow on purpose: only the A_Agouti key is written (jsonb_set). Name-scoped and rerunnable: a second run sets the same
-- values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.0445,"A/a":0.3822,"A/A":0.3058,"A/At":0.1529,"At/At":0.0191,"At/a":0.0955}'::jsonb
)
WHERE "name" = 'Kiso horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
