-- Codex round 1214a, finding 1: make the Part-Arabian row equal its seed file. Data only; no schema change.
--
-- 20261214430000_part_arabian_breed already ran on databases, so it is never edited. It stored the
-- A_Agouti genotype weights rounded to two places (a/a 0.21, A/a 0.32, At/a 0.08); the seed file
-- backend/data/breeds/Part-Arabian.txt (one breed data set, owner ruling 2026-10-22) holds
-- a/a 0.2135, A/a 0.3172, At/a 0.0793. Every other key of the migrated profile already equals the
-- seed (checked key by key against the seed, and by replaying the insert migration).
--
-- Only the key alleleWeights.A_Agouti of the Part-Arabian profile is replaced; every other key is
-- left as it is, so a hand-edited row keeps its edits. A row that already holds the seed weights
-- is skipped, so running it again changes nothing; a database with no Part-Arabian row is
-- untouched.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{alleleWeights,A_Agouti}',
  '{"a/a":0.2135,"A/a":0.3172,"A/A":0.2496,"A/At":0.1248,"At/At":0.0156,"At/a":0.0793}'::jsonb
)
WHERE b."name" = 'Part-Arabian'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND b."breedGeneticProfile" #> '{alleleWeights,A_Agouti}'
    IS DISTINCT FROM '{"a/a":0.2135,"A/a":0.3172,"A/A":0.2496,"A/At":0.1248,"At/At":0.0156,"At/a":0.0793}'::jsonb;

COMMIT;
