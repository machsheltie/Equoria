-- Equoria-me7mk: Swedish Warmblood carries Silver as a very rare roll, and the silver colors get shade sets. Data only;
-- no schema change.
--
-- Evidence (Dot's color audit, 2026-12-12): Brunberg et al. typed two PMEL Silver heterozygotes among five selected
-- Swedish Warmbloods. Five horses cannot set a breed-wide rate, so, as for other breeds with Silver known from a few
-- registered horses (Q-DESK-681 A), founders carry Silver (Z/n) at about 1 in 200 (0.005), hidden carriers on chestnut
-- counted; Z/Z is not allowed. allowedAlleles Z_Silver ["n/n","Z/n"], alleleWeights n/n 0.995, Z/n 0.005.
--   - shadeBias gains a set for each silver color the breed can now roll (Silver Bay, Silver Black, Silver Buckskin,
--     Silver Seal, Silver Smoky Black), the sets other breeds use for them.
-- No other Swedish Warmblood weight changes (Q-DESK-682 B: at most one 5-point step per colour; Silver moves 0.5 points),
-- so its derived appearance tendency means do not change.
--
-- Existing horses keep their color, shade and portrait: only the breed profile, used for new horses, changes.
-- Guarded: a row that already holds the target is skipped, a row with no profile object is untouched, and a database
-- with no such breed row is left alone (seeding then reads backend/data/breeds/Swedish Warmblood.txt).

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      b."breedGeneticProfile",
      '{allowedAlleles,Z_Silver}',
      '["n/n","Z/n"]'::jsonb
    ),
    '{alleleWeights,Z_Silver}',
    '{"n/n": 0.995, "Z/n": 0.005}'::jsonb
  ),
  '{shadeBias}',
  b."breedGeneticProfile" -> 'shadeBias' || '{"Silver Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5}}'::jsonb
)
WHERE b."name" = 'Swedish Warmblood'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'shadeBias') = 'object'
  AND (
    b."breedGeneticProfile" #> '{allowedAlleles,Z_Silver}' IS DISTINCT FROM '["n/n","Z/n"]'::jsonb
    OR b."breedGeneticProfile" #> '{alleleWeights,Z_Silver}' IS DISTINCT FROM '{"n/n": 0.995, "Z/n": 0.005}'::jsonb
    OR (b."breedGeneticProfile" -> 'shadeBias') @> '{"Silver Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Black":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Buckskin":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Seal":{"light":0.333,"brushed bronze":0.333,"burnished":0.333},"Silver Smoky Black":{"steel":0.5,"rich black":0.5}}'::jsonb IS NOT TRUE
  );
