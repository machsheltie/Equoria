-- Equoria-mnqtd (Q-DESK-682 B). Mazury horse: one five-point step toward chestnut, the direction Dot's batch 01
-- research gives (Andrzejewski 1951 calls chestnut predominant; no shares published). From the Q-DESK-660 default
-- (Bay 50 / Chestnut 25 / Black 15 / Gray 10) to Bay 45 / Chestnut 30 / Black 15 / Gray 10 of the starting horses;
-- nothing else moves. e/e 0.2778 -> 0.3333 (30 / 90 of the non-gray pool), a/a 0.2308 -> 0.25 (15 / 60), and the
-- Seal Brown split stays exact (Q-DESK-672, p = 0.25, q = 0.5): A/A 0.16, A/At 0.08, At/At 0.01, A/a 0.4, At/a 0.1.
-- The derived bay-to-black tendency mean follows the agouti weights (543 -> 544, the generator rule).
-- Data only and idempotent: it sets absolute weights for E_Extension and A_Agouti and that one mean. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN jsonb_set(
      "breedGeneticProfile",
      '{appearanceTendencyMeans,bayBlackDistribution}',
      '{"value": 544, "status": "derived"}'::jsonb
    )
    ELSE "breedGeneticProfile"
  END,
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "E_Extension": {"E/E": 0.2, "E/e": 0.4667, "e/e": 0.3333},
    "A_Agouti": {"a/a": 0.25, "A/a": 0.4, "A/A": 0.16, "A/At": 0.08, "At/At": 0.01, "At/a": 0.1}
  }'::jsonb
)
WHERE "name" = 'Mazury horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
