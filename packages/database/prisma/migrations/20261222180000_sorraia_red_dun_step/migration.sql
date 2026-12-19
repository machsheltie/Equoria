-- Equoria-ze3fx: Sorraia, visible Red Dun removed from the founder draw (one 5-point step, Q-DESK-682 B).
-- The Portuguese origin standard, the pedigree study and the 40 historic stallions of the Kjollerstrom dissertation (chapter 2) are all
-- mouse, dark mouse or yellow Dun; none is Red Dun. Chestnut e/e 0.05 -> 0, and the freed 5 points go to E/E (0.6 -> 0.65), so the
-- Dun-on-black and Dun-on-bay colours each rise by less than 5 points (Grulla 52.25 -> 55, Bay Dun 34.96 -> 36.8, Seal Dun 7.79 -> 8.2).
-- The e allele stays hidden in carriers (E/e 0.35) and e/e stays an allowed pair, so a carrier pairing can still breed a Red Dun foal.
-- alleleWeights.E_Extension only: no allowed pair, Dun, Agouti, marking, modifier, shade, rating or temperament moves.
-- Name-scoped and rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0,"E/e":0.35,"E/E":0.65}}'::jsonb
)
WHERE "name" = 'Sorraia'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
