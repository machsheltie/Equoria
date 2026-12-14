-- Equoria-h25uq (Q-DESK-646 B): Abaga white markings and coat modifiers match the real breed.
-- Data only; no schema change. Existing horses keep their markings and modifiers.
--
-- Owner ruling (Q-DESK-646 B):
--   - Face markings: small stars only (none 0.645, star 0.355), no strip/blaze/snip.
--   - Leg markings: low leg white only (coronet 0.402, pastern 0.368, sock 0.23), no stocking;
--     legsGeneralProbability (0.35) and maxLegsMarked (4) unchanged.
--   - Coat modifiers (booleanModifiersPrevalence): sooty 0.0, flaxen 0.0, pangare 0.0, rabicano 0.0.
--   - Advanced markings (advancedMarkingsBias): bloodyShoulder/snowflake/frost multipliers all 0.0.
--   - Coat colors (allowedAlleles, alleleWeights, shadeBias) and appearanceTendencyMeans unchanged.
--
-- Idempotent guard skips rows already matching the target and ignores non-object profiles.

UPDATE "breeds" AS b
SET "breedGeneticProfile" = b."breedGeneticProfile" || jsonb_build_object(
  'markingBias',
  (
    CASE WHEN jsonb_typeof(b."breedGeneticProfile" -> 'markingBias') = 'object'
      THEN b."breedGeneticProfile" -> 'markingBias'
      ELSE '{}'::jsonb
    END
  ) || '{"face":{"none":0.645,"star":0.355},"legSpecificProbabilities":{"coronet":0.402,"pastern":0.368,"sock":0.23}}'::jsonb,
  'booleanModifiersPrevalence', '{"sooty":0.0,"flaxen":0.0,"pangare":0.0,"rabicano":0.0}'::jsonb,
  'advancedMarkingsBias', '{"bloodyShoulderProbabilityMultiplier":0.0,"snowflakeProbabilityMultiplier":0.0,"frostProbabilityMultiplier":0.0}'::jsonb
)
WHERE b."name" = 'Abaga'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    jsonb_typeof(b."breedGeneticProfile" -> 'markingBias') IS DISTINCT FROM 'object'
    OR (b."breedGeneticProfile" -> 'markingBias' -> 'face') IS DISTINCT FROM '{"none":0.645,"star":0.355}'::jsonb
    OR (b."breedGeneticProfile" -> 'markingBias' -> 'legSpecificProbabilities') IS DISTINCT FROM '{"coronet":0.402,"pastern":0.368,"sock":0.23}'::jsonb
    OR (b."breedGeneticProfile" -> 'booleanModifiersPrevalence') IS DISTINCT FROM '{"sooty":0.0,"flaxen":0.0,"pangare":0.0,"rabicano":0.0}'::jsonb
    OR (b."breedGeneticProfile" -> 'advancedMarkingsBias') IS DISTINCT FROM '{"bloodyShoulderProbabilityMultiplier":0.0,"snowflakeProbabilityMultiplier":0.0,"frostProbabilityMultiplier":0.0}'::jsonb
  );
