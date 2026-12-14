-- Equoria-0j9ot (Q-DESK-682 B). Nokota horse: one small step toward Black, the Conservancy's characteristic coat
-- (with Blue Roan and Gray). Base colors before roan, gray and the other modifiers go from Bay family 54 / Black 36 /
-- Chestnut 10 to Bay family 49.5 / Black 40.5 / Chestnut 10 of the starting horses: the black pair a/a rises 0.40 -> 0.45
-- (4.5 points, under the five-point cap) and the other Agouti weights keep their old proportions, so the Seal Brown
-- split of the bay family is unchanged. The derived bay-to-black tendency mean follows the Agouti weights (548 -> 549,
-- the generator rule). Data only and idempotent: it sets absolute Agouti weights and that one mean. Existing horses keep
-- their coats. Frame, Tobiano, Gray, Roan and the markings are not touched.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN jsonb_set(
      "breedGeneticProfile",
      '{appearanceTendencyMeans,bayBlackDistribution}',
      '{"value": 549, "status": "derived"}'::jsonb
    )
    ELSE "breedGeneticProfile"
  END,
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "A_Agouti": {"a/a": 0.45, "A/a": 0.2934, "A/A": 0.1173, "A/At": 0.0587, "At/At": 0.0073, "At/a": 0.0733}
  }'::jsonb
)
WHERE "name" = 'Nokota horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
