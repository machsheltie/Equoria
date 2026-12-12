-- Equoria-kur12: add the Hackney Pony (pony division of Hackney breeding) as a playable breed, separate from the Hackney Horse. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Hackney Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 65, Black 24, Chestnut 11; seal brown inside Bay by the Q-DESK-672 rule),
-- never observations and never shown to players. ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Hackney Pony',
  'Fine Harness',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.11,"E/e":0.3,"E/E":0.59},"A_Agouti":{"a/a":0.2697,"A/a":0.28,"At/a":0.07,"A/A":0.2434,"A/At":0.1217,"At/At":0.0152},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.18,"star":0.16,"strip":0.16,"blaze":0.3,"snip":0.2},"legsGeneralProbability":0.6,"legSpecificProbabilities":{"coronet":0.22,"pastern":0.24,"sock":0.28,"stocking":0.26},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.2,"flaxen":0.08,"pangare":0.05,"rabicano":0.08},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":542,"status":"derived"},"sooty":{"value":416,"status":"derived"},"pangare":{"value":336,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":76,"stdDev":7},"neck":{"mean":86,"stdDev":7},"shoulders":{"mean":81,"stdDev":7},"back":{"mean":79,"stdDev":6},"hindquarters":{"mean":84,"stdDev":6},"legs":{"mean":82,"stdDev":6},"hooves":{"mean":78,"stdDev":5},"topline":{"mean":84,"stdDev":7}},"gaits":{"walk":{"mean":73,"stdDev":7},"trot":{"mean":94,"stdDev":5},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":66,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":13,"Nervous":5,"Calm":8,"Bold":11,"Steady":12,"Willing":18,"Independent":6,"Reactive":7,"Stubborn":4,"Driven":14,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
