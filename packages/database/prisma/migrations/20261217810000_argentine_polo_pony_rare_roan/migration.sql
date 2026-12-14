-- Equoria-p7xtq (Q-DESK-747, Q-DESK-681 A). Argentine Polo Pony, per Dot's color audit: the breed association's
-- catalogue (AACCP, Remate 36, p. 49) names ROOSMO NEVADITA, SBA P 045090, as rosillo, and the Universidad Nacional de
-- Rio Cuarto coat guide defines rosillo as roan (the Rn locus, present from birth, unlike progressive gray). The gene is
-- known and only one registered horse is documented, so one-copy roan becomes a very rare roll, about 1 in 200
-- founders (Rn/rn 0.005). No double copy and no other color, pattern or white-marking change. Data only and idempotent:
-- it sets absolute values for these keys, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Rn_Roan":["rn/rn","Rn/rn"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Rn_Roan":{"rn/rn":0.995,"Rn/rn":0.005}}'::jsonb
)
WHERE "name" = 'Argentine Polo Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
