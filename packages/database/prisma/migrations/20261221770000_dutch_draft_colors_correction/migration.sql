-- Equoria-7bryy (Q-DESK-682 B). Dutch Draft: progressive Grey takes one 5-point step down for every founder.
-- Evidence: the KVTH draft-horse breed standard lists solid Bay, Black and Chestnut, three stable roans and only a
-- RARE Dapple Grey that progresses to white; the game gave 20% of founders a Grey gene. Direction only, no quoted number:
-- Grey carriers 20% -> 15% (G/g 0.17 -> 0.13, G/G 0.03 -> 0.02, g/g 0.80 -> 0.85). Roan, the base colors, markings,
-- shade maps and every other key stay. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"G_Gray":{"g/g":0.85,"G/g":0.13,"G/G":0.02}}'::jsonb
)
WHERE "name" = 'Dutch Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
