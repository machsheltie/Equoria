-- Equoria-doqnk: Mangalarga colors, one 5-point step each toward the ABCCRM studbook table (Almeida et al., 206,428 registered Mangalarga,
-- 2010-18 births: Chestnut 72.7, Tobiano 12.8, Grey 5.7, Grulla/Roan 0.2 percent). Q-DESK-682 B: only in the direction the research shows. Data only.
-- alleleWeights only: Chestnut e/e 0.30 -> 0.35 (E/e 0.42 -> 0.39, E/E 0.28 -> 0.26, carved in proportion); Gray G/g 0.17 -> 0.13 and G/G 0.03 -> 0.02
-- (carriers 20 -> 15 percent); Roan Rn/rn 0.07 -> 0.02; Tobiano TO/to 0.05 -> 0.10. No allowed pair, marking, modifier, shade, rating or temperament moves.
-- Name-scoped and rerunnable. No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  ("breedGeneticProfile" -> 'alleleWeights') || '{"E_Extension":{"e/e":0.35,"E/e":0.39,"E/E":0.26},"G_Gray":{"g/g":0.85,"G/g":0.13,"G/G":0.02},"Rn_Roan":{"rn/rn":0.98,"Rn/rn":0.02},"TO_Tobiano":{"to/to":0.9,"TO/to":0.1}}'::jsonb
)
WHERE "name" = 'Mangalarga'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
