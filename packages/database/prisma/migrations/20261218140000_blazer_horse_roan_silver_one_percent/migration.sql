-- Equoria-3hsla (fix round 1, owner ruling Q-DESK-687): Blazer horse roan and silver at the ruled founder rates. Roan Rn/rn 0.03 -> 0.01 (about 1 percent of starting horses); Silver Z/n 0.04 -> 0.015, so Silver shown on non-chestnut bases (68 percent of horses) is about 1 percent of all horses. Silver may still ride on a chestnut horse as a hidden carrier that shows nothing. Gray stays out. Only alleleWeights Rn_Roan and Z_Silver are written; existing horses keep their coats and genotypes. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,Rn_Roan}',
    '{"rn/rn":0.99,"Rn/rn":0.01}'::jsonb
  ),
  '{alleleWeights,Z_Silver}',
  '{"n/n":0.985,"Z/n":0.015}'::jsonb
)
WHERE "name" = 'Blazer horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
