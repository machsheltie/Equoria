-- Equoria-fmeua: add the Bhirum Pony (Bhirum or Nigerian Pony of northern Nigeria) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Bhirum Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- low-confidence game estimates, never observations and never shown to players; seal brown is
-- carried inside bay by the owner ruling of 2026-12-11, Q-DESK-672. ON CONFLICT DO NOTHING keeps any
-- hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Bhirum Pony',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.3,"E/e":0.45,"E/E":0.25},"A_Agouti":{"a/a":0.343,"A/a":0.1577,"A/A":0.2943,"A/At":0.1472,"At/At":0.0184,"At/a":0.0394},"Cr_Cream":{"n/n":0.96,"n/Cr":0.04},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.89,"G/g":0.11},"Rn_Roan":{"rn/rn":0.9438,"Rn/rn":0.0562},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":541,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":67,"stdDev":7},"neck":{"mean":63,"stdDev":7},"shoulders":{"mean":72,"stdDev":7},"back":{"mean":72,"stdDev":7},"hindquarters":{"mean":64,"stdDev":6},"legs":{"mean":79,"stdDev":6},"hooves":{"mean":78,"stdDev":5},"topline":{"mean":69,"stdDev":7}},"gaits":{"walk":{"mean":79,"stdDev":7},"trot":{"mean":70,"stdDev":8},"canter":{"mean":66,"stdDev":8},"gallop":{"mean":67,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":3,"Calm":17,"Bold":11,"Steady":21,"Willing":16,"Independent":9,"Reactive":4,"Stubborn":6,"Driven":4,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
