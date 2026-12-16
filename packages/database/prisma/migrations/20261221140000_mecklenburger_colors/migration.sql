-- Equoria-fa8nm (Q-DESK-681 A). Mecklenburger: the 2025 Mecklenburger licensing catalogue (p. 49) names Quentino SE
-- (DE 427270080823) as a Mecklenburger Palomino. One registered horse does not give a breed rate, and the listing does not
-- prove it passed licensing. Palomino is one Cream copy on a chestnut base, so Cream becomes a rare one-copy roll, about
-- 1 in 200 founders (n/Cr 0.005). No double copy (no double-Cream horse is named). One Cream copy also lightens a bay
-- founder to Buckskin and a black founder to Smoky Black; these take the standard shade sets.
-- Data only and idempotent: it sets absolute values for these keys, so it is safe to run again. Existing horses keep
-- their coats.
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
  END || '{"Cr_Cream":{"n/n":0.995,"n/Cr":0.005}}'::jsonb,
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN "breedGeneticProfile" -> 'shadeBias'
    ELSE '{}'::jsonb
  END || '{"Palomino":{"classic":0.167,"golden":0.167,"light":0.167,"dark":0.167,"chocolate":0.167,"isabella":0.167},"Buckskin":{"standard":0.25,"golden":0.25,"cream":0.25,"copper":0.25},"Smoky Black":{"faded":0.5,"rich chocolate":0.5}}'::jsonb
)
WHERE "name" = 'Mecklenburger'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
