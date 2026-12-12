-- Equoria-f9ys0: add the Sandalwood Pony (Sandelwood pony of Sumba, Indonesia) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Sandalwood Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay, Chestnut, Black, Cremello appearance mapped to double cream, Brown mapped to Seal
-- Brown by the At split, Palomino, Gray, White mapped to dominant white W4/w, Skewbald mapped to tobiano,
-- Roan), never observations and never shown to players; the seed header states each mapping and its cost.
-- Not gaited; default discipline Racing. ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Sandalwood Pony',
  'Racing',
  '{"allowedAlleles":{"E_Extension":["E/E","e/e"],"A_Agouti":["a/a","A/a","At/a"],"Cr_Cream":["n/n","n/Cr","Cr/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w","W4/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{"W_DominantWhite":["W4/W4"]},"alleleWeights":{"E_Extension":{"E/E":0.6731,"e/e":0.3269},"A_Agouti":{"a/a":0.3064,"A/a":0.5549,"At/a":0.1387},"Cr_Cream":{"n/n":0.7134,"n/Cr":0.1348,"Cr/Cr":0.1518},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9293,"G/g":0.0707},"Rn_Roan":{"rn/rn":0.9879,"Rn/rn":0.0121},"W_DominantWhite":{"w/w":0.9804,"W4/w":0.0196},"TO_Tobiano":{"to/to":0.99,"TO/to":0.01},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":550,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":73,"stdDev":7},"neck":{"mean":73,"stdDev":7},"shoulders":{"mean":75,"stdDev":7},"back":{"mean":75,"stdDev":6},"hindquarters":{"mean":79,"stdDev":6},"legs":{"mean":78,"stdDev":6},"hooves":{"mean":81,"stdDev":5},"topline":{"mean":78,"stdDev":7}},"gaits":{"walk":{"mean":77,"stdDev":7},"trot":{"mean":74,"stdDev":8},"canter":{"mean":76,"stdDev":8},"gallop":{"mean":84,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":15,"Nervous":6,"Calm":9,"Bold":15,"Steady":15,"Willing":13,"Independent":10,"Reactive":6,"Stubborn":4,"Driven":5,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
