-- Equoria-5okvg: Abaga horses come only in the colors the real breed has. Data
-- only; no schema change.
--
-- Owner ruling 2026-12-10 (in chat): Abaga coats only as the real breed has
-- them. Starting odds for new horses of the breed:
--   Nonfading Black 95.3%  (the breed's signature jet black)
--   Fading Black     2.1%  (rusty black with reddish-brown tips)
--   Seal Brown       2.6%  (near-black, lighter muzzle; any of the seven shades,
--                           each equally likely)
-- Every other color, dilution, pattern, grey, roan, white and shade the breed
-- could roll before is gone.
--
-- How the seed file gets those odds (backend/data/breeds/Abaga.txt):
--   allowedAlleles / alleleWeights: Extension E/E only (no chestnut), Agouti
--     a/a 0.974, At/a 0.0258, At/At 0.0002 (seal brown 0.026), and every
--     dilution, dun, grey, roan, tobiano and sabino locus fixed at its plain
--     form.
--   shadeBias: Black rolls standard 0.9784 : faded 0.0216 (so
--     Fading Black is 2.1/97.4 of the blacks, 2.1% of all horses), Seal Brown
--     all seven shades.
--     Every other color's shade list is dropped.
--
-- breeds."breedGeneticProfile" for Abaga gets exactly the allowedAlleles,
-- alleleWeights and shadeBias of its seed file; every other key of the profile
-- is left as it is. Existing horses keep their color, shade and portrait: only
-- the breed profile, used for new horses, changes. No horses row is touched.
--
-- The guard skips a row that already holds the target, so running it again
-- changes nothing. A database with no Abaga row (fresh, before seeding) is
-- untouched; seeding then reads the new file.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = b."breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles', '{"E_Extension":["E/E"],"A_Agouti":["a/a","At/a","At/At"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]}'::jsonb,
  'alleleWeights', '{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":0.974,"At/a":0.0258,"At/At":0.0002},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}}'::jsonb,
  'shadeBias', '{"Black":{"standard":0.9784,"faded":0.0216},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143}}'::jsonb
)
WHERE b."name" = 'Abaga'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    b."breedGeneticProfile" -> 'allowedAlleles' IS DISTINCT FROM '{"E_Extension":["E/E"],"A_Agouti":["a/a","At/a","At/At"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]}'::jsonb
    OR b."breedGeneticProfile" -> 'alleleWeights' IS DISTINCT FROM '{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":0.974,"At/a":0.0258,"At/At":0.0002},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}}'::jsonb
    OR b."breedGeneticProfile" -> 'shadeBias' IS DISTINCT FROM '{"Black":{"standard":0.9784,"faded":0.0216},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143}}'::jsonb
  );

COMMIT;
