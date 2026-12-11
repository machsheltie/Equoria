-- Equoria-sf6xb: correct the Andravida's colors per Dot's color audit. Data only; no schema change.
--
-- Adds the documented Red Roan route (Rn/rn, shown as Bay, Red or Blue Roan on whatever base the horse
-- carries; 5 percent of the whole breed, a game default and never shown to players). Gray, the base
-- colors, shades and markings are unchanged. The profile below is the seed file
-- backend/data/breeds/Andravida.txt, parsed the way backend/seed/syncBreedGeneticProfiles.mjs stores it.
--
-- Name-scoped UPDATE of one row, so running it again sets the same value and changes nothing else.
-- No horses row is touched.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n"],"D_Dun":["nd1/nd1","nd1/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.22,"E/e":0.45,"E/E":0.33},"A_Agouti":{"a/a":0.3,"A/a":0.45,"A/A":0.25},"Cr_Cream":{"n/n":1},"D_Dun":{"nd1/nd1":0.05,"nd1/nd2":0.1,"nd2/nd2":0.85},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.8,"G/g":0.16,"G/G":0.04},"Rn_Roan":{"rn/rn":0.9375,"Rn/rn":0.0625},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.4,"star":0.25,"strip":0.15,"blaze":0.1,"snip":0.1},"legsGeneralProbability":0.35,"legSpecificProbabilities":{"coronet":0.32,"pastern":0.3,"sock":0.24,"stocking":0.14},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.22,"flaxen":0.1,"pangare":0.06,"rabicano":0.03},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":423,"status":"derived"},"pangare":{"value":345,"status":"derived"},"flaxen":{"value":372,"status":"derived"}},"shadeBias":{"Chestnut":{"light":0.3,"medium":0.4,"dark":0.3},"Bay":{"light":0.3,"standard":0.4,"dark":0.3},"Black":{"standard":0.5,"faded":0.5}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":74,"stdDev":7},"neck":{"mean":76,"stdDev":7},"shoulders":{"mean":78,"stdDev":7},"back":{"mean":76,"stdDev":7},"hindquarters":{"mean":80,"stdDev":7},"legs":{"mean":78,"stdDev":7},"hooves":{"mean":76,"stdDev":7},"topline":{"mean":70,"stdDev":8}},"gaits":{"walk":{"mean":70,"stdDev":8},"trot":{"mean":78,"stdDev":8},"canter":{"mean":76,"stdDev":8},"gallop":{"mean":72,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":14,"Nervous":4,"Calm":12,"Bold":15,"Steady":15,"Willing":11,"Independent":6,"Reactive":5,"Stubborn":4,"Driven":12,"Lazy":1,"Aggressive":1}}'::jsonb
WHERE "name" = 'Andravida';

COMMIT;
