-- Equoria-8yb59 (Q-DESK-682 B). The SETF/IFCE selection program describes Chestnut, Bay and dark Bay as common, and the
-- SIRE record reanalysis counts true Noir at about 1% (151 Gris, 5,462 Noir, 58,245 Noir Pangare), so the game's true
-- Black (about 18.7% of starters) is too common. One fixed step of 5 points of the Agouti weights moves Black to Bay:
-- A_Agouti a/a 0.30 to 0.22, A/a 0.36 to 0.424 and At/a 0.09 to 0.106 (the ruled 0.8/0.2 split of A/a and At/a that every
-- bay breed keeps, Q-DESK-672). No number is quoted as a target; the other Agouti weights, every other locus, Grey,
-- markings, modifiers and shades are unchanged. Data only and idempotent: absolute values make repeat application safe.
-- Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"A_Agouti":{"a/a":0.22,"A/a":0.424,"A/A":0.16,"A/At":0.08,"At/At":0.01,"At/a":0.106}}'::jsonb
)
WHERE "name" = 'French Trotter'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
