-- Equoria-kbwzg: add the Campeiro (Brazilian Marchador das Araucarias, ABRACCC) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Campeiro.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates, never observations and never shown to players; seal brown is carried inside bay
-- by the owner ruling of 2026-12-11, Q-DESK-672. Gaited (Marcha Batida, Marcha Picada). ON CONFLICT
-- DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Campeiro',
  'Gaited',
  '{"allowedAlleles":{"E_Extension":["E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":1},"A_Agouti":{"A/A":0.4687,"A/At":0.2344,"At/At":0.0293,"A/a":0.16,"At/a":0.04,"a/a":0.0676},"Cr_Cream":{"n/n":0.5797,"n/Cr":0.4203},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.8316,"G/g":0.1684},"Rn_Roan":{"rn/rn":0.9367,"Rn/rn":0.0633},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.18,"snip":0.14},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.3,"sock":0.24,"stocking":0.16},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":526,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Black":{"standard":0.77,"faded":0.23},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":71,"stdDev":7},"neck":{"mean":74,"stdDev":7},"shoulders":{"mean":72,"stdDev":7},"back":{"mean":77,"stdDev":6},"hindquarters":{"mean":79,"stdDev":6},"legs":{"mean":78,"stdDev":6},"hooves":{"mean":81,"stdDev":5},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":83,"stdDev":7},"trot":{"mean":68,"stdDev":8},"canter":{"mean":73,"stdDev":8},"gallop":{"mean":65,"stdDev":8},"gaiting":{"mean":91,"stdDev":8}},"isGaitedBreed":true,"gaitedGaitRegistry":["Marcha Batida","Marcha Picada"]},"temperamentWeights":{"Spirited":9,"Nervous":3,"Calm":13,"Bold":10,"Steady":17,"Willing":22,"Independent":7,"Reactive":5,"Stubborn":6,"Driven":6,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
