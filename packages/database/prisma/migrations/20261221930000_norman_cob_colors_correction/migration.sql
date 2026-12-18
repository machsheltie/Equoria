-- Equoria-cfm2s (Q-DESK-682 B). Norman Cob: progressive Grey and classic Roan take one small step down for every founder.
-- Evidence: the IFCE Cob Normand breeding program (section 4) and ancestry registration (Art. 4) admit Bay and Chestnut
-- shades and the noir pangare coat, with head and leg white; no Grey and no Roan. Direction only, no quoted number, within
-- the 5-point cap: Grey carriers 7% -> 2% (G/g 0.07 -> 0.02, g/g 0.93 -> 0.98, a 5-point step) and Roan carriers 3% -> 0%
-- (Rn/rn 0.03 -> 0, rn/rn 0.97 -> 1, only 3 points exist). Both genotypes stay in the allowed lists, so a carrier already
-- in the game can still pass the gene on. The base colors, markings, modifiers and shade maps stay. Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "G_Gray": {"g/g": 0.98, "G/g": 0.02},
    "Rn_Roan": {"rn/rn": 1, "Rn/rn": 0}
  }'::jsonb
)
WHERE "name" = 'Norman Cob'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
