-- Equoria-yygpm: Neapolitan horse, Dot's color audit, Q-DESK-682 B (one 5-point step per family in the direction the research
-- shows, never a quoted number). Data only; no schema change. Seed: backend/data/breeds/Neapolitan horse.txt.
--
-- The Equinbio field sample (18 animals, all Bay) and ConSDABI (Bay, Black, burnt/deep Chestnut, Grey) show Bay more common and
-- bright Chestnut less, so Chestnut falls one step (20 -> 15 of the whole breed) and Bay with Seal Brown rises one step (40 -> 45).
-- Black 30 and Grey 10 are unchanged. E_Extension e/e 0.2222 -> 0.1667 (E/e 0.4, E/E 0.4333). A_Agouti a/a 0.4286 -> 0.4 (A/A 0.0865,
-- A/At 0.0432, At/At 0.0054, A/a 0.3719, At/a 0.093), which keeps the 0.8/0.2 seal brown split.
-- Narrow on purpose: only these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same values.
-- No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.1667,"E/e":0.4,"E/E":0.4333}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"A/A":0.0865,"A/At":0.0432,"At/At":0.0054,"A/a":0.3719,"At/a":0.093,"a/a":0.4}'::jsonb
)
WHERE "name" = 'Neapolitan horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
