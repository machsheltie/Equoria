-- Equoria-widr9 (Q-DESK-760, Q-DESK-682 B): Nonius colours. Seed: backend/data/breeds/Nonius.txt.
-- The Mezohegyes stud lists the breed in fekete (black), pej (bay) and sotetpej (dark bay) only; the standard and the Hungarian
-- encyclopaedia name the same three and leave Chestnut out, and no pure-breed source names a Chestnut horse or gives a count.
-- E_Extension e/e 0.02 -> 0 (2 points is under one 5-point step, so 0 is one step) and E/E 0.73 -> 0.75; E/e 0.25 stays and e/e
-- stays an allowed pair, so two red carriers can still foal a Chestnut. No Pangare, Rabicano or Flaxen evidence exists for the
-- breed either, so those three modifier prevalences go 0.05, 0.04 and 0.04 -> 0 (the Q-DESK-646 and Q-DESK-650 precedents: no
-- coat modifier without pure-breed evidence); Sooty 0.18 stays. The derived appearanceTendencyMeans for Pangare (336) and
-- Flaxen (325) become 0 by the stored conversion rule (generate-appearance-tendency-means.mjs); bayBlackDistribution 554 and
-- Sooty 408 do not move, because the Agouti weights and the Sooty prevalence do not.
-- Only those keys are written (jsonb merge). Data only, name-scoped and rerunnable: it sets absolute values.
-- No horses row is touched, so existing horses keep their coats.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{alleleWeights,E_Extension}',
      '{"e/e":0,"E/e":0.25,"E/E":0.75}'::jsonb
    ),
    '{booleanModifiersPrevalence}',
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
      THEN "breedGeneticProfile" -> 'booleanModifiersPrevalence'
      ELSE '{}'::jsonb
    END) || '{"flaxen":0,"pangare":0,"rabicano":0}'::jsonb
  ),
  '{appearanceTendencyMeans}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
    THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
    ELSE '{}'::jsonb
  END) || '{"pangare":{"value":0,"status":"derived"},"flaxen":{"value":0,"status":"derived"}}'::jsonb
)
WHERE "name" = 'Nonius'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';

COMMIT;
