-- Equoria-lpctq: Sarcidano horse, Dot's color audit and Q-DESK-682 B (one 5-point step per color, never a quoted number).
-- Data only; no schema change. Seed: backend/data/breeds/Sarcidano horse.txt.
--
-- Typed genotypes (Mura 2024, n=90: Chestnut 58, Black 28, Bay 4; Cosso 2022, n=70: Chestnut 47, Black 19, Bay 4) put Black far
-- above and the Bay family far below our shares, so Black rises one step and the Bay family gives it up. A_Agouti a/a 0.35 ->
-- 0.461111 (A/a 0.298462, A/A 0.10612, A/At 0.05306, At/At 0.006632, At/a 0.074615): Black 15.75 -> 20.75 percent before Grey
-- (0.45 x 0.461111), Bay family 29.25 -> 24.25, Chestnut stays 55 and the Seal Brown split of Q-DESK-672 is kept.
-- The derived bayBlackDistribution mean follows the new weights by the rule of generate-appearance-tendency-means.mjs, 547 -> 550,
-- only while its status is "derived" (an override or a missing block is left as it is).
-- Narrow on purpose: only these keys are written (jsonb_set). Name-scoped and rerunnable: a second run sets the same values.
-- No horses row is touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = (
  SELECT CASE
    WHEN s.p #>> '{appearanceTendencyMeans,bayBlackDistribution,status}' = 'derived'
      THEN jsonb_set(s.p, '{appearanceTendencyMeans,bayBlackDistribution,value}', '550'::jsonb)
    ELSE s.p
  END
  FROM (
    SELECT jsonb_set(
      "breedGeneticProfile",
      '{alleleWeights,A_Agouti}',
      '{"a/a":0.461111,"A/a":0.298462,"A/A":0.10612,"A/At":0.05306,"At/At":0.006632,"At/a":0.074615}'::jsonb
    ) AS p
  ) AS s
)
WHERE "name" = 'Sarcidano horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
