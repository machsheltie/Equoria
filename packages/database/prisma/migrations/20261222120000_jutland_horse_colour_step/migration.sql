-- Equoria-uho65 (Q-DESK-682 B, Q-DESK-680, Q-DESK-760). Jutland horse: Dot's color audit (the Aarhus University national
-- genetic resources report, p. 12: "nearly all red", some brown and black, often light mane and tail; the Oregaard
-- preservation herd history separates the earlier dark stock from today's red look) shows Chestnut too rare and Bay and
-- Black too common in the game (65% Chestnut base against 35% Bay, Seal Brown and Black, before 5% Grey and 5% Roan).
-- One 5-point step in the research's direction, never to a quoted number: E_Extension e/e 0.65 -> 0.70, taken from the
-- two E-carrying genotypes in proportion (E/e 0.27 -> 0.23, E/E 0.08 -> 0.07). Agouti (so the Bay, Seal Brown and Black
-- split among the E-carrying horses), Grey, Roan, every other locus, white markings, modifiers, shades and the derived
-- appearance means do not move. Data only and idempotent: it sets absolute values, so it is safe to run again.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  "breedGeneticProfile",
  '{alleleWeights}',
  -- Optional key: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END) || '{"E_Extension": {"e/e": 0.70, "E/e": 0.23, "E/E": 0.07}}'::jsonb
)
WHERE "name" = 'Jutland horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
