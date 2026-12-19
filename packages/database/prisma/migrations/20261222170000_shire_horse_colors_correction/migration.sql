-- Equoria-sa91s (Q-DESK-682 B). Shire horse: Sabino 1 takes one 5-point step down for every founder.
-- Evidence: Brooks and Bailey 2005, Reissmann et al. 2016 and Druml et al. 2018 found no molecular Sabino 1 in the
-- Shires they examined, despite sabino-like white; the game gave 20% of founders one copy. Direction only, no quoted
-- number: SB1/n carriers 20% -> 15% (n/n 0.80 -> 0.85, SB1/n 0.20 -> 0.15). Every other locus, the white markings
-- (blaze, stockings), shade maps and modifiers stay. Data only and idempotent: it sets absolute values, so it is safe
-- to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"SB1_Sabino1":{"n/n":0.85,"SB1/n":0.15}}'::jsonb
)
WHERE "name" = 'Shire horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
