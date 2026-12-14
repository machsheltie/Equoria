-- Equoria-bpvad (Q-DESK-682 B). Correct the Bhutia Horse founder colors per Dot's color audit in one small step toward
-- Bay: the Black share of the breed's starting horses falls and the Bay share rises by the same amount, and no genotype
-- weight moves more than 5 points (a/a 0.30 -> 0.25; the Bay genotypes keep their proportions, 0.70 -> 0.75). Grey,
-- Chestnut, white markings and every other key are left as they are. The derived bay-to-black tendency mean follows the
-- agouti weights (544 -> 543). Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN jsonb_set(
      "breedGeneticProfile",
      '{appearanceTendencyMeans,bayBlackDistribution}',
      '{"value": 543, "status": "derived"}'::jsonb
    )
    ELSE "breedGeneticProfile"
  END,
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "A_Agouti": {"a/a": 0.25, "A/a": 0.36, "A/A": 0.192, "A/At": 0.096, "At/At": 0.012, "At/a": 0.09}
  }'::jsonb
)
WHERE "name" = 'Bhutia Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
