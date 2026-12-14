-- Equoria-plj7z (Q-DESK-682 B). Correct the Corsican horse founder colors per Dot's color audit in one small step away
-- from visible Chestnut, which the studbook leaves outside its coat palette: the recessive Chestnut pair e/e falls 0.10 ->
-- 0.05 (5 points of the breed's starting horses, the cap) and the dominant Extension pair E/E rises 0.48 -> 0.53. The
-- carrier weight E/e stays 0.42, so Chestnut carriers are not erased. Visible Black and Bay move toward the registry
-- coats in proportion. White markings, Agouti and every other key are left as they are (the derived bay-to-black tendency
-- mean depends on the Agouti weights only, so it stays). Data only and idempotent: it sets absolute values, so it is
-- safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{
    "E_Extension": {"e/e": 0.05, "E/e": 0.42, "E/E": 0.53}
  }'::jsonb
)
WHERE "name" = 'Corsican horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
