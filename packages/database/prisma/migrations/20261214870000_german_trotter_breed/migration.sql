-- Equoria-tklgj: add the German Trotter (Deutscher Traber, the HVT-studbook harness racing breed) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/German Trotter.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 73 with seal brown inside it, Black 15, Chestnut 12), never observations and
-- never shown to players. Not gaited. Default discipline Harness Racing.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile") VALUES
(
  'German Trotter',
  'Harness Racing',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.12,"E/e":0.4,"E/E":0.48},"A_Agouti":{"a/a":0.1705,"A/a":0.4424,"A/A":0.177,"A/At":0.0885,"At/At":0.011,"At/a":0.1106},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.35,"star":0.24,"strip":0.16,"blaze":0.13,"snip":0.12},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.28,"sock":0.24,"stocking":0.18},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.2,"flaxen":0.1,"pangare":0.05,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":542,"status":"derived"},"sooty":{"value":416,"status":"derived"},"pangare":{"value":336,"status":"derived"},"flaxen":{"value":372,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":67,"stdDev":8},"neck":{"mean":74,"stdDev":7},"shoulders":{"mean":78,"stdDev":7},"back":{"mean":76,"stdDev":7},"hindquarters":{"mean":86,"stdDev":6},"legs":{"mean":83,"stdDev":6},"hooves":{"mean":79,"stdDev":7},"topline":{"mean":79,"stdDev":8}},"gaits":{"walk":{"mean":77,"stdDev":8},"trot":{"mean":94,"stdDev":7},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":69,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":10,"Nervous":4,"Calm":10,"Bold":10,"Steady":14,"Willing":19,"Independent":7,"Reactive":5,"Stubborn":4,"Driven":15,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
