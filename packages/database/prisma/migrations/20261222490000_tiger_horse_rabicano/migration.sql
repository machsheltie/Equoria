-- Equoria-256aj (Q-DESK-760, Q-DESK-650). Tiger Horse: no pure-breed evidence for white ticking (no Tiger Horse registry page names white ticking as a Tiger Horse trait), so
-- booleanModifiersPrevalence.rabicano goes 0.05 -> 0. Sooty 0.15, flaxen 0.10 and pangare 0.06 stay (ordinary shading is kept, Q-DESK-650).
-- No derived appearanceTendencyMeans changes: rabicano has none. Seed: backend/data/breeds/Tiger Horse.txt. Data only, name-scoped and idempotent
-- (the whole modifier object is set to absolute values). Existing horses keep their coats and genomes: no horses row is touched.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{booleanModifiersPrevalence}',
  '{"sooty": 0.15, "flaxen": 0.1, "pangare": 0.06, "rabicano": 0}'::jsonb
)
WHERE "name" = 'Tiger Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
