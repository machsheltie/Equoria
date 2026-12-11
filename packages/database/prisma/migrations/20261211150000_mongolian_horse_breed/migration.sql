-- Equoria-7jp1f: add the Mongolian Horse (the native Mongol population of Mongolia) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Mongolian Horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Sources and
-- targets: Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md.
-- Distinct from the existing 'Chinese Mongolian' and 'Abaga' breeds.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Mongolian Horse',
  'Racing',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd1","D/nd2","nd1/nd1","nd1/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.3,"E/e":0.42,"E/E":0.28},"A_Agouti":{"a/a":0.3143,"A/a":0.45,"A/A":0.2357},"Cr_Cream":{"n/n":0.815,"n/Cr":0.185},"D_Dun":{"D/nd1":0.085,"D/nd2":0.17,"nd1/nd1":0.08,"nd1/nd2":0.12,"nd2/nd2":0.545},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.8975,"G/g":0.0975,"G/G":0.005},"Rn_Roan":{"rn/rn":0.9881,"Rn/rn":0.0119},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.937,"TO/to":0.063},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.46,"light":0.11,"blood":0.11,"copper":0.09,"dark":0.18,"honey":0.05},"Chestnut":{"standard":0.28,"medium":0.3,"light":0.12,"golden":0.08,"dark":0.22},"Black":{"standard":0.7504,"faded":0.2496},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.1222,"chocolate":0.0778,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.27,"cream":0.17,"copper":0.11},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":65,"stdDev":7},"neck":{"mean":66,"stdDev":7},"shoulders":{"mean":69,"stdDev":7},"back":{"mean":73,"stdDev":6},"hindquarters":{"mean":75,"stdDev":6},"legs":{"mean":81,"stdDev":6},"hooves":{"mean":85,"stdDev":5},"topline":{"mean":72,"stdDev":7}},"gaits":{"walk":{"mean":79,"stdDev":7},"trot":{"mean":71,"stdDev":8},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":80,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":12,"Nervous":5,"Calm":10,"Bold":15,"Steady":20,"Willing":10,"Independent":15,"Reactive":4,"Stubborn":4,"Driven":3,"Lazy":1,"Aggressive":1}}'::jsonb
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
