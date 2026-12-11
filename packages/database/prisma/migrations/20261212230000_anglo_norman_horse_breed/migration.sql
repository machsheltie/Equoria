-- Equoria-5xfg9: add the Anglo-Norman horse (historical Anglo-Norman riding and carriage horse) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Anglo-Norman horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (chestnut 54, bay 35, black 4, gray 3, unknown 4 spread over the families), an
-- Equoria reconstruction of a historical population, never shown to players.
-- Not gaited.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Anglo-Norman horse',
  'Show Jumping',
  '{"allowedAlleles":{"E_Extension":["E/E","E/e","e/e"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":0.2194,"E/e":0.2,"e/e":0.5806},"A_Agouti":{"a/a":0.1026,"A/a":0.45,"A/A":0.4474},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.97,"G/g":0.0294,"G/G":0.0006},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.5,"star":0.22,"strip":0.13,"blaze":0.08,"snip":0.07},"legsGeneralProbability":0.3,"legSpecificProbabilities":{"coronet":0.35,"pastern":0.3,"sock":0.2,"stocking":0.15},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":71,"stdDev":7},"neck":{"mean":74,"stdDev":7},"shoulders":{"mean":79,"stdDev":7},"back":{"mean":75,"stdDev":6},"hindquarters":{"mean":81,"stdDev":6},"legs":{"mean":75,"stdDev":6},"hooves":{"mean":71,"stdDev":5},"topline":{"mean":77,"stdDev":7}},"gaits":{"walk":{"mean":74,"stdDev":7},"trot":{"mean":83,"stdDev":8},"canter":{"mean":81,"stdDev":8},"gallop":{"mean":77,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":13,"Nervous":5,"Calm":7,"Bold":14,"Steady":12,"Willing":17,"Independent":6,"Reactive":6,"Stubborn":5,"Driven":13,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
