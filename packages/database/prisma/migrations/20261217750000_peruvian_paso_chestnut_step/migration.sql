-- Equoria-ybnd1 (Q-DESK-682 B). Peruvian Paso starts a little more Chestnut: the home studbook (ANCPCPP, 39,354
-- coat-recorded entries) shows visible Chestnut rising from about 25-30% of 1970s registrations to nearly 75% by 2020,
-- so Chestnut moves one 5-point step up, never to a quoted number. E_Extension e/e 0.30 -> 0.35; the 0.05 comes from the
-- Bay and Black families (E/e 0.42 -> 0.39, E/E 0.28 -> 0.26, in proportion). Agouti, Cream, Dun, Grey, Roan, markings and every
-- other key are left as they are, so the derived bayBlackDistribution mean does not move. Data only and idempotent: it
-- sets an absolute value, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"E_Extension": {"e/e": 0.35, "E/e": 0.39, "E/E": 0.26}}'::jsonb
)
WHERE "name" = 'Peruvian Paso'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
