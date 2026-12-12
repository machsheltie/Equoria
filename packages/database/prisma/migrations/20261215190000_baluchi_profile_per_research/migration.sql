-- Equoria-yrq2w: review the Baluchi (Balochi horse) profile against the bead's research. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Baluchi.txt as backend/seed/syncBreedGeneticProfiles.mjs parses it. The
-- earlier profile rolled black, dun-primitive (nd1) and sabino carriers and G/G, with bay, chestnut
-- and gray odds that missed the research. The corrected coat odds are the bead's game estimates (Bay
-- 39, Chestnut 36, Gray 25; Seal Brown comes from the Q-DESK-672 rule, see the seed header), never
-- observations and never shown to players; temperament, conformation and gait means follow the bead
-- as well. Not gaited; default discipline Endurance (unchanged). The whole stored profile is set to
-- the seed profile, so a hand-edited Baluchi row is replaced; a database with no Baluchi row is
-- untouched, and running it again changes nothing.

BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["A/A","A/At","At/At"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.48,"E/e":0.3,"E/E":0.22},"A_Agouti":{"A/A":0.64,"A/At":0.32,"At/At":0.04},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.75,"G/g":0.25},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.2,"snip":0.12},"legsGeneralProbability":0.45,"legSpecificProbabilities":{"coronet":0.26,"pastern":0.27,"sock":0.26,"stocking":0.21},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.2,"flaxen":0.1,"pangare":0.1,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":512,"status":"derived"},"sooty":{"value":416,"status":"derived"},"pangare":{"value":372,"status":"derived"},"flaxen":{"value":372,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":76,"stdDev":7},"neck":{"mean":76,"stdDev":7},"shoulders":{"mean":70,"stdDev":7},"back":{"mean":73,"stdDev":7},"hindquarters":{"mean":78,"stdDev":7},"legs":{"mean":75,"stdDev":7},"hooves":{"mean":79,"stdDev":6},"topline":{"mean":73,"stdDev":8}},"gaits":{"walk":{"mean":76,"stdDev":8},"trot":{"mean":73,"stdDev":8},"canter":{"mean":75,"stdDev":8},"gallop":{"mean":80,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":12,"Nervous":4,"Calm":8,"Bold":15,"Steady":13,"Willing":15,"Independent":9,"Reactive":7,"Stubborn":5,"Driven":10,"Lazy":1,"Aggressive":1}}'::jsonb
WHERE "name" = 'Baluchi';

COMMIT;
