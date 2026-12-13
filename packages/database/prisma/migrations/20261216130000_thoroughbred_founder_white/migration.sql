-- Equoria-6k2jc. Only new Thoroughbred founders lose W3. Retain the
-- inheritance list for viable foals of existing carriers.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- A missing map would pass SQL NULL to jsonb_set and erase unrelated data.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"W_DominantWhite":{"w/w":1}}'::jsonb
)
WHERE "name" = 'Thoroughbred'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND "breedGeneticProfile" #> '{alleleWeights,W_DominantWhite}' IS DISTINCT FROM '{"w/w":1}'::jsonb;
