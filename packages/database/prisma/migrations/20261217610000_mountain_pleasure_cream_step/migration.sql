-- Equoria-1hhja (Q-DESK-682 B, Q-DESK-681 A). Correct the Mountain Pleasure Cream odds per Dot's color audit. The living
-- MPHA registry reports Palomino well above the game's 3.6 per cent of starting horses (Chestnut with one Cream), so the
-- one-Cream weight takes one small step up, capped at 5 points of starting horses: n/n 0.88 -> 0.83, n/Cr 0.12 -> 0.165.
-- The breed's history also names Cremello and Perlino, known from a few registered horses, so double Cream (Cr/Cr)
-- becomes a very rare roll, about 1 in 200 founders (0.005). No Champagne, Dun, Silver, pattern or marking change and no
-- number is copied from a registry label. Agouti and the derived tendency means are untouched. Data only and
-- idempotent: it sets absolute values for these keys, so it is safe to run again. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":["n/n","n/Cr","Cr/Cr"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"Cr_Cream":{"n/n":0.83,"n/Cr":0.165,"Cr/Cr":0.005}}'::jsonb
)
WHERE "name" = 'Mountain Pleasure'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
