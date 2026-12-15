-- Equoria-1xgtn (Q-DESK-682 B, Q-DESK-783 A). Hirzai: Dot's color audit (FAO Watch List, Pakistan profile: a grey or
-- white-looking light horse) shows Grey too rare and Sabino 1 too common (no breed cohort supports 45 percent of
-- founders carrying it). One fixed 5-point step in the research's direction, never to a quoted number: Grey carriers
-- 30 -> 35 percent (g/g 0.70 -> 0.65, G/g 0.25 -> 0.30, G/G stays 0.05); Sabino 1 carriers 45 -> 40 percent, all of it
-- from the two-copy share (SB1/SB1 0.15 -> 0.10, SB1/n stays 0.30, n/n 0.55 -> 0.60). Every other key is left as it is.
-- Data only and idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"G_Gray": {"g/g": 0.650, "G/g": 0.300, "G/G": 0.050}, "SB1_Sabino1": {"n/n": 0.60, "SB1/n": 0.30, "SB1/SB1": 0.10}}'::jsonb
)
WHERE "name" = 'Hirzai'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
