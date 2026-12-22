-- Equoria-5exib: Venezuelan Criollo horse (Q-DESK-681, Q-DESK-760). Data only; no schema change.
-- Seed: backend/data/breeds/Venezuelan Criollo horse.txt.
--
-- One Cream copy on about 1 in 200 starting horses (one palomino among 50 randomly chosen Apure Criollo geldings,
-- Canelon, Paez and Rojas 2004; by appearance, not a DNA test): Cr_Cream n/n 1 -> 0.995, n/Cr 0.005, allowed n/n and
-- n/Cr, no Cr/Cr founders. Rabicano 0.05 -> 0 (no pure-breed evidence). Shade tables for the new cream and
-- dun-with-cream coats. Only these keys are written. Name-scoped and rerunnable: a second run sets the same values.
-- No horses row is touched, so existing horses keep their genes and coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{allowedAlleles,Cr_Cream}',
        '["n/n","n/Cr"]'::jsonb
      ),
      '{alleleWeights,Cr_Cream}',
      '{"n/n":0.995,"n/Cr":0.005}'::jsonb
    ),
    '{booleanModifiersPrevalence,rabicano}',
    '0'::jsonb
  ),
  '{shadeBias}',
  ("breedGeneticProfile" -> 'shadeBias') || '{
    "Palomino": {"classic": 0.167, "golden": 0.167, "light": 0.167, "dark": 0.167, "chocolate": 0.167, "isabella": 0.167},
    "Buckskin": {"standard": 0.25, "golden": 0.25, "cream": 0.25, "copper": 0.25},
    "Smoky Black": {"standard": 1},
    "Dunalino": {"standard": 1},
    "Dunskin": {"standard": 1},
    "Smoky Grulla": {"standard": 1},
    "Seal Brown Dunskin": {"standard": 1}
  }'::jsonb
)
WHERE "name" = 'Venezuelan Criollo horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object';

COMMIT;
