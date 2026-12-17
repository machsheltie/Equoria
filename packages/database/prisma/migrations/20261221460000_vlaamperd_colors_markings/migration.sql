-- Equoria-eypd9 (Q-DESK-682 B, Q-DESK-783 A). Lower the Vlaamperd's visible Chestnut and its face and leg white one small step
-- each per Dot's color audit. The 2023 breeders' standard asks for jet-black unmarked stallions and allows mares only a small
-- forehead mark and hind-foot white; it names no Chestnut. Visible Chestnut (e/e) falls 0.02 -> 0 (2 points, within the 5-point
-- cap), given to E/E 0.78 -> 0.80; the hidden carriers E/e stay 0.20 and e/e stays an allowed genotype, so carrier pairings can
-- still produce it. Face: star 0.22 -> 0.20, strip 0.12 -> 0.10, blaze 0.04 -> 0.03 go to none 0.55 -> 0.60 (snip 0.07 stays;
-- face white 45% -> 40%). Legs: the per-leg chance (0.20) stays; 5 points move within the leg type mix from the tall mark to the
-- small one: stocking 0.12 -> 0.07, coronet 0.40 -> 0.45 (pastern 0.30 and sock 0.18 kept). Agouti, every shade table and every
-- other key are left as they are. Data only and idempotent: it sets absolute values, so it is safe to run again. Existing
-- horses keep their coats and markings.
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
      "E_Extension": {"e/e": 0, "E/e": 0.2, "E/E": 0.8}
    }'::jsonb
  ),
  '{markingBias}',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'markingBias') = 'object'
    THEN "breedGeneticProfile" -> 'markingBias'
    ELSE '{}'::jsonb
  END || '{
    "face": {"none": 0.6, "star": 0.2, "strip": 0.1, "blaze": 0.03, "snip": 0.07},
    "legSpecificProbabilities": {"coronet": 0.45, "pastern": 0.3, "sock": 0.18, "stocking": 0.07}
  }'::jsonb
)
WHERE "name" = 'Vlaamperd'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
