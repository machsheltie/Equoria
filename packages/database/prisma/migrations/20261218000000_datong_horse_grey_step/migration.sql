-- Equoria-3qddn (Q-DESK-682 B). Datong horse: Dot's color audit (Gao et al. 2015, Table 1: 8 one-copy and 1 two-copy Grey
-- animal in 28 sampled Datong horses) shows Grey too rare in the starting palette (10 percent) and two-copy Grey missing
-- from it. One fixed 5-point step in the research's direction, never to the sampled 9 of 28: Grey carriers 10 -> 15 percent
-- (g/g 0.90 -> 0.85, G/g 0.10 -> 0.13, new G/G 0.02), and G/G becomes a listed Grey genotype. The Leopard Complex and
-- Pattern-1 weights (3 percent each) have no provenance, so they stay as they are, recorded as unverified. Every other key
-- is left as it is. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep
-- their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional keys: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"G_Gray": {"g/g": 0.85, "G/g": 0.13, "G/G": 0.02}}'::jsonb
  ),
  '{allowedAlleles}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END) || '{"G_Gray": ["g/g", "G/g", "G/G"]}'::jsonb
)
WHERE "name" = 'Datong horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
