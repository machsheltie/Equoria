-- Equoria-soebo: add the Canadian Rustic Pony (Manitoba and Saskatchewan; registry 1989) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Canadian Rustic Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates, never observations and never shown to players; seal brown is carried inside bay
-- by the owner ruling of 2026-12-11, Q-DESK-672. Not gaited. ON CONFLICT
-- DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Canadian Rustic Pony',
  'Pleasure Driving',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.056,"E/e":0.5,"E/E":0.444},"A_Agouti":{"a/a":0.0508,"A/a":0.24,"A/A":0.4155,"A/At":0.2077,"At/At":0.026,"At/a":0.06},"Cr_Cream":{"n/n":0.67,"n/Cr":0.33},"D_Dun":{"D/nd2":0.5455,"nd2/nd2":0.4545},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.89,"G/g":0.1,"G/G":0.01},"Rn_Roan":{"rn/rn":0.9888,"Rn/rn":0.0112},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":528,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.1222,"chocolate":0.0778,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":68,"stdDev":7},"neck":{"mean":70,"stdDev":7},"shoulders":{"mean":69,"stdDev":7},"back":{"mean":76,"stdDev":6},"hindquarters":{"mean":77,"stdDev":6},"legs":{"mean":80,"stdDev":6},"hooves":{"mean":83,"stdDev":5},"topline":{"mean":72,"stdDev":7}},"gaits":{"walk":{"mean":81,"stdDev":7},"trot":{"mean":76,"stdDev":8},"canter":{"mean":71,"stdDev":8},"gallop":{"mean":64,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":3,"Calm":14,"Bold":12,"Steady":18,"Willing":17,"Independent":10,"Reactive":5,"Stubborn":7,"Driven":4,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
