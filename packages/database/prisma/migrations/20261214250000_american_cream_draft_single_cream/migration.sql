-- Equoria-2nchm: American Cream Draft carries single Cream (n/Cr) per the breed color audit. Data only;
-- no schema change.
--
-- The ACDHA stallion listings (FGF American Freedom #850, BLC Joker's White Russian #704) report one
-- Cream copy with Champagne, and ASHDA's main book confirms White Russian's ACDHA parentage. The audit
-- names no rate, so n/Cr is a small documented default of 0.02 (owner question queued). Two keys of
-- the breed's profile change: allowedAlleles.Cr_Cream becomes ["n/n","n/Cr"] and
-- alleleWeights.Cr_Cream becomes {"n/n":0.98,"n/Cr":0.02}. No Cr/Cr. Every other key, including the
-- Champagne starter mix and the Sabino 1 flag (both deferred, Q-DESK-680 and Q-DESK-683), is untouched.
-- The change is scoped to this breed's row and guarded by IS DISTINCT FROM, so running it again changes
-- nothing. No horses row is touched; stored horses keep the coat they were born with.
-- The seed file is backend/data/breeds/American Cream Draft.txt.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,Cr_Cream}',
    '["n/n","n/Cr"]'::jsonb,
    true
  ),
  '{alleleWeights,Cr_Cream}',
  '{"n/n":0.98,"n/Cr":0.02}'::jsonb,
  true
)
WHERE "name" = 'American Cream Draft'
  AND "breedGeneticProfile" -> 'allowedAlleles' IS NOT NULL
  AND "breedGeneticProfile" -> 'alleleWeights' IS NOT NULL
  AND (
    "breedGeneticProfile" #> '{allowedAlleles,Cr_Cream}' IS DISTINCT FROM '["n/n","n/Cr"]'::jsonb
    OR "breedGeneticProfile" #> '{alleleWeights,Cr_Cream}' IS DISTINCT FROM '{"n/n":0.98,"n/Cr":0.02}'::jsonb
  );

COMMIT;
