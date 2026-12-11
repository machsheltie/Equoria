-- Equoria-euu1q: correct the Auvergne's founder colors per the owner-requested breed color audit.
-- Data only; no schema change. Runs after 20261214100000_bay_breeds_carry_seal_brown (Q-DESK-672).
--
-- Old: starting horses rolled Bay 91.18%, Black 5.82%, Chestnut 3%.
-- New: every starting horse is bay-family (the registry takes Bay for new ancestry). The e and a
-- alleles stay in the breed as carriers: E/e and A/a founders remain, only the visible Black
-- (a/a) and Chestnut (e/e) pairs are dropped from the starting pool.
--   E_Extension: E/e 0.38, E/E 0.62
--   A_Agouti: the Bay-only A/A 0.53 and A/a 0.47 with the seal brown split of Q-DESK-672 applied
--   (20% of each A copy to At): A/A 0.3392, A/At 0.1696, At/At 0.0212, A/a 0.376, At/a 0.094.
-- The Bay shades (light 0.2 / standard 0.4 / dark 0.4) and markings are untouched. shadeBias
-- "Seal Brown" (seven shades at 0.143) is added only where the row has none. The Auvergne's
-- bayBlackDistribution is an "unknown" mean (generator override) and is left alone.
--
-- Only these keys of breeds."breedGeneticProfile" for Auvergne change, to match
-- backend/data/breeds/Auvergne.txt; every other key is left as it is. Existing horses keep their
-- color. A row that already holds the target is skipped, so running it again changes nothing; a
-- database with no Auvergne row is untouched.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(b."breedGeneticProfile", '{allowedAlleles,E_Extension}', '["E/e","E/E"]'::jsonb),
        '{allowedAlleles,A_Agouti}', '["A/a","A/A","A/At","At/At","At/a"]'::jsonb),
      '{alleleWeights,E_Extension}', '{"E/e":0.38,"E/E":0.62}'::jsonb),
    '{alleleWeights,A_Agouti}', '{"A/a":0.376,"A/A":0.3392,"A/At":0.1696,"At/At":0.0212,"At/a":0.094}'::jsonb),
  '{shadeBias,Seal Brown}',
  COALESCE(
    b."breedGeneticProfile" #> '{shadeBias,Seal Brown}',
    '{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143}'::jsonb
  )
)
WHERE b."name" = 'Auvergne'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,E_Extension}' IS DISTINCT FROM '["E/e","E/E"]'::jsonb
    OR b."breedGeneticProfile" #> '{allowedAlleles,A_Agouti}' IS DISTINCT FROM '["A/a","A/A","A/At","At/At","At/a"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,E_Extension}' IS DISTINCT FROM '{"E/e":0.38,"E/E":0.62}'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,A_Agouti}' IS DISTINCT FROM '{"A/a":0.376,"A/A":0.3392,"A/At":0.1696,"At/At":0.0212,"At/a":0.094}'::jsonb
    OR b."breedGeneticProfile" #> '{shadeBias,Seal Brown}' IS NULL
  );

COMMIT;
