-- Equoria-gsb9w: add the Campolina (Brazilian saddle horse bred for the marcha, ABCCCampolina) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Campolina.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates, never observations and never shown to players; seal brown is carried inside bay
-- by the owner ruling of 2026-12-11, Q-DESK-672. Gaited (Marcha Batida, Marcha Picada). ON CONFLICT
-- DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Campolina',
  'Gaited',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2","D/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"alleleWeights":{"E_Extension":{"e/e":0.64,"E/e":0.32,"E/E":0.04},"A_Agouti":{"A/A":0.3526,"A/At":0.1763,"At/At":0.022,"A/a":0.1889,"At/a":0.0472,"a/a":0.213},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":0.458,"D/nd2":0.542},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9789,"G/g":0.0211},"Rn_Roan":{"rn/rn":0.9892,"Rn/rn":0.0108},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.95,"TO/to":0.05},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.18,"snip":0.14},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.3,"sock":0.24,"stocking":0.16},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":536,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Black":{"standard":0.77,"faded":0.23},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":76,"stdDev":7},"neck":{"mean":82,"stdDev":7},"shoulders":{"mean":77,"stdDev":7},"back":{"mean":78,"stdDev":6},"hindquarters":{"mean":82,"stdDev":6},"legs":{"mean":77,"stdDev":6},"hooves":{"mean":78,"stdDev":5},"topline":{"mean":80,"stdDev":7}},"gaits":{"walk":{"mean":82,"stdDev":7},"trot":{"mean":67,"stdDev":8},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":64,"stdDev":8},"gaiting":{"mean":93,"stdDev":8}},"isGaitedBreed":true,"gaitedGaitRegistry":["Marcha Batida","Marcha Picada"]},"temperamentWeights":{"Spirited":8,"Nervous":3,"Calm":14,"Bold":9,"Steady":18,"Willing":22,"Independent":7,"Reactive":5,"Stubborn":6,"Driven":6,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
