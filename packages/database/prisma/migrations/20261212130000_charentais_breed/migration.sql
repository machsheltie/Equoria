-- Equoria-0e27w: add the Charentais (Charentes half-bred riding and coach population) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Charentais.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. The historical
-- population has no period frequency table or genotype evidence: it is an Equoria
-- reconstruction (bay and black only), and its odds are game estimates, not observations.
-- Not gaited.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Charentais',
  'Pleasure Driving',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"a/a":0.3,"A/a":0.4,"A/A":0.3},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":66,"stdDev":7},"neck":{"mean":68,"stdDev":7},"shoulders":{"mean":73,"stdDev":7},"back":{"mean":72,"stdDev":6},"hindquarters":{"mean":71,"stdDev":6},"legs":{"mean":76,"stdDev":6},"hooves":{"mean":72,"stdDev":5},"topline":{"mean":71,"stdDev":7}},"gaits":{"walk":{"mean":70,"stdDev":7},"trot":{"mean":78,"stdDev":8},"canter":{"mean":69,"stdDev":8},"gallop":{"mean":67,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":4,"Calm":12,"Bold":8,"Steady":17,"Willing":18,"Independent":8,"Reactive":5,"Stubborn":5,"Driven":10,"Lazy":4,"Aggressive":1}}'::jsonb
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
