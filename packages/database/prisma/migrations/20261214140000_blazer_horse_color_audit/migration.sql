-- Equoria-3hsla: correct the Blazer horse's colors per Dot's color audit. Data only; no schema change.
--
-- Owner-requested audit (Dot, 2026-12-11). Adds Bay, Blue and Red Roan (Rn/rn, 3 percent of starting
-- horses) and Silver (Z/n, 4 percent, visible on non-chestnut bases only, so never on a genetically
-- chestnut horse) to the starting palette. Gray stays excluded. Odds are game estimates, never shown
-- to players. Seal Brown is handled by Equoria-2raf5; the foal-inheritance question is queued as Q-DESK-680.
--
-- Narrow merge, so it is safe after 20261214100000_bay_breeds_carry_seal_brown (Q-DESK-672) on every
-- database: only the Rn_Roan and Z_Silver keys of allowedAlleles and alleleWeights, and the six new
-- shadeBias entries, are written. A_Agouti (with At), the Seal Brown shades and the derived
-- bayBlackDistribution are never touched, so they stay as the seal-brown migration left them
-- (and as the seed file reads).
-- Existing horses keep their color; only the breed profile, used for new horses, changes. No horses row
-- is touched. The guard skips a row that already holds the target, so running it again changes nothing.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(jsonb_set(jsonb_set(b."breedGeneticProfile",
  '{allowedAlleles}', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || '{"Z_Silver":["n/n","Z/n"],"Rn_Roan":["rn/rn","Rn/rn"]}'::jsonb),
  '{alleleWeights}', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || '{"Z_Silver":{"n/n":0.96,"Z/n":0.04},"Rn_Roan":{"rn/rn":0.97,"Rn/rn":0.03}}'::jsonb),
  '{shadeBias}', COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) || '{"Silver Grulla":{"icy":0.3,"gunmetal":0.4,"shadow":0.3},"Silver Buckskin":{"frosted":0.3,"golden":0.4,"burnished":0.3},"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}}'::jsonb)
WHERE b."name" = 'Blazer horse'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,Z_Silver}' IS DISTINCT FROM '["n/n","Z/n"]'::jsonb
    OR b."breedGeneticProfile" #> '{allowedAlleles,Rn_Roan}' IS DISTINCT FROM '["rn/rn","Rn/rn"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,Z_Silver}' IS DISTINCT FROM '{"n/n":0.96,"Z/n":0.04}'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,Rn_Roan}' IS DISTINCT FROM '{"rn/rn":0.97,"Rn/rn":0.03}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Blue Roan}' IS DISTINCT FROM '{"steel":0.4,"cool grey":0.4,"charcoal":0.2}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Red Roan}' IS DISTINCT FROM '{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Silver Grulla}' IS DISTINCT FROM '{"icy":0.3,"gunmetal":0.4,"shadow":0.3}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Silver Buckskin}' IS DISTINCT FROM '{"frosted":0.3,"golden":0.4,"burnished":0.3}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Silver Bay}' IS DISTINCT FROM '{"light":0.3,"brushed bronze":0.4,"burnished":0.3}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Silver Black}' IS DISTINCT FROM '{"steel":0.5,"rich black":0.5}'::jsonb
  );

COMMIT;
