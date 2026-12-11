-- Equoria-xcqmw: Ardennais (French Trait Ardennais) loses its routine 3% single-cream draw (Dot's color audit,
-- 2026-12-11). The historical SIRE extract supports only a rare exception (about 0.14% Isabelle, Palomino or Creme),
-- so n/Cr drops from 0.03 to 0.002 (a game default; Dot gave no exact rate). Data only; no schema change.
--
-- Scoped to the one breed by name and to the one key alleleWeights.Cr_Cream, so it never overwrites other edits to
-- the profile (such as the Seal Brown allele split). Running it again sets the same value, so it is idempotent.
-- The seed file is backend/data/breeds/Ardennais.txt.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
      "breedGeneticProfile",
      '{alleleWeights,Cr_Cream}',
      '{"n/n": 0.998, "n/Cr": 0.002}'::jsonb
    )
WHERE "name" = 'Ardennais'
  AND jsonb_exists("breedGeneticProfile" -> 'alleleWeights', 'Cr_Cream');

COMMIT;
