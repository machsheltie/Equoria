-- Equoria-f2n3s: add the Pantaneiro (Brazilian Pantanal working horse, ABCCP breed standard) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Pantaneiro.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Embrapa sample shares turned into targets), never observations and never shown to
-- players; baia is read as buckskin and lobuna as bay-based dun (Q-DESK-707); seal brown is carried
-- inside bay by the owner ruling of 2026-12-11, Q-DESK-672. ON CONFLICT DO NOTHING keeps any
-- hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Pantaneiro',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["A/A","A/At","At/At"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2","D/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"alleleWeights":{"E_Extension":{"e/e":0.14,"E/e":0.35,"E/E":0.51},"A_Agouti":{"A/A":0.64,"A/At":0.32,"At/At":0.04},"Cr_Cream":{"n/n":0.588,"n/Cr":0.412},"D_Dun":{"nd2/nd2":0.924,"D/nd2":0.076},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.6422,"G/g":0.3578},"Rn_Roan":{"rn/rn":0.9418,"Rn/rn":0.0582},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.9934,"TO/to":0.0066},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.18,"snip":0.14},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.3,"sock":0.24,"stocking":0.16},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":512,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":72,"stdDev":7},"neck":{"mean":73,"stdDev":7},"shoulders":{"mean":75,"stdDev":7},"back":{"mean":78,"stdDev":6},"hindquarters":{"mean":79,"stdDev":6},"legs":{"mean":82,"stdDev":6},"hooves":{"mean":85,"stdDev":5},"topline":{"mean":79,"stdDev":7}},"gaits":{"walk":{"mean":83,"stdDev":7},"trot":{"mean":76,"stdDev":8},"canter":{"mean":73,"stdDev":8},"gallop":{"mean":74,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":3,"Calm":14,"Bold":11,"Steady":24,"Willing":19,"Independent":12,"Reactive":3,"Stubborn":3,"Driven":2,"Lazy":1,"Aggressive":1}}'::jsonb
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
