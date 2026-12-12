-- Equoria-pahw6: add the Galician horse (Cabalo de Pura Raza Galega) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Galician horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 79, Black 21; seal brown inside Bay by the Q-DESK-672 rule),
-- never observations and never shown to players. ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Galician horse',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":0.21,"A/a":0.28,"At/a":0.07,"A/A":0.2816,"A/At":0.1408,"At/At":0.0176},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.18,"star":0.16,"strip":0.16,"blaze":0.3,"snip":0.2},"legsGeneralProbability":0.6,"legSpecificProbabilities":{"coronet":0.22,"pastern":0.24,"sock":0.28,"stocking":0.26},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.2,"flaxen":0.08,"pangare":0.05,"rabicano":0.08},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":539,"status":"derived"},"sooty":{"value":416,"status":"derived"},"pangare":{"value":336,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":68,"stdDev":7},"neck":{"mean":72,"stdDev":7},"shoulders":{"mean":69,"stdDev":7},"back":{"mean":77,"stdDev":6},"hindquarters":{"mean":75,"stdDev":6},"legs":{"mean":83,"stdDev":6},"hooves":{"mean":88,"stdDev":5},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":82,"stdDev":7},"trot":{"mean":75,"stdDev":7},"canter":{"mean":72,"stdDev":7},"gallop":{"mean":69,"stdDev":7},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":5,"Nervous":2,"Calm":16,"Bold":12,"Steady":22,"Willing":21,"Independent":10,"Reactive":4,"Stubborn":3,"Driven":4,"Lazy":0,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
