-- Equoria-23paf: add the Arabo-Friesian (Friesian-type horse with introduced Arabian blood, European Arabo-Friesian Studbook) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Arabo-Friesian.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the
-- bead's game estimates (black only, nonfading 77 / fading 23). Not gaited.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Arabo-Friesian',
  'Combined Driving',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":1},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.7,"star":0.24,"strip":0.03,"blaze":0,"snip":0.03},"legsGeneralProbability":0.05,"legSpecificProbabilities":{"coronet":0.55,"pastern":0.3,"sock":0.1,"stocking":0.05},"maxLegsMarked":1},"booleanModifiersPrevalence":{"sooty":0.1,"flaxen":0,"pangare":0.03,"rabicano":0.03},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":372,"status":"derived"},"pangare":{"value":312,"status":"derived"},"flaxen":{"value":0,"status":"derived"}},"shadeBias":{"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":78,"stdDev":7},"neck":{"mean":85,"stdDev":7},"shoulders":{"mean":78,"stdDev":7},"back":{"mean":77,"stdDev":6},"hindquarters":{"mean":80,"stdDev":6},"legs":{"mean":78,"stdDev":6},"hooves":{"mean":76,"stdDev":5},"topline":{"mean":83,"stdDev":7}},"gaits":{"walk":{"mean":79,"stdDev":7},"trot":{"mean":89,"stdDev":8},"canter":{"mean":78,"stdDev":8},"gallop":{"mean":70,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":10,"Nervous":4,"Calm":11,"Bold":11,"Steady":16,"Willing":22,"Independent":5,"Reactive":6,"Stubborn":4,"Driven":9,"Lazy":1,"Aggressive":1}}'::jsonb
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
