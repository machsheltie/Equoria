-- Equoria-7r4v7: correct the Abaco Barb's colors per Dot's color audit. Data only; no schema change.
--
-- Owner-requested audit (Dot, 2026-12-11). The Arkwild herd records name Hadar as a Chestnut and two
-- Strawberry Roans, so the "all bases Bay" rule goes: E_Extension now starts e/e 0.06, E/e 0.30 and
-- E/E 0.64, which adds plain Chestnut and, through the existing Rn/rn roan locus, Red Roan. Bay and
-- Bay Roan stay. The records give no frequencies, so the 6 percent chestnut share and the Chestnut
-- shade table (light 0.3, medium 0.4, dark 0.3) are small documented game defaults (an owner question
-- is queued); they are never shown to players. Sabino 1 (the white-pattern stand-in) is untouched.
--
-- Narrow merge, so it is safe after 20261214100000_bay_breeds_carry_seal_brown (Q-DESK-672) on every
-- database: only the E_Extension keys of allowedAlleles and alleleWeights and the one Chestnut
-- shadeBias entry are written. A_Agouti (with At), the Seal Brown shades and the derived
-- bayBlackDistribution are never touched. Existing horses keep their color; only the breed profile,
-- used for new horses, changes. No horses row is touched. The guard skips a row that already holds
-- the target, so running it again changes nothing. The seed file is backend/data/breeds/Abaco Barb.txt.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(jsonb_set(jsonb_set(b."breedGeneticProfile",
  '{allowedAlleles}', COALESCE(b."breedGeneticProfile" -> 'allowedAlleles', '{}'::jsonb) || '{"E_Extension":["e/e","E/e","E/E"]}'::jsonb),
  '{alleleWeights}', COALESCE(b."breedGeneticProfile" -> 'alleleWeights', '{}'::jsonb) || '{"E_Extension":{"e/e":0.06,"E/e":0.3,"E/E":0.64}}'::jsonb),
  '{shadeBias}', COALESCE(b."breedGeneticProfile" -> 'shadeBias', '{}'::jsonb) || '{"Chestnut":{"light":0.3,"medium":0.4,"dark":0.3}}'::jsonb)
WHERE b."name" = 'Abaco Barb'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,E_Extension}' IS DISTINCT FROM '["e/e","E/e","E/E"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,E_Extension}' IS DISTINCT FROM '{"e/e":0.06,"E/e":0.3,"E/E":0.64}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Chestnut}' IS DISTINCT FROM '{"light":0.3,"medium":0.4,"dark":0.3}'::jsonb
  );

COMMIT;
