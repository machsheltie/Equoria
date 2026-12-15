-- Equoria-3756d (Q-DESK-682 B, Q-DESK-783 A). Correct the Poitevin founder colors per Dot's color audit in one small step.
-- The national program prefers isabelle, Black, noir pangare and Grey and asks for minimal face and limb white, so the
-- recessive Chestnut pair e/e falls 0.30 -> 0.25 (5 points of the breed's starting horses, the cap), given to the other
-- Extension pairs in proportion (E/e 0.42 -> 0.45, E/E 0.28 -> 0.30). White markings take the same small step the Corsican
-- horse took: strip 0.12 -> 0.10, blaze 0.04 -> 0.03, snip 0.07 -> 0.05 (5 points together) given to none 0.55 -> 0.60,
-- the star stays 0.22; the per-leg chance falls 0.20 -> 0.15. True Dun, Roan, Grey, Pangare, Agouti and every other key are
-- left as they are (the derived bay-to-black tendency mean depends on the Agouti weights only, so it stays). Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats and markings.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{alleleWeights}',
    -- Optional key: a missing one would pass SQL NULL to jsonb_set and erase the profile.
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END || '{
      "E_Extension": {"e/e": 0.25, "E/e": 0.45, "E/E": 0.3}
    }'::jsonb
  ),
  '{markingBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.22, "strip": 0.1, "blaze": 0.03, "snip": 0.05},
    "legsGeneralProbability": 0.15
  }'::jsonb
)
WHERE "name" = 'Poitevin'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
