-- Equoria-z5q0t (fix round): Boulonnais roan under owner ruling Q-DESK-688 (2026-12-14): visible roan about 1 percent of all horses, provisionally; Grey stays 65 percent. The 20261214150000 migration set Rn/rn 0.10, which after the gray overlay shows as about 3.5 percent roan. Gray hides roan, so visible roan is the non-gray share (0.35) times the Rn/rn weight; 0.01 / 0.35 = 0.0286, so Rn_Roan becomes rn/rn 0.9714, Rn/rn 0.0286 (1.001 percent of all horses). Only the Rn_Roan weights change. Existing horses keep their coats. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights,Rn_Roan}',
  '{"rn/rn":0.9714,"Rn/rn":0.0286}'::jsonb
)
WHERE "name" = 'Boulonnais'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND "breedGeneticProfile" #> '{alleleWeights,Rn_Roan}' IS DISTINCT FROM '{"rn/rn":0.9714,"Rn/rn":0.0286}'::jsonb;
