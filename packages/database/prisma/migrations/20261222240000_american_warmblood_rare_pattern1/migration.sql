-- Equoria-emkrd (Q-DESK-790 A, owner 2026-12-15): American Warmblood founders carry the hidden full-spots gene
-- (Pattern 1) rarely, about as rare as the spotting gene itself. Migration 20261217760000 set it to 0.5, so half of all
-- founders secretly carried it, more than the very rare Leopard the owner authorized (Q-DESK-784 A). It now matches
-- Leopard Complex: PATN1/patn1 0.005 (1 in 200 founders), patn1/patn1 0.995. Data only and idempotent: it sets
-- absolute values for this one locus. Existing horses keep their coats and genotypes.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"PATN1_Pattern1":{"patn1/patn1":0.995,"PATN1/patn1":0.005}}'::jsonb
)
WHERE "name" = 'American Warmblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
