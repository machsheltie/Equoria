-- Equoria-6q7fq fix round 1: Bosnian Mountain Horse, Q-DESK-692 A (strict international program) and Q-DESK-682 B
-- (one small step for true Dun, never a quoted number). Data only; no schema change. Seed: backend/data/breeds/Bosnian Mountain Horse.txt.
--
-- E_Extension e/e 0.20 -> 0.15 (E/e 0.48, E/E 0.37). True Dun D/nd1 0.02, D/nd2 0.03 (was 0.02 and 0.13 after the first
-- audit migration 20261214240000, 0.03 and none before it); the non-dun pairs share the remaining 0.95. Face white is none,
-- star or strip only; per-leg white 0.15 with coronet and pastern only.
--
-- A_Agouti a/a 0.30 -> 0.35, one Q-DESK-682 B step toward the dark-base evidence; the other agouti alleles give up the 5 points
-- in proportion (A/a 0.3342, A/A 0.1486, A/At 0.0743, At/At 0.0093, At/a 0.0836).
--
-- Narrow on purpose: only the keys above are written (jsonb_set), so the seal-brown keys and the Grey removal are never
-- touched. Name-scoped and rerunnable: a second run sets the same values. No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          jsonb_set(
            "breedGeneticProfile",
            '{alleleWeights,E_Extension}',
            '{"e/e":0.15,"E/e":0.48,"E/E":0.37}'::jsonb
          ),
          '{alleleWeights,A_Agouti}',
          '{"a/a":0.35,"A/a":0.3342,"A/A":0.1486,"A/At":0.0743,"At/At":0.0093,"At/a":0.0836}'::jsonb
        ),
        '{alleleWeights,D_Dun}',
        '{"D/nd1":0.02,"D/nd2":0.03,"nd1/nd1":0.098,"nd1/nd2":0.147,"nd2/nd2":0.705}'::jsonb
      ),
      '{markingBias,face}',
      '{"none":0.58,"star":0.26,"strip":0.16}'::jsonb
    ),
    '{markingBias,legsGeneralProbability}',
    '0.15'::jsonb
  ),
  '{markingBias,legSpecificProbabilities}',
  '{"coronet":0.55,"pastern":0.45}'::jsonb
)
WHERE "name" = 'Bosnian Mountain Horse';

COMMIT;
