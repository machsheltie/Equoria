-- Equoria-0v61k: add the Hucul pony (Carpathian mountain horse; also Hutsul, Huzul) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Hucul pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (bay 51, tobiano 22, dun 16, black 7, chestnut 4), never shown to players.
-- Not gaited.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Hucul pony',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.0645,"E/e":0.5355,"E/E":0.4},"A_Agouti":{"a/a":0.1207,"A/a":0.55,"A/A":0.3293},"Cr_Cream":{"n/n":1},"D_Dun":{"D/nd2":0.2051,"nd2/nd2":0.7949},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.78,"TO/to":0.22},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":70,"stdDev":7},"neck":{"mean":67,"stdDev":7},"shoulders":{"mean":68,"stdDev":7},"back":{"mean":78,"stdDev":6},"hindquarters":{"mean":76,"stdDev":6},"legs":{"mean":83,"stdDev":6},"hooves":{"mean":88,"stdDev":5},"topline":{"mean":71,"stdDev":7}},"gaits":{"walk":{"mean":84,"stdDev":7},"trot":{"mean":73,"stdDev":8},"canter":{"mean":67,"stdDev":8},"gallop":{"mean":62,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":5,"Nervous":2,"Calm":12,"Bold":14,"Steady":22,"Willing":20,"Independent":13,"Reactive":3,"Stubborn":4,"Driven":4,"Lazy":1,"Aggressive":0}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
