-- Equoria-phbfq: add the Yushu Horse (Qinghai Yushu population and the Geji line) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Yushu Horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Sources and
-- targets: Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md.
-- Not gaited: the Pace 82 estimate is line-only and is not stored.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Yushu Horse',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.1,"E/e":0.45,"E/E":0.45},"A_Agouti":{"a/a":0.124,"A/a":0.45,"A/A":0.426},"Cr_Cream":{"n/n":0.96,"n/Cr":0.04},"D_Dun":{"D/nd2":0.0641,"nd2/nd2":0.9359},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.8125,"G/g":0.1775,"G/G":0.01},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.96,"TO/to":0.04},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.52,"light":0.09,"blood":0.1,"copper":0.08,"dark":0.16,"honey":0.05},"Chestnut":{"standard":0.29,"medium":0.31,"light":0.11,"golden":0.07,"dark":0.22},"Black":{"standard":0.7501,"faded":0.2499},"Palomino":{"standard":0.35,"golden":0.24,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.06},"Buckskin":{"standard":0.45,"golden":0.27,"cream":0.17,"copper":0.11},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":68,"stdDev":7},"neck":{"mean":65,"stdDev":7},"shoulders":{"mean":67,"stdDev":7},"back":{"mean":76,"stdDev":6},"hindquarters":{"mean":75,"stdDev":6},"legs":{"mean":79,"stdDev":6},"hooves":{"mean":86,"stdDev":5},"topline":{"mean":73,"stdDev":7}},"gaits":{"walk":{"mean":83,"stdDev":7},"trot":{"mean":73,"stdDev":8},"canter":{"mean":70,"stdDev":8},"gallop":{"mean":73,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":3,"Calm":18,"Bold":8,"Steady":27,"Willing":20,"Independent":7,"Reactive":3,"Stubborn":4,"Driven":1,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
