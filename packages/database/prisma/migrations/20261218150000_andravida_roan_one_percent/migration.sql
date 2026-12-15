-- Equoria-sf6xb (fix round): Andravida roan under owner ruling Q-DESK-691 (2026-12-14): visible roan 1 percent of all horses, provisionally, named by base; Grey stays 20 percent. The 20261214160000 migration set Rn/rn 0.0625, which after the gray overlay shows as 5 percent roan. Gray hides roan, so visible roan is the non-gray share (0.80) times the Rn/rn weight; 0.01 / 0.80 = 0.0125, so Rn_Roan becomes rn/rn 0.9875, Rn/rn 0.0125 (1.0000 percent of all horses). Only the Rn_Roan weights change. Existing horses keep their coats. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights,Rn_Roan}',
  '{"rn/rn":0.9875,"Rn/rn":0.0125}'::jsonb
)
WHERE "name" = 'Andravida'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND "breedGeneticProfile" #> '{alleleWeights,Rn_Roan}' IS DISTINCT FROM '{"rn/rn":0.9875,"Rn/rn":0.0125}'::jsonb;
