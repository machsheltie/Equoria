-- Equoria-tx3gr: Hispano-Arabe E_Extension, one 5-point step toward Chestnut (Q-DESK-682 B).
-- Evidence: UEGHa Catalogo de Reproductores Hispano-Arabes 2025, n=188 registered breeding stallions by capa: Tordo 71 (37.8%),
-- Alazan 68 (36.2%), Castano 46 (24.5%), Perla, Negro and Isabela one each. The game showed visible Chestnut at 20.8% of founders
-- (e/e 0.32 with 65% non-grey), so e/e rises 0.32 -> 0.37 and E/E falls 0.26 -> 0.21 (visible Chestnut about 24.05%); never to the
-- catalogue share. E/e 0.42, Grey, Agouti, every other locus, markings, modifiers, shades and ratings do not move.
-- alleleWeights.E_Extension only. Absolute values, name-scoped and rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.37,"E/e":0.42,"E/E":0.21}}'::jsonb
)
WHERE "name" = 'Hispano-Árabe'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
