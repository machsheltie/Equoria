-- Equoria-vrfd1: add the Camargue horse (Rhone delta, French Camargue studbook) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Camargue horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Grey 100; hidden black base, no bay so no At), never observations and never shown
-- to players. Not gaited; default discipline Team Penning. ON CONFLICT DO NOTHING keeps any
-- hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Camargue horse',
  'Team Penning',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["G/g","G/G"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":1},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"G/g":0.3,"G/G":0.7},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.7,"star":0.14,"strip":0.08,"blaze":0.03,"snip":0.05},"legsGeneralProbability":0.15,"legSpecificProbabilities":{"coronet":0.45,"pastern":0.3,"sock":0.15,"stocking":0.1},"maxLegsMarked":2},"booleanModifiersPrevalence":{"sooty":0.15,"flaxen":0.05,"pangare":0.05,"rabicano":0.04},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":396,"status":"derived"},"pangare":{"value":336,"status":"derived"},"flaxen":{"value":336,"status":"derived"}},"shadeBias":{"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":67,"stdDev":7},"neck":{"mean":69,"stdDev":7},"shoulders":{"mean":68,"stdDev":7},"back":{"mean":75,"stdDev":6},"hindquarters":{"mean":79,"stdDev":6},"legs":{"mean":82,"stdDev":6},"hooves":{"mean":92,"stdDev":5},"topline":{"mean":72,"stdDev":7}},"gaits":{"walk":{"mean":82,"stdDev":7},"trot":{"mean":73,"stdDev":8},"canter":{"mean":76,"stdDev":8},"gallop":{"mean":76,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":3,"Calm":9,"Bold":17,"Steady":16,"Willing":15,"Independent":13,"Reactive":6,"Stubborn":6,"Driven":5,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
