-- Equoria-2oe5m (Dot color audit, owner ruling Q-DESK-793 A, with Q-DESK-719, Q-DESK-680 A and Q-DESK-760). Belarusian
-- Harness Horse: the breed's own accounts name a golden coat with black points and a golden coat with a pale mane, so
-- rare golden starters are added the way Q-DESK-719 did it. Cream becomes one rare copy, n/Cr 0.0125 (1 in 80 founders),
-- independent of base and with no double copy: Palomino about 1 in 330, Buckskin (with Seal Buckskin) about 1 in 190.
-- The three coat families Palomino, Buckskin and Smoky Black take the shared default shade sets. Dun, base colors, white
-- markings and everything else are untouched. Data only and rerunnable: it sets absolute values for these keys. Existing
-- horses keep their coats; only the breed row changes.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":["n/n","n/Cr"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":{"n/n":0.9875,"n/Cr":0.0125}}'::jsonb,
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.10},"Smoky Black":{"faded":0.5,"rich chocolate":0.5}}'::jsonb
)
WHERE "name" = 'Belarusian Harness Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
