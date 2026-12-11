-- Equoria-rx96z: add the Shandan Horse (Gansu, China) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Shandan Horse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Sources and
-- targets: Equoria-Vault/04_Research/Equoria_Eight_Asian_Horse_Breeds_2026-12-10.md.
-- Gaited breed with the Pace gait (gaiting mean 83).
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Shandan Horse',
  'Gaited',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.15,"E/e":0.45,"E/E":0.4},"A_Agouti":{"a/a":0.2353,"A/a":0.45,"A/A":0.3147},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.52,"light":0.08,"blood":0.11,"copper":0.09,"dark":0.16,"honey":0.04},"Chestnut":{"standard":0.3,"medium":0.32,"light":0.1,"golden":0.06,"dark":0.22},"Black":{"standard":0.8001,"faded":0.1999}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":75,"stdDev":7},"neck":{"mean":73,"stdDev":7},"shoulders":{"mean":77,"stdDev":7},"back":{"mean":81,"stdDev":6},"hindquarters":{"mean":78,"stdDev":6},"legs":{"mean":80,"stdDev":6},"hooves":{"mean":85,"stdDev":5},"topline":{"mean":80,"stdDev":7}},"gaits":{"walk":{"mean":81,"stdDev":7},"trot":{"mean":75,"stdDev":8},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":73,"stdDev":8},"gaiting":{"mean":83,"stdDev":9}},"isGaitedBreed":true,"gaitedGaitRegistry":["Pace"]},"temperamentWeights":{"Spirited":10,"Nervous":3,"Calm":16,"Bold":11,"Steady":23,"Willing":20,"Independent":5,"Reactive":4,"Stubborn":3,"Driven":3,"Lazy":1,"Aggressive":1}}'::jsonb
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
