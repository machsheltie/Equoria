-- Equoria-9t04m: add the Skyros Pony (small Greek pony of the island of Skyros, conservation herds) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Skyros Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 55, Brown 20 mapped to Seal Brown by the At split and fit to 15 with Bay 60,
-- Gray 12, Chestnut 10, Dun 3), never observations and never shown to players. Not gaited; default
-- discipline Pleasure Driving.
-- ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Skyros Pony',
  'Pleasure Driving',
  '{"allowedAlleles":{"E_Extension":["E/E","e/e"],"A_Agouti":["A/a","At/a"],"Cr_Cream":["n/n"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":0.8824,"e/e":0.1176},"A_Agouti":{"A/a":0.8,"At/a":0.2},"Cr_Cream":{"n/n":1},"D_Dun":{"D/nd2":0.0341,"nd2/nd2":0.9659},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"G/g":0.12,"g/g":0.88},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":544,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Bay Dun":{"standard":1},"Red Dun":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":75,"stdDev":7},"neck":{"mean":72,"stdDev":7},"shoulders":{"mean":71,"stdDev":7},"back":{"mean":75,"stdDev":6},"hindquarters":{"mean":74,"stdDev":6},"legs":{"mean":79,"stdDev":6},"hooves":{"mean":83,"stdDev":5},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":80,"stdDev":7},"trot":{"mean":73,"stdDev":8},"canter":{"mean":69,"stdDev":8},"gallop":{"mean":68,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":9,"Nervous":4,"Calm":14,"Bold":12,"Steady":22,"Willing":17,"Independent":13,"Reactive":3,"Stubborn":3,"Driven":1,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
