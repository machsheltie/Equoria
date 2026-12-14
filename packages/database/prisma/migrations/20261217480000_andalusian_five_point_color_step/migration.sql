-- Equoria-bdfp3 (Q-DESK-682 B, Q-DESK-681 A). Correct the Andalusian (Pure Spanish Horse) founder colors per Dot's color
-- audit in one small step: no family moves more than 5 points of the breed's starting horses. Gray 70 -> 65 per cent
-- (g/g 0.35, G/g 0.42, G/G 0.23), any white face mark 55 -> 50 per cent (none 0.50), a rare double cream (Cr/Cr 0.005:
-- Cremello, Perlino, Smoky Cream) and a rare true dun (D/nd2 0.005), each about 1 in 200 starters. Data only and
-- idempotent: it sets absolute weights for these keys, so it is safe to run again. Existing horses keep their coats.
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
        END || '{
          "Cr_Cream": ["n/n", "n/Cr", "Cr/Cr"],
          "D_Dun": ["D/nd2", "nd1/nd1", "nd1/nd2", "nd2/nd2"]
        }'::jsonb
      ),
      '{alleleWeights}',
      CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
        THEN "breedGeneticProfile" -> 'alleleWeights'
        ELSE '{}'::jsonb
      END || '{
        "Cr_Cream": {"n/n": 0.98, "n/Cr": 0.015, "Cr/Cr": 0.005},
        "D_Dun": {"D/nd2": 0.005, "nd1/nd1": 0.05, "nd1/nd2": 0.1, "nd2/nd2": 0.845},
        "G_Gray": {"g/g": 0.35, "G/g": 0.42, "G/G": 0.23}
      }'::jsonb
    ),
    '{markingBias}',
    CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
      THEN "breedGeneticProfile" -> 'markingBias'
      ELSE '{}'::jsonb
    END || '{
      "face": {"none": 0.5, "star": 0.227, "strip": 0.118, "blaze": 0.064, "snip": 0.091}
    }'::jsonb
  ),
  '{shadeBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{
    "Cremello": {"ice": 0.5, "peachy": 0.5},
    "Perlino": {"cream": 0.5, "peachy": 0.5},
    "Smoky Cream": {"light cream": 0.5, "dark cream": 0.5}
  }'::jsonb
)
WHERE "name" = 'Andalusian'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
