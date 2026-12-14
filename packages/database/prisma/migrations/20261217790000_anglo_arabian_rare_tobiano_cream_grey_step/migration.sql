-- Equoria-bjt1q (Q-DESK-681 A, Q-DESK-682 B, Q-DESK-786 B). Anglo-Arabian corrections from Dot's color audit.
-- Tobiano: a tested one-copy Tobiano main-book Anglo-Arabian (ANAA 2026 directory, Viconte des Neiges) and a registered
-- family study (Gossett et al. 2025) show the gene in registered horses, so TO/to becomes a very rare founder roll,
-- about 1 in 200 (0.005). Single Cream: the same study shows red-base single-Cream registered offspring, so n/Cr becomes
-- a very rare founder roll, about 1 in 200 (0.005). Both are occurrences, not frequencies. Grey: Equisearch's IFCE count
-- (42,233 entries) shows far fewer Grey than the 38% seed, so Grey moves ONE 5-point step down, never to a quoted number
-- (G/g 0.30 -> 0.26, G/G 0.08 -> 0.07, g/g 0.62 -> 0.67). No Roan, white-marking, Dun, other-gene or shade change. Data
-- only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":["n/n","n/Cr"],"TO_Tobiano":["to/to","TO/to"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"TO_Tobiano":{"to/to":0.995,"TO/to":0.005},"G_Gray":{"g/g":0.67,"G/g":0.26,"G/G":0.07}}'::jsonb
)
WHERE "name" = 'Anglo-Arabian'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
