-- Equoria-dkjwv: add the Petiso Argentino (the registered Argentine Petiso pony umbrella) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Petiso Argentino.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (bay 28, chestnut 23, black 12, gray 10, tobiano 10, overo or painted 7, buckskin 5,
-- palomino 3, roan 2; seal brown carried inside bay by the owner ruling of 2026-12-11, Q-DESK-672),
-- never observations and never shown to players. ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Petiso Argentino',
  'Gymkhana',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n","O/n"],"SB1_Sabino1":["n/n","SB1/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{"O_FrameOvero":["O/O"]},"alleleWeights":{"E_Extension":{"e/e":0.3732,"E/e":0.3,"E/E":0.3268},"A_Agouti":{"a/a":0.2697,"A/a":0.2921,"At/a":0.073,"A/A":0.2337,"A/At":0.1169,"At/At":0.0146},"Cr_Cream":{"n/n":0.863,"n/Cr":0.137},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.8795,"G/g":0.1205},"Rn_Roan":{"rn/rn":0.9726,"Rn/rn":0.0274},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.9,"TO/to":0.1},"O_FrameOvero":{"n/n":0.9556,"O/n":0.0444},"SB1_Sabino1":{"n/n":0.9651,"SB1/n":0.0349},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.18,"snip":0.14},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.3,"sock":0.24,"stocking":0.16},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":542,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":73,"stdDev":7},"neck":{"mean":72,"stdDev":7},"shoulders":{"mean":74,"stdDev":7},"back":{"mean":75,"stdDev":6},"hindquarters":{"mean":78,"stdDev":6},"legs":{"mean":76,"stdDev":6},"hooves":{"mean":76,"stdDev":5},"topline":{"mean":76,"stdDev":7}},"gaits":{"walk":{"mean":77,"stdDev":7},"trot":{"mean":76,"stdDev":8},"canter":{"mean":77,"stdDev":8},"gallop":{"mean":79,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":17,"Nervous":5,"Calm":11,"Bold":13,"Steady":15,"Willing":17,"Independent":7,"Reactive":5,"Stubborn":4,"Driven":4,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
