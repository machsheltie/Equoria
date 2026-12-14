-- Equoria-gychy (Q-DESK-760, Q-DESK-761 B). Maremmano founders use only colors actively in the pure breed. Roan and Grey
-- were supported only by the Sella Italiano cross studbook, and no pure-breed source for either is cited, so both are
-- removed: only g/g and rn/rn can roll, and the Red Roan and Blue Roan shade sets go. Large white is somewhat rarer:
-- face blaze 0.10 -> 0.07 (none 0.40 -> 0.43) and leg stocking 0.18 -> 0.13 (coronet 0.30 -> 0.33, pastern 0.28 -> 0.30).
-- Extension, Agouti and the derived mean are untouched. Data only and idempotent: it sets absolute values, so it is safe
-- to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        "breedGeneticProfile",
        '{allowedAlleles}',
        -- Optional keys: a missing one would pass SQL NULL to jsonb_set and erase the profile.
        CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
          THEN "breedGeneticProfile" -> 'allowedAlleles'
          ELSE '{}'::jsonb
        END || '{"G_Gray": ["g/g"], "Rn_Roan": ["rn/rn"]}'::jsonb
      ),
      '{alleleWeights}',
      CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
        THEN "breedGeneticProfile" -> 'alleleWeights'
        ELSE '{}'::jsonb
      END || '{"G_Gray": {"g/g": 1.0}, "Rn_Roan": {"rn/rn": 1.0}}'::jsonb
    ),
    '{markingBias}',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
      THEN "breedGeneticProfile" -> 'markingBias'
      ELSE '{}'::jsonb
    END || '{
      "face": {"none": 0.43, "star": 0.24, "strip": 0.16, "blaze": 0.07, "snip": 0.10},
      "legSpecificProbabilities": {"coronet": 0.33, "pastern": 0.30, "sock": 0.24, "stocking": 0.13}
    }'::jsonb
  ),
  '{shadeBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN ("breedGeneticProfile" -> 'shadeBias') - 'Red Roan'::text - 'Blue Roan'::text
    ELSE '{}'::jsonb
  END
)
WHERE "name" = 'Maremmano'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
