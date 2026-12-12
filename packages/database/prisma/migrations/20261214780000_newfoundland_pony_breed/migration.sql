-- Equoria-ntarr: add the Newfoundland pony (Canadian native pony) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Newfoundland pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 41, Black 24, Chestnut 14, Gray 6, Dun 7, Roan 7, White 1; seal brown inside
-- Bay, Seal Dun inside Dun and Seal Brown Roan inside Roan by the Q-DESK-672 rule), never observations
-- and never shown to players. Not gaited; default discipline Pleasure Driving. ON CONFLICT DO NOTHING
-- keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Newfoundland pony',
  'Pleasure Driving',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w","W4/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{"W_DominantWhite":["W4/W4"]},"alleleWeights":{"E_Extension":{"e/e":0.1772,"E/e":0.4,"E/E":0.4228},"A_Agouti":{"A/A":0.2019,"A/At":0.1009,"At/At":0.0126,"A/a":0.2523,"At/a":0.0631,"a/a":0.3692},"Cr_Cream":{"n/n":1},"D_Dun":{"D/nd2":0.0814,"nd2/nd2":0.9186},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9394,"G/g":0.0606},"Rn_Roan":{"rn/rn":0.9247,"Rn/rn":0.0753},"W_DominantWhite":{"w/w":0.99,"W4/w":0.01},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.18,"snip":0.14},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.3,"sock":0.24,"stocking":0.16},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":545,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Black":{"standard":0.77,"faded":0.23},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":69,"stdDev":7},"neck":{"mean":67,"stdDev":7},"shoulders":{"mean":69,"stdDev":7},"back":{"mean":77,"stdDev":6},"hindquarters":{"mean":76,"stdDev":6},"legs":{"mean":82,"stdDev":6},"hooves":{"mean":89,"stdDev":5},"topline":{"mean":72,"stdDev":7}},"gaits":{"walk":{"mean":85,"stdDev":7},"trot":{"mean":75,"stdDev":8},"canter":{"mean":66,"stdDev":8},"gallop":{"mean":60,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":4,"Nervous":2,"Calm":21,"Bold":10,"Steady":25,"Willing":21,"Independent":9,"Reactive":3,"Stubborn":2,"Driven":2,"Lazy":1,"Aggressive":0}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
