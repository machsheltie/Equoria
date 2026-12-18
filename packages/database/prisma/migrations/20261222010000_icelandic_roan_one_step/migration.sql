-- Equoria-p6wbk (Q-DESK-682 B, Q-DESK-680, Q-DESK-760). Icelandic horse: Dot's color audit (WorldFengur, the Icelandic
-- studbook, as analysed in Genes 2020;11(6):680) records classic Roan at about 0.5% of the historical registry (2,494
-- horses), against a game input of 10% Roan carriers (Rn/rn 0.10). Roan takes one 5-point step in the research's
-- direction, never to the quoted number: Rn/rn 0.10 -> 0.05 (rn/rn 0.90 -> 0.95). Every other locus, white marking,
-- modifier, shade and derived value does not move. Data only and idempotent: it sets absolute values, so it is safe to
-- run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"Rn_Roan": {"rn/rn": 0.95, "Rn/rn": 0.05}}'::jsonb
)
WHERE "name" = 'Icelandic horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
