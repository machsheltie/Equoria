-- Equoria-tta91 (Q-DESK-675 under Q-DESK-682 B). Alter Real starts a little more Bay: two percentage points move toward
-- Bay, one from Grey and one from Black, and Chestnut stays. Grey 12% -> 11% (g/g 0.890, G/g 0.097, G/G 0.013). Black
-- 8.4% -> 7.4%: A_Agouti a/a 0.10 -> 0.087, the 0.013 going to the A family, split by the seal brown ruling's fractions
-- (Q-DESK-672: A/A 0.64, A/At 0.32, At/At 0.04 of the A total 0.493): A/A 0.3072 -> 0.31552, A/At 0.1536 -> 0.15776,
-- At/At 0.0192 -> 0.01972. A/a and At/a stay. The derived bayBlackDistribution mean follows the new weights by the
-- generator's rule, 535 -> 534, only while its status is "derived". Extension, markings and every other key are left as
-- they are. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = (
  SELECT CASE
    -- A derived mean follows the weights; an override or unknown mean, or a missing block, is left as it is.
    WHEN s.p #>> '{appearanceTendencyMeans,bayBlackDistribution,status}' = 'derived'
      THEN jsonb_set(s.p, '{appearanceTendencyMeans,bayBlackDistribution,value}', '534'::jsonb)
    ELSE s.p
  END
  FROM (
    SELECT jsonb_set(
      "breedGeneticProfile",
      '{alleleWeights}',
      -- Optional keys: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
      (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
        THEN "breedGeneticProfile" -> 'alleleWeights'
        ELSE '{}'::jsonb
      END) || jsonb_build_object(
        'G_Gray', '{"g/g": 0.89, "G/g": 0.097, "G/G": 0.013}'::jsonb,
        'A_Agouti', (CASE WHEN jsonb_typeof("breedGeneticProfile" #> '{alleleWeights,A_Agouti}') = 'object'
          THEN "breedGeneticProfile" #> '{alleleWeights,A_Agouti}'
          ELSE '{}'::jsonb
        END) || '{"a/a": 0.087, "A/A": 0.31552, "A/At": 0.15776, "At/At": 0.01972}'::jsonb
      )
    ) AS p
  ) AS s
)
WHERE "name" = 'Alter Real'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
