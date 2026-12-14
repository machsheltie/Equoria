-- Equoria-rviel: Brumbies carry silver, called Taffy in Australia, as a very rare roll, and the silver colors get
-- shade sets. Data only; no schema change.
--
-- Owner ruling 2026-12-14 (Q-DESK-762 B; Dot's color audit documents Taffy but gives no rate): founders carry silver
-- (Z/n) at about 1 in 500 (0.002), hidden carriers on chestnut counted (the weight applies whatever the base); Z/Z is
-- not allowed. allowedAlleles Z_Silver ["n/n","Z/n"], alleleWeights n/n 0.998, Z/n 0.002.
--   - shadeBias gains a set for each silver color the breed can now roll, the sets other breeds use (Silver Bay,
--     Silver Black, Silver Buckskin and Silver Grulla; the Saddlebred's sets for Silver Seal, Silver Smoky Black,
--     Silver Perlino and Silver Smoky Cream).
-- No other Brumby weight changes, so its derived appearance tendency means do not change.
--
-- Existing horses keep their color, shade and portrait: only the breed profile, used for new horses, changes.
-- Guarded: a row that already holds the target is skipped, a row with no profile object is untouched, and a database
-- with no such breed row is left alone (seeding then reads backend/data/breeds/Brumby.txt).

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      b."breedGeneticProfile",
      '{allowedAlleles,Z_Silver}',
      '["n/n","Z/n"]'::jsonb
    ),
    '{alleleWeights,Z_Silver}',
    '{"n/n": 0.998, "Z/n": 0.002}'::jsonb
  ),
  '{shadeBias}',
  b."breedGeneticProfile" -> 'shadeBias' || '{"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Silver Buckskin":{"frosted":0.3,"golden":0.4,"burnished":0.3},"Silver Grulla":{"icy":0.3,"gunmetal":0.4,"shadow":0.3},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5},"Silver Perlino":{"cream":0.5,"peachy":0.5},"Silver Smoky Cream":{"light cream":0.5,"dark cream":0.5}}'::jsonb
)
WHERE b."name" = 'Brumby'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,Z_Silver}' IS DISTINCT FROM '["n/n","Z/n"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,Z_Silver}' IS DISTINCT FROM '{"n/n": 0.998, "Z/n": 0.002}'::jsonb
    OR (b."breedGeneticProfile" -> 'shadeBias') @> '{"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Silver Buckskin":{"frosted":0.3,"golden":0.4,"burnished":0.3},"Silver Grulla":{"icy":0.3,"gunmetal":0.4,"shadow":0.3},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5},"Silver Perlino":{"cream":0.5,"peachy":0.5},"Silver Smoky Cream":{"light cream":0.5,"dark cream":0.5}}'::jsonb IS NOT TRUE
  );
