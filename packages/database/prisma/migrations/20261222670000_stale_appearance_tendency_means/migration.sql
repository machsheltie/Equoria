-- Equoria-r9xfn: 27 breeds kept old hidden appearance-tendency means after a later color edit moved the Agouti weights
-- or shading odds they are derived from (American Shetland Pony and American Walking Pony had a wrong flaxen mean since they were
-- added). Each listed mean is set to the value the rule in backend/scripts/generate-appearance-tendency-means.mjs gives today, the
-- same as backend/data/breeds/*.txt. Data only and idempotent: it sets absolute values for these keys and skips rows that already
-- hold them. A profile without an "appearanceTendencyMeans" object is left alone. No horses row is touched.
UPDATE "breeds" AS b
SET "breedGeneticProfile" = jsonb_set(
  b."breedGeneticProfile",
  '{appearanceTendencyMeans}',
  (b."breedGeneticProfile" -> 'appearanceTendencyMeans') || v.means
)
FROM (VALUES
  ('Abaga', '{"bayBlackDistribution":{"value":800,"status":"derived"},"sooty":{"value":0,"status":"derived"},"pangare":{"value":0,"status":"derived"},"flaxen":{"value":0,"status":"derived"}}'::jsonb),
  ('American Shetland Pony', '{"flaxen":{"value":372,"status":"derived"}}'::jsonb),
  ('American Walking Pony', '{"flaxen":{"value":372,"status":"derived"}}'::jsonb),
  ('Bosnian Mountain Horse', '{"bayBlackDistribution":{"value":546,"status":"derived"}}'::jsonb),
  ('Camargue horse', '{"bayBlackDistribution":{"value":559,"status":"derived"}}'::jsonb),
  ('Estonian Draft', '{"bayBlackDistribution":{"value":541,"status":"derived"}}'::jsonb),
  ('French Trotter', '{"bayBlackDistribution":{"value":543,"status":"derived"}}'::jsonb),
  ('Iomud', '{"bayBlackDistribution":{"value":545,"status":"derived"}}'::jsonb),
  ('Kabarda (Kabardin)', '{"bayBlackDistribution":{"value":547,"status":"derived"}}'::jsonb),
  ('Kalmyk horse', '{"bayBlackDistribution":{"value":543,"status":"derived"}}'::jsonb),
  ('Karachai horse', '{"bayBlackDistribution":{"value":549,"status":"derived"}}'::jsonb),
  ('Kiso horse', '{"bayBlackDistribution":{"value":533,"status":"derived"}}'::jsonb),
  ('Kladruber', '{"bayBlackDistribution":{"value":556,"status":"derived"}}'::jsonb),
  ('Medimurje', '{"bayBlackDistribution":{"value":547,"status":"derived"}}'::jsonb),
  ('Neapolitan horse', '{"bayBlackDistribution":{"value":549,"status":"derived"}}'::jsonb),
  ('Noma horse', '{"bayBlackDistribution":{"value":544,"status":"derived"}}'::jsonb),
  ('Novoalexandrian Draft', '{"bayBlackDistribution":{"value":543,"status":"derived"}}'::jsonb),
  ('Percheron', '{"bayBlackDistribution":{"value":553,"status":"derived"}}'::jsonb),
  ('Russian Don', '{"bayBlackDistribution":{"value":543,"status":"derived"}}'::jsonb),
  ('Russian Heavy Draft', '{"bayBlackDistribution":{"value":542,"status":"derived"}}'::jsonb),
  ('Sardinian Anglo-Arab', '{"bayBlackDistribution":{"value":539,"status":"derived"}}'::jsonb),
  ('Silesian horse', '{"bayBlackDistribution":{"value":541,"status":"derived"}}'::jsonb),
  ('Swiss Warmblood', '{"bayBlackDistribution":{"value":540,"status":"derived"}}'::jsonb),
  ('Tokara horse', '{"bayBlackDistribution":{"value":549,"status":"derived"}}'::jsonb),
  ('Tolfetano', '{"bayBlackDistribution":{"value":546,"status":"derived"}}'::jsonb),
  ('Tushetian horse', '{"bayBlackDistribution":{"value":543,"status":"derived"}}'::jsonb),
  ('Uzunyayla', '{"bayBlackDistribution":{"value":551,"status":"derived"}}'::jsonb)
) AS v(name, means)
WHERE b."name" = v.name
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND jsonb_typeof(b."breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
  AND NOT (b."breedGeneticProfile" -> 'appearanceTendencyMeans') @> v.means;
