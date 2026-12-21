-- Equoria-ans1c: Percheron, visible Chestnut and classic Roan removed from the founder draw (round 1, Q-DESK-680 A, Q-DESK-760, Q-DESK-682 B).
-- The French SHPF / IFCE Percheron stud-book rules 2024, art. 5-1-d, register French-born foals entered by ancestry only in "une robe grise
-- ou noire", and Annexe 1 (standard) accepts "seul le noir et le gris"; a chestnut or roan coat is not accepted. No purebred French-book
-- chestnut or roan was found, so neither is a colour actively in the pure breed. Chestnut e/e 0.05 -> 0, the freed 5 points go to E/E
-- (0.65 -> 0.70); classic Roan Rn/rn 0.03 -> 0, rn/rn 0.97 -> 1. The hidden e allele stays in carriers (E/e 0.30) and e/e and Rn/rn stay
-- allowed pairs, so existing horses and carrier pairings are still valid. No Bay -> Black step in this round. No visible colour moves
-- 5 points or more (measured, largest White Grey +2.28 on a 1,000,000-roll sample).
-- alleleWeights.E_Extension and alleleWeights.Rn_Roan only: no allowed pair, Agouti, Grey, marking, modifier, shade, rating or
-- temperament moves. Name-scoped and rerunnable. No horses row is touched, so existing horses keep their genes.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights')
    || '{"E_Extension":{"e/e":0,"E/e":0.3,"E/E":0.7},"Rn_Roan":{"rn/rn":1,"Rn/rn":0}}'::jsonb
)
WHERE "name" = 'Percheron'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
