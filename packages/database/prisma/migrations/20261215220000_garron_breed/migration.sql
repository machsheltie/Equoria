-- Equoria-9mkgj: add the Garron (the working Highland garron, a historical Scottish hill-work type modeled as an Equoria reconstruction) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Garron.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 65, Unknown 35 split per the Q-DESK-660 default A: Bay 82.5, Chestnut 8.75, Black 5.25,
-- Gray 3.5; Seal Brown comes from the Q-DESK-672 rule, see the seed header), never observations and never
-- shown to players. Not gaited; default discipline Endurance.
-- ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Garron',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["E/E","E/e","e/e"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":0.2,"E/e":0.7093,"e/e":0.0907},"A_Agouti":{"a/a":0.0598,"A/a":0.5014,"A/A":0.2006,"A/At":0.1003,"At/At":0.0125,"At/a":0.1254},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.965,"G/g":0.035},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.24,"strip":0.16,"blaze":0.14,"snip":0.16},"legsGeneralProbability":0.45,"legSpecificProbabilities":{"coronet":0.28,"pastern":0.28,"sock":0.26,"stocking":0.18},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":538,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":61,"stdDev":7},"neck":{"mean":65,"stdDev":7},"shoulders":{"mean":67,"stdDev":7},"back":{"mean":78,"stdDev":6},"hindquarters":{"mean":80,"stdDev":6},"legs":{"mean":84,"stdDev":6},"hooves":{"mean":87,"stdDev":6},"topline":{"mean":73,"stdDev":7}},"gaits":{"walk":{"mean":81,"stdDev":8},"trot":{"mean":72,"stdDev":8},"canter":{"mean":66,"stdDev":8},"gallop":{"mean":62,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":5,"Nervous":3,"Calm":13,"Bold":11,"Steady":24,"Willing":16,"Independent":13,"Reactive":4,"Stubborn":7,"Driven":3,"Lazy":0,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
