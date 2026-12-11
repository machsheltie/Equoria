-- Equoria-lv37e: add the Haguard horse (the extinct Hague pony of Normandy) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Haguard horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. The population is an
-- Equoria reconstruction; coat odds are the bead's game estimates (bay 65, black 24, gray 11),
-- never observations and never shown to players. Gaited (isGaitedBreed true, registered gait
-- Amble). Default discipline Gaited.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Haguard horse',
  'Gaited',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":0.2697,"A/a":0.3,"A/A":0.4303},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.89,"G/g":0.11},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.45,"star":0.22,"strip":0.14,"blaze":0.1,"snip":0.09},"legsGeneralProbability":0.5,"legSpecificProbabilities":{"coronet":0.35,"pastern":0.3,"sock":0.2,"stocking":0.15},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":65,"stdDev":7},"neck":{"mean":65,"stdDev":7},"shoulders":{"mean":68,"stdDev":7},"back":{"mean":68,"stdDev":6},"hindquarters":{"mean":69,"stdDev":6},"legs":{"mean":75,"stdDev":6},"hooves":{"mean":78,"stdDev":5},"topline":{"mean":66,"stdDev":7}},"gaits":{"walk":{"mean":77,"stdDev":7},"trot":{"mean":71,"stdDev":8},"canter":{"mean":64,"stdDev":8},"gallop":{"mean":65,"stdDev":8},"gaiting":{"mean":83,"stdDev":8}},"isGaitedBreed":true,"gaitedGaitRegistry":["Amble"]},"temperamentWeights":{"Spirited":12,"Nervous":4,"Calm":9,"Bold":15,"Steady":17,"Willing":17,"Independent":12,"Reactive":5,"Stubborn":4,"Driven":4,"Lazy":1,"Aggressive":0}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
