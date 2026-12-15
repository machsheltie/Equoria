-- Equoria-9f1hr, Q-DESK-701 B. Retain the ordinary cap for inherited markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{markingBias,maxLegsMarkedBySex}',
  '{"male":1,"female":2}'::jsonb
)
WHERE "name" = 'Bardigiano'
  AND "breedGeneticProfile" #> '{markingBias,maxLegsMarkedBySex}'
    IS DISTINCT FROM '{"male":1,"female":2}'::jsonb;
