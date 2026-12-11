-- Equoria-oodgh: add the Abaco Barb (the Abaco Spanish Colonial Horse, formerly feral on Great Abaco in the Bahamas) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Abaco Barb.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. The population is an
-- Equoria reconstruction; coat odds are the bead's game estimates (bay 57, roan 11, pinto 32 carried
-- by sabino), never observations and never shown to players. Not gaited. Default discipline Endurance.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Abaco Barb',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["A/A"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n","SB1/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"A/A":1},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":0.8382,"Rn/rn":0.1618},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":0.68,"SB1/n":0.32},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.45,"star":0.22,"strip":0.14,"blaze":0.1,"snip":0.09},"legsGeneralProbability":0.3,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":66,"stdDev":7},"neck":{"mean":64,"stdDev":7},"shoulders":{"mean":69,"stdDev":7},"back":{"mean":71,"stdDev":6},"hindquarters":{"mean":69,"stdDev":6},"legs":{"mean":76,"stdDev":6},"hooves":{"mean":82,"stdDev":5},"topline":{"mean":69,"stdDev":7}},"gaits":{"walk":{"mean":78,"stdDev":7},"trot":{"mean":69,"stdDev":8},"canter":{"mean":71,"stdDev":8},"gallop":{"mean":73,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":10,"Nervous":5,"Calm":8,"Bold":13,"Steady":11,"Willing":12,"Independent":15,"Reactive":7,"Stubborn":8,"Driven":8,"Lazy":2,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
