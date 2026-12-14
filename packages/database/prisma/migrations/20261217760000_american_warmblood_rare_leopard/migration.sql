-- Equoria-emkrd (Q-DESK-784 A, owner 2026-12-14): American Warmblood may have a very rare spotted (Leopard Complex)
-- coat, for registered Appaloosa Sport Horses (AWSSR admits them). Known from a few registered horses, so it is a
-- very rare roll, about 1 in 200 founders (Q-DESK-681 A): one copy only (LP/lp 0.005), never LP/LP. The audit rule
-- needs Pattern 1 and the snowflake/frost multipliers beside any LP allele, so Pattern 1 is allowed one copy at 0.5:
-- it has no effect without LP, so it changes no other horse (the pattern-gene rate is a documented default, Q-DESK-684
-- is Dot's research). Carriers show the Leopard-complex names; their shade sets are added. Camarillo White and all
-- other weights are untouched. Data only and idempotent: it sets absolute values for these keys. Existing horses
-- keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"LP_LeopardComplex":["lp/lp","LP/lp"],"PATN1_Pattern1":["patn1/patn1","PATN1/patn1"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"LP_LeopardComplex":{"lp/lp":0.995,"LP/lp":0.005},"PATN1_Pattern1":{"patn1/patn1":0.5,"PATN1/patn1":0.5}}'::jsonb,
  'advancedMarkingsBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'advancedMarkingsBias') = 'object'
    THEN "breedGeneticProfile" -> 'advancedMarkingsBias'
    ELSE '{}'::jsonb
  END || '{"snowflakeProbabilityMultiplier":1.0,"frostProbabilityMultiplier":1.0}'::jsonb,
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{"Blanket":{"light blanket":0.4,"mottled blanket":0.4,"spotted blanket":0.2},"Leopard":{"light spotted":0.4,"freckled":0.4,"bold spotted":0.2},"Light Snowflake Leopard":{"light snowflake":1.0},"Moderate Snowflake Leopard":{"moderate snowflake":1.0},"Heavy Snowflake Leopard":{"heavy snowflake":1.0},"Light Frost Roan Varnish":{"light frost":1.0},"Moderate Frost Roan Varnish":{"moderate frost":1.0},"Heavy Frost Roan Varnish":{"heavy frost":1.0},"Fewspot Leopard":{"porcelain":0.6,"frosted":0.4},"Snowcap":{"cream":0.4,"porcelain":0.4,"ivory":0.2},"Varnish Roan":{"roan wash":0.4,"peppered":0.4,"faded":0.2}}'::jsonb
)
WHERE "name" = 'American Warmblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
