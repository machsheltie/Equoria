-- Equoria-40pc8: add the Piquira (Brazilian pony, ABCC Pônei studbook) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Piquira.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (bay 28, chestnut 22, gray 14, black 13, pinto 9, palomino 5, buckskin 5, roan 4), never observations and never shown to players;
-- palomino and buckskin are fitted (cream rolls independently of base colour), see the seed file header.
-- Every bay breed carries seal brown (Q-DESK-672). Gaited (marcha registered as Amble). Default discipline Gaited.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Piquira',
  'Gaited',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.3699,"E/e":0.3,"E/E":0.3301},"A_Agouti":{"a/a":0.2826,"A/a":0.32,"A/A":0.2031,"A/At":0.1016,"At/At":0.0127,"At/a":0.08},"Cr_Cream":{"n/n":0.835,"n/Cr":0.165},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.8462,"G/g":0.1538},"Rn_Roan":{"rn/rn":0.9481,"Rn/rn":0.0519},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.91,"TO/to":0.09},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.5,"star":0.22,"strip":0.13,"blaze":0.08,"snip":0.07},"legsGeneralProbability":0.3,"legSpecificProbabilities":{"coronet":0.35,"pastern":0.3,"sock":0.2,"stocking":0.15},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":543,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":76,"stdDev":7},"neck":{"mean":75,"stdDev":7},"shoulders":{"mean":76,"stdDev":7},"back":{"mean":76,"stdDev":6},"hindquarters":{"mean":76,"stdDev":6},"legs":{"mean":78,"stdDev":6},"hooves":{"mean":80,"stdDev":5},"topline":{"mean":77,"stdDev":7}},"gaits":{"walk":{"mean":78,"stdDev":7},"trot":{"mean":66,"stdDev":8},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":70,"stdDev":8},"gaiting":{"mean":88,"stdDev":8}},"isGaitedBreed":true,"gaitedGaitRegistry":["Amble"]},"temperamentWeights":{"Spirited":11,"Nervous":4,"Calm":16,"Bold":8,"Steady":22,"Willing":24,"Independent":5,"Reactive":3,"Stubborn":3,"Driven":2,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
