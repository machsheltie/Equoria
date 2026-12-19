-- Equoria-qh1mw (Q-DESK-682 B, Q-DESK-760). Soviet Heavy Draft: Dot's color audit finds no support for 32% classic Roan
-- carriers (the FAO account names Chestnut, Brown and Bay as prevalent, and names Roan only for the separate Russian Heavy
-- Draft). Roan takes one 5-point step in the research's direction, never to a quoted number: Rn/rn 0.32 -> 0.27 (rn/rn
-- 0.68 -> 0.73). Every other locus, white marking, modifier, shade and derived value does not move. Data only and
-- idempotent: it sets absolute values, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"Rn_Roan": {"rn/rn": 0.73, "Rn/rn": 0.27}}'::jsonb
)
WHERE "name" = 'Soviet Heavy Draft'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
