-- Equoria-n6i59 (Q-DESK-682 B). The first Croatian Medimurje studbook (section 1.3, chart 1, n=128) plots mostly Bay
-- shades, fewer Black, fewer Chestnut shades and five Grey, so the game's true Black (about 29.6% of starters) is too
-- common and Bay too rare. One fixed step of 5 points of the Agouti weights moves Black to Bay:
-- A_Agouti a/a 0.40 to 0.336, A/a 0.32 to 0.3712 and At/a 0.08 to 0.0928 (the ruled 0.8/0.2 split of A/a and At/a that
-- every bay breed keeps, Q-DESK-672). No number is quoted as a target; the other Agouti weights, every other locus, Grey,
-- markings, modifiers and shades are unchanged. Data only and idempotent: absolute values make repeat application safe.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"A_Agouti":{"a/a":0.336,"A/a":0.3712,"A/A":0.128,"A/At":0.064,"At/At":0.008,"At/a":0.0928}}'::jsonb
)
WHERE "name" = 'Medimurje'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
