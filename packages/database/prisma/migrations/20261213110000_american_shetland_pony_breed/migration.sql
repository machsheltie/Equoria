-- Equoria-fpsmw: add the American Shetland Pony (the United States Shetland Pony registry population, Classic and Modern types) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/American Shetland Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (bay 24, chestnut 22, black 17, gray 6, tobiano pinto 18, palomino 4, buckskin 4,
-- roan 2, dun 2, silver 1), never observations and never shown to players; cream is fitted
-- (it rolls independently of base colour), see the seed file header.
-- Not gaited. Default discipline Fine Harness.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile") VALUES
(
  'American Shetland Pony',
  'Fine Harness',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n","Z/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.3611,"E/e":0.3,"E/E":0.3389},"A_Agouti":{"a/a":0.3778,"A/a":0.3,"A/A":0.3222},"Cr_Cream":{"n/n":0.852,"n/Cr":0.148},"D_Dun":{"D/nd2":0.027,"nd2/nd2":0.973},"Z_Silver":{"n/n":0.9783,"Z/n":0.0217},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9268,"G/g":0.0732},"Rn_Roan":{"rn/rn":0.9737,"Rn/rn":0.0263},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.82,"TO/to":0.18},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.5,"star":0.2,"strip":0.12,"blaze":0.1,"snip":0.08},"legsGeneralProbability":0.3,"legSpecificProbabilities":{"coronet":0.38,"pastern":0.3,"sock":0.19,"stocking":0.13},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.1,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.82,"faded":0.18},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Grulla":{"silver grey":0.3,"standard":0.4,"burnished":0.3},"Red Dun":{"strawberry":0.4,"medium":0.3,"dark red":0.3},"Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Grulla":{"icy":0.3,"gunmetal":0.4,"shadow":0.3},"Silver Buckskin":{"frosted":0.3,"golden":0.4,"burnished":0.3},"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":75,"stdDev":7},"neck":{"mean":75,"stdDev":7},"shoulders":{"mean":74,"stdDev":7},"back":{"mean":70,"stdDev":6},"hindquarters":{"mean":75,"stdDev":6},"legs":{"mean":73,"stdDev":6},"hooves":{"mean":76,"stdDev":5},"topline":{"mean":72,"stdDev":7}},"gaits":{"walk":{"mean":72,"stdDev":7},"trot":{"mean":84,"stdDev":8},"canter":{"mean":66,"stdDev":8},"gallop":{"mean":57,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":10,"Nervous":5,"Calm":11,"Bold":8,"Steady":15,"Willing":18,"Independent":10,"Reactive":5,"Stubborn":8,"Driven":7,"Lazy":2,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
