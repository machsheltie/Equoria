-- Owner ruling q422 (2026-11-30, Stacey): only a combination that would be
-- fatal re-rolls. Two-copy SW1 (MITF) and SW2 (PAX3) horses live, so a breed
-- that admits SW1/n or SW2/n keeps a two-copy foal. Data only; no schema change.
--
-- The allowedAlleles whitelist listed SW1/n and SW2/n but not SW1/SW1 or
-- SW2/SW2, so inheritance replaced a two-copy foal with another pair. This adds
-- "SW1/SW1" after "SW1/n" and "SW2/SW2" after "SW2/n" in
-- allowedAlleles.SW_SplashWhite for the 19 breeds, as in
-- backend/data/breeds/*.txt. They carry no allele weight, so random generation
-- is unchanged; only two carrier parents can give them.
--
-- Each row changes only when its list is exactly the old one, so running it
-- again does nothing and a list edited since is left alone.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{allowedAlleles,SW_SplashWhite}',
  '["n/n", "SW1/n", "SW1/SW1"]'::jsonb
)
WHERE b."name" IN (
    'Aegidienberger', 'American Quarter Horse', 'American Saddlebred',
    'Appaloosa', 'Banker horse', 'Falabella', 'Finnhorse', 'Icelandic horse',
    'Morgan USA', 'Mustang', 'National Show Horse', 'Paint Horse', 'Racking',
    'Spanish Mustang', 'Spotted Saddle horse', 'Tennessee Walking Horse'
  )
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND b."breedGeneticProfile" #> '{allowedAlleles,SW_SplashWhite}' = '["n/n", "SW1/n"]'::jsonb;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{allowedAlleles,SW_SplashWhite}',
  '["n/n", "SW1/n", "SW1/SW1", "SW2/n", "SW2/SW2"]'::jsonb
)
WHERE b."name" IN ('American Indian Horse', 'American Paint Horse', 'American Warmblood')
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND b."breedGeneticProfile" #> '{allowedAlleles,SW_SplashWhite}' = '["n/n", "SW1/n", "SW2/n"]'::jsonb;

COMMIT;
