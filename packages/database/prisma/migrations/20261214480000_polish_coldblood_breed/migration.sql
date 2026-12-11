-- Equoria-dkjto: add the Polish Coldblood (Polski kon zimnokrwisty, the Polish draft studbook) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Polish Coldblood.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (chestnut 39, bay 32, black 18, roan 6, gray 4, pinto 1; seal brown carried inside bay by
-- the owner ruling of 2026-12-11, Q-DESK-672), never observations and never shown to players. ON CONFLICT
-- DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Polish Coldblood',
  'Combined Driving',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.4382,"E/e":0.3,"E/E":0.2618},"A_Agouti":{"a/a":0.36,"A/a":0.24,"At/a":0.06,"A/A":0.2176,"A/At":0.1088,"At/At":0.0136},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9596,"G/g":0.0404},"Rn_Roan":{"rn/rn":0.9368,"Rn/rn":0.0632},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.99,"TO/to":0.01},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":544,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":71,"stdDev":7},"neck":{"mean":79,"stdDev":7},"shoulders":{"mean":76,"stdDev":7},"back":{"mean":80,"stdDev":6},"hindquarters":{"mean":86,"stdDev":6},"legs":{"mean":81,"stdDev":6},"hooves":{"mean":82,"stdDev":5},"topline":{"mean":82,"stdDev":7}},"gaits":{"walk":{"mean":81,"stdDev":7},"trot":{"mean":73,"stdDev":8},"canter":{"mean":65,"stdDev":8},"gallop":{"mean":58,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":5,"Nervous":2,"Calm":23,"Bold":8,"Steady":28,"Willing":19,"Independent":5,"Reactive":2,"Stubborn":3,"Driven":2,"Lazy":2,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
