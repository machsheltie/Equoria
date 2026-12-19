-- Equoria-z1ys9 (Q-DESK-680 A, Q-DESK-682 B). Spanish Mustang: the Spanish Mustang Registry characteristics page
-- (spanishmustang.org/characteristics) excludes visible Tobiano, and a breed stands for its home registry, so the Tobiano
-- gene leaves the breed: TO_Tobiano allowedAlleles becomes ["to/to"] and its weight to/to 0.96 -> 1 (TO/to 0.04 -> removed).
-- The 4 points it frees go to one class only, the plain non-Tobiano pattern state (96 -> 100, +4, under the 5-point step cap);
-- no colour, family or other locus gains or loses. Champagne stays out (one breed-labelled horse, studbook unknown: undecided).
-- Seed: backend/data/breeds/Spanish Mustang.txt. Data only, name-scoped and idempotent (absolute values). Existing horses keep
-- their coats: no horses row is touched.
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
WHERE "name" = 'Spanish Mustang'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
