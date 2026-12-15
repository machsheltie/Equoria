-- Equoria-3mnth (Q-DESK-682 B, Q-DESK-760). Indonesian Racing Horse starts with less Grey: Dot's audit found the one real
-- count of the breed itself, 187 runners of the 2019 Jateng Derby with 8 dawuk (a grey look), 4.3%, against our 16%, so Grey
-- moves one fixed 5-point step down, never to the recorded figure. G_Gray g/g 0.84 -> 0.89, G/g 0.14 -> 0.0963, G/G 0.02 ->
-- 0.0137 (Grey 16% -> 11%). Every other key is left as it is. Data only and idempotent: it sets absolute values, so it is
-- safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"G_Gray": {"g/g": 0.89, "G/g": 0.0963, "G/G": 0.0137}}'::jsonb
)
WHERE "name" = 'Indonesian Racing Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
