-- Equoria-kejse: add the Esperia Pony (Pony di Esperia, Ausoni and Aurunci mountains, Lazio) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Esperia Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (black only, nonfading 77 / fading 23), never observations and never shown to
-- players. The breed has no bay, so no seal brown allele is added. ON CONFLICT DO NOTHING keeps
-- any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Esperia Pony',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":1},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.8,"star":0.2,"strip":0,"blaze":0,"snip":0},"legsGeneralProbability":0.05,"legSpecificProbabilities":{"coronet":0.65,"pastern":0.35,"sock":0,"stocking":0},"maxLegsMarked":1},"booleanModifiersPrevalence":{"sooty":0.1,"flaxen":0,"pangare":0.03,"rabicano":0.03},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":372,"status":"derived"},"pangare":{"value":312,"status":"derived"},"flaxen":{"value":0,"status":"derived"}},"shadeBias":{"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":63,"stdDev":7},"neck":{"mean":67,"stdDev":7},"shoulders":{"mean":70,"stdDev":7},"back":{"mean":76,"stdDev":6},"hindquarters":{"mean":76,"stdDev":6},"legs":{"mean":84,"stdDev":6},"hooves":{"mean":87,"stdDev":5},"topline":{"mean":73,"stdDev":7}},"gaits":{"walk":{"mean":80,"stdDev":7},"trot":{"mean":75,"stdDev":8},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":68,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":3,"Calm":9,"Bold":12,"Steady":20,"Willing":16,"Independent":17,"Reactive":6,"Stubborn":5,"Driven":4,"Lazy":0,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
