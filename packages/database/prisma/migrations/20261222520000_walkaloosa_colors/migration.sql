-- Equoria-437zc (Q-DESK-680, Q-DESK-682, Q-DESK-760). Walkaloosa: the main studbook's full registration requires visible
-- Appaloosa colour, so LP_LeopardComplex moves one 5-point step (lp/lp 0.10 -> 0.05, LP/lp 0.55 -> 0.60, LP/LP stays 0.35).
-- No pure-breed evidence for white ticking, so rabicano moves one step 0.06 -> 0.01. Sooty 0.15, flaxen 0.10 and pangare
-- 0.06 stay (Q-DESK-650). No derived appearanceTendencyMeans changes: neither input feeds them. Seed:
-- backend/data/breeds/Walkaloosa.txt. Data only, name-scoped and idempotent (absolute values). Existing horses keep their
-- coats and genomes: no horses row is touched.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights,LP_LeopardComplex}',
    '{"lp/lp": 0.05, "LP/lp": 0.6, "LP/LP": 0.35}'::jsonb
  ),
  '{booleanModifiersPrevalence}',
  '{"sooty": 0.15, "flaxen": 0.1, "pangare": 0.06, "rabicano": 0.01}'::jsonb
)
WHERE "name" = 'Walkaloosa'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
