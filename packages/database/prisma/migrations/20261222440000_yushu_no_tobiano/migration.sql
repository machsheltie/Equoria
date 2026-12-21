-- Equoria-0l4mw (Q-DESK-684). Yushu Horse: the Gejihua small spots are untyped (XJAU breed page, Yushu horse: small spots on every
-- colour, no gene named), so the Tobiano the breed carried was only a stand-in pattern and no stand-in is used until the gene is known.
-- TO_Tobiano allowedAlleles becomes ["to/to"] and its weight to/to 0.96 -> 1 (TO/to 0.04 -> removed). The 4 points it frees go to one
-- class only, the plain non-Tobiano pattern state; no colour, family or other locus gains or loses. Grey, Dun (D/nd2) and Cream are kept.
-- Seed: backend/data/breeds/Yushu Horse.txt. Data only, name-scoped and idempotent (absolute values). Existing horses keep their
-- coats and genomes: no horses row is touched.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles}',
    -- Optional keys: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
      THEN "breedGeneticProfile" -> 'allowedAlleles'
      ELSE '{}'::jsonb
    END) || '{"TO_Tobiano": ["to/to"]}'::jsonb
  ),
  '{alleleWeights}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"TO_Tobiano": {"to/to": 1}}'::jsonb
)
WHERE "name" = 'Yushu Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
