-- Equoria-dvm7f: Silesian horse, Dot's color audit, Q-DESK-682 B (one 5-point step per family in the direction the research
-- shows, never a quoted number). Data only; no schema change. Seed: backend/data/breeds/Silesian horse.txt.
--
-- The PZHK 2026 breeding rules (Bay shades, Black and Grey are the normal breeding colors) and the Silesian stud-book analysis
-- (roughly Bay 70-80 and Black 17-23, Chestnut occasional and carried as a recessive) show Bay more common and Chestnut less, so
-- Chestnut falls one step (20 -> 15 before Grey) and Bay with Seal Brown rises one step (64 -> 69 before Grey). Black stays at 16
-- before Grey; Grey 12 and the white markings are unchanged.
-- E_Extension e/e 0.2 -> 0.15 (E/e 0.42, E/E 0.43). A_Agouti a/a 0.2 -> 0.1882 (A/A 0.1948, A/At 0.0974, At/At 0.0122, A/a 0.4059,
-- At/a 0.1015), which keeps Black at 16 and the 0.8/0.2 seal brown split.
-- Narrow on purpose: only these two keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same values.
-- No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,E_Extension}',
    '{"e/e":0.15,"E/e":0.42,"E/E":0.43}'::jsonb
  ),
  '{alleleWeights,A_Agouti}',
  '{"A/A":0.1948,"A/At":0.0974,"At/At":0.0122,"A/a":0.4059,"At/a":0.1015,"a/a":0.1882}'::jsonb
)
WHERE "name" = 'Silesian horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
