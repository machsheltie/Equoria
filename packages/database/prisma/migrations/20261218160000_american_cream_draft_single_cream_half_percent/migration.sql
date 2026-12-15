-- Equoria-2nchm (fix round 1): American Cream Draft single Cream under owner ruling Q-DESK-693 (2026-12-14): about 0.5 percent single Cream carriers, no double Cream founders. The 20261214250000 migration set n/Cr to a documented default of 0.02. Only alleleWeights.Cr_Cream changes: n/n 0.995, n/Cr 0.005. allowedAlleles.Cr_Cream stays ["n/n","n/Cr"] (no Cr/Cr). Existing horses keep their coats. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights,Cr_Cream}',
  '{"n/n":0.995,"n/Cr":0.005}'::jsonb
)
WHERE "name" = 'American Cream Draft'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND "breedGeneticProfile" #> '{alleleWeights,Cr_Cream}' IS DISTINCT FROM '{"n/n":0.995,"n/Cr":0.005}'::jsonb;
