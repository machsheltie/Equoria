-- Equoria-nixgi follow-up. The five-point cap (20261217450000) rounded the Noma horse Agouti pairs to three decimals,
-- which breaks the Seal Brown split ruling (Q-DESK-672: A/A 0.64p, A/At 0.32p, At/At 0.04p of the original A/A share p;
-- A/a 0.8q, At/a 0.2q of the original A/a share q). With p = 0.29 and q = 0.442 the ruled pairs are A/A 0.1856,
-- A/At 0.0928, At/At 0.0116, A/a 0.3536, At/a 0.0884; a/a stays 0.268. Every visible share is unchanged (A/A + A/At + A/a
-- stays 0.632, At/At + At/a stays 0.100). Data only and idempotent: it sets absolute weights for A_Agouti alone.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "A_Agouti": {"a/a": 0.268, "A/a": 0.3536, "A/A": 0.1856, "A/At": 0.0928, "At/At": 0.0116, "At/a": 0.0884}
  }'::jsonb
)
WHERE "name" = 'Noma horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
