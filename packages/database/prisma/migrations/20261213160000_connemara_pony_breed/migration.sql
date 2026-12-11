-- Equoria-l3kbo: add the Connemara pony (the Irish native performance pony of the Connemara region) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Connemara pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (gray 56, bay 20, buckskin 10, black 8, chestnut 3, palomino 2, roan 1), never
-- observations and never shown to players. Not gaited. Default discipline Show Jumping.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Connemara pony',
  'Show Jumping',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.1163,"E/e":0.35,"E/E":0.5337},"A_Agouti":{"a/a":0.2105,"A/a":0.3,"A/A":0.4895},"Cr_Cream":{"n/n":0.665,"n/Cr":0.335},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.44,"G/g":0.46,"G/G":0.1},"Rn_Roan":{"rn/rn":0.9773,"Rn/rn":0.0227},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.5,"star":0.22,"strip":0.12,"blaze":0.08,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.9075,"faded":0.0925},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":79,"stdDev":7},"neck":{"mean":78,"stdDev":7},"shoulders":{"mean":85,"stdDev":7},"back":{"mean":80,"stdDev":6},"hindquarters":{"mean":87,"stdDev":6},"legs":{"mean":84,"stdDev":6},"hooves":{"mean":84,"stdDev":5},"topline":{"mean":83,"stdDev":7}},"gaits":{"walk":{"mean":80,"stdDev":7},"trot":{"mean":81,"stdDev":8},"canter":{"mean":88,"stdDev":8},"gallop":{"mean":79,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":3,"Calm":12,"Bold":12,"Steady":15,"Willing":22,"Independent":7,"Reactive":4,"Stubborn":4,"Driven":11,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
