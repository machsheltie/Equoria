-- Equoria-gfn41 (Q-DESK-682 B). Black Forest Horse: the breeding program and the Baden-Wuerttemberg conservation partnership
-- report a recessive Chestnut base in nearly all active stock, and a 250-horse study of pale-maned Chestnuts found only two
-- one-copy Silver carriers. So Chestnut moves one 5-point step up and Silver carriage one 5-point step down, never to a quoted
-- number. E_Extension e/e 0.80 -> 0.85, the 0.05 taken from the Bay and Black families in proportion (E/e 0.16 -> 0.12,
-- E/E 0.04 -> 0.03); Z_Silver Z/n 0.08 -> 0.03. Agouti, Grey, Dun, markings and every other key are left as they are, so the
-- derived bayBlackDistribution mean does not move. Data only and idempotent: it sets absolute values, so it is safe to run
-- again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"E_Extension": {"e/e": 0.85, "E/e": 0.12, "E/E": 0.03}, "Z_Silver": {"n/n": 0.97, "Z/n": 0.03}}'::jsonb
)
WHERE "name" = 'Black Forest Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
