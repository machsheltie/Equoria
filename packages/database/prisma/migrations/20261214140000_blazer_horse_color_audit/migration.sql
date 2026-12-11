-- Equoria-3hsla: correct the Blazer horse's colors per Dot's color audit. Data only; no schema change.
--
-- Owner-requested audit (Dot, 2026-12-11). Adds Bay, Blue and Red Roan (Rn/rn, 3 percent of starting
-- horses) and Silver (Z/n, 4 percent, visible on non-chestnut bases only, so never on a genetically
-- chestnut horse) to the starting palette. Gray stays excluded. Odds are game estimates, never shown
-- to players. Seal Brown is handled by Equoria-2raf5; the foal-inheritance question is queued as Q-DESK-680.
--
-- breeds."breedGeneticProfile" for the Blazer horse gets exactly the allowedAlleles, alleleWeights and
-- shadeBias of its seed file (backend/data/breeds/Blazer horse.txt); every other key is left as it is.
-- Existing horses keep their color; only the breed profile, used for new horses, changes. No horses row
-- is touched. The guard skips a row that already holds the target, so running it again changes nothing.

BEGIN;

UPDATE "breeds" AS b
SET "breedGeneticProfile" = b."breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles', '{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd1","D/nd2","nd1/nd1","nd1/nd2","nd2/nd2"],"Z_Silver":["n/n","Z/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]}'::jsonb,
  'alleleWeights', '{"E_Extension":{"e/e":0.32,"E/e":0.42,"E/E":0.26},"A_Agouti":{"a/a":0.32,"A/a":0.42,"A/A":0.26},"Cr_Cream":{"n/n":0.92,"n/Cr":0.08},"D_Dun":{"D/nd1":0.04,"D/nd2":0.04,"nd1/nd1":0.1,"nd1/nd2":0.14,"nd2/nd2":0.68},"Z_Silver":{"n/n":0.96,"Z/n":0.04},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":0.97,"Rn/rn":0.03},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}}'::jsonb,
  'shadeBias', '{"Chestnut":{"light":0.3,"medium":0.4,"dark":0.3},"Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Black":{"standard":0.5,"faded":0.5},"Palomino":{"pale":0.3,"golden":0.4,"copper":0.3},"Buckskin":{"cream":0.3,"golden":0.4,"burnished":0.3},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Grulla":{"silver grey":0.3,"standard":0.4,"burnished":0.3},"Red Dun":{"strawberry":0.4,"medium":0.3,"dark red":0.3},"Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Grulla":{"icy":0.3,"gunmetal":0.4,"shadow":0.3},"Silver Buckskin":{"frosted":0.3,"golden":0.4,"burnished":0.3},"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}}'::jsonb
)
WHERE b."name" = 'Blazer horse'
  AND jsonb_typeof(b."breedGeneticProfile") = 'object'
  AND (
    b."breedGeneticProfile" -> 'allowedAlleles' IS DISTINCT FROM '{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd1","D/nd2","nd1/nd1","nd1/nd2","nd2/nd2"],"Z_Silver":["n/n","Z/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]}'::jsonb
    OR b."breedGeneticProfile" -> 'alleleWeights' IS DISTINCT FROM '{"E_Extension":{"e/e":0.32,"E/e":0.42,"E/E":0.26},"A_Agouti":{"a/a":0.32,"A/a":0.42,"A/A":0.26},"Cr_Cream":{"n/n":0.92,"n/Cr":0.08},"D_Dun":{"D/nd1":0.04,"D/nd2":0.04,"nd1/nd1":0.1,"nd1/nd2":0.14,"nd2/nd2":0.68},"Z_Silver":{"n/n":0.96,"Z/n":0.04},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":0.97,"Rn/rn":0.03},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}}'::jsonb
    OR b."breedGeneticProfile" -> 'shadeBias' IS DISTINCT FROM '{"Chestnut":{"light":0.3,"medium":0.4,"dark":0.3},"Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Black":{"standard":0.5,"faded":0.5},"Palomino":{"pale":0.3,"golden":0.4,"copper":0.3},"Buckskin":{"cream":0.3,"golden":0.4,"burnished":0.3},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Grulla":{"silver grey":0.3,"standard":0.4,"burnished":0.3},"Red Dun":{"strawberry":0.4,"medium":0.3,"dark red":0.3},"Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Grulla":{"icy":0.3,"gunmetal":0.4,"shadow":0.3},"Silver Buckskin":{"frosted":0.3,"golden":0.4,"burnished":0.3},"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}}'::jsonb
  );

COMMIT;
