-- Equoria-rxu6b (Q-DESK-681 A, Q-DESK-693 precedent). British Warmblood, per Dot's color audit: Tobiano is documented in
-- the studbook's approved stallion list (WH 330 Volatis Defiant, Group II Tobiano) and one WBS-UK graded stallion
-- (Myspires High Profile, Smoky Black Tobiano) carries one copy each of Cream and Tobiano. Each is known only from one
-- or a few registered horses, so each becomes a very rare roll, about 1 in 200 founders: Tobiano one copy (TO/to 0.005)
-- and Cream one copy (n/Cr 0.005). No Splash, Frame, Sabino, double-copy, dilution stack or national percentage is
-- inferred. Smoky Black Tobiano is reachable when both rare rolls meet on a black horse. Data only and idempotent: it
-- sets absolute values for these keys, so it is safe to run again. Existing horses keep their coats.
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
  END || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005},"TO_Tobiano":{"to/to":0.995,"TO/to":0.005}}'::jsonb
)
WHERE "name" = 'British Warmblood'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
