-- Equoria-v23qv: Nivernais founders one 5-point step toward Black (Q-DESK-682 B).
-- Evidence: IFCE Percheron stud-book rules 2024, art. 5-1-d (the Nivernais book is part of it since 1966) register French-born foals
-- only if grey or black; 1930 Nivernais book black only (Lizet 1989). E_Extension e/e 0.02 -> 0, E/E 0.78 -> 0.80, E/e stays 0.20;
-- A_Agouti a/a 0.96 -> 0.99, the other five scaled by 0.25. Founder Black 94.08% -> 99.00%. Allowed genotypes, Grey, markings, modifiers,
-- shades and ratings do not move. alleleWeights E_Extension and A_Agouti only; absolute values, name-scoped and rerunnable.
-- No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0,"E/e":0.2,"E/E":0.8},"A_Agouti":{"a/a":0.99,"A/a":0.006,"A/A":0.0016,"A/At":0.0008,"At/At":0.0001,"At/a":0.0015}}'::jsonb
)
WHERE "name" = 'Nivernais'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
