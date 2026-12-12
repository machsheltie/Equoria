-- Equoria-ztm0n: review the Mallorquín horse profile against the bead's research (Balearic government
-- and breeding programme: black, docile, calm). Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Mallorquín horse.txt as backend/seed/syncBreedGeneticProfiles.mjs parses it.
-- The earlier profile rolled chestnut, bay, seal brown and dun-primitive (nd1) carriers; the corrected
-- profile is black only (Nonfading 77 / Fading 23), with temperament, conformation and gait means from
-- the bead (game estimates, never shown to players). Not gaited; the default discipline changes from
-- Combined Driving to Pleasure Driving. The whole stored profile is set to the seed profile, so a
-- hand-edited row is replaced; a database with no Mallorquín row is untouched, and running it again
-- changes nothing. The Balearic horse alias waits on Q-DESK-749 and is not part of this migration.

BEGIN;

UPDATE "breeds"
SET "defaultTrait" = 'Pleasure Driving',
    "breedGeneticProfile" = '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":1},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.22,"strip":0.12,"blaze":0.06,"snip":0.05},"legsGeneralProbability":0.05,"legSpecificProbabilities":{"coronet":0.5,"pastern":0.3,"sock":0.12,"stocking":0.08},"maxLegsMarked":1},"booleanModifiersPrevalence":{"sooty":0.15,"flaxen":0,"pangare":0.03,"rabicano":0.03},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":396,"status":"derived"},"pangare":{"value":312,"status":"derived"},"flaxen":{"value":0,"status":"derived"}},"shadeBias":{"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":74,"stdDev":7},"neck":{"mean":77,"stdDev":7},"shoulders":{"mean":72,"stdDev":7},"back":{"mean":75,"stdDev":7},"hindquarters":{"mean":76,"stdDev":7},"legs":{"mean":75,"stdDev":7},"hooves":{"mean":77,"stdDev":7},"topline":{"mean":77,"stdDev":8}},"gaits":{"walk":{"mean":77,"stdDev":8},"trot":{"mean":79,"stdDev":7},"canter":{"mean":73,"stdDev":7},"gallop":{"mean":66,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":3,"Calm":18,"Bold":9,"Steady":17,"Willing":20,"Independent":7,"Reactive":5,"Stubborn":5,"Driven":6,"Lazy":1,"Aggressive":1}}'::jsonb
WHERE "name" = 'Mallorquín horse';

COMMIT;
