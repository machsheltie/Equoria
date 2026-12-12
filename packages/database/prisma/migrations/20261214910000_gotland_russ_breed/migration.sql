-- Equoria-vow01: add the Gotland Russ (Gotlandsruss, the Swedish pony trotting, riding and driving pony) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Gotland Russ.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 52 with seal brown inside it, Black 18, Chestnut 17, Buckskin 8, Palomino 4,
-- Leopard Complex 1; cream fit documented in the seed file), never observations and never shown to
-- players. Not gaited. Default discipline Harness Racing.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile") VALUES
(
  'Gotland Russ',
  'Harness Racing',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp","LP/lp","LP/LP"],"PATN1_Pattern1":["patn1/patn1","PATN1/patn1","PATN1/PATN1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.204,"E/e":0.4,"E/E":0.396},"A_Agouti":{"a/a":0.2305,"A/a":0.4104,"A/A":0.1641,"A/At":0.0821,"At/At":0.0103,"At/a":0.1026},"Cr_Cream":{"n/n":0.859,"n/Cr":0.141},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":0.99,"LP/lp":0.0098,"LP/LP":0.0002},"PATN1_Pattern1":{"patn1/patn1":0.5,"PATN1/patn1":0.4,"PATN1/PATN1":0.1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.4,"star":0.22,"strip":0.14,"blaze":0.12,"snip":0.12},"legsGeneralProbability":0.3,"legSpecificProbabilities":{"coronet":0.35,"pastern":0.3,"sock":0.2,"stocking":0.15},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":543,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Fewspot Leopard":{"porcelain":0.6,"frosted":0.4},"Snowcap":{"cream":0.4,"porcelain":0.4,"ivory":0.2},"Leopard":{"light spotted":0.5,"freckled":0.35,"bold spotted":0.15},"Blanket":{"light blanket":0.2,"mottled blanket":0.25,"spotted blanket":0.55},"Varnish Roan":{"roan wash":0.4,"peppered":0.4,"faded":0.2},"Light Snowflake Leopard":{"light snowflake":1},"Moderate Snowflake Leopard":{"moderate snowflake":1},"Heavy Snowflake Leopard":{"heavy snowflake":1},"Light Frost Roan Varnish":{"light frost":1},"Moderate Frost Roan Varnish":{"moderate frost":1},"Heavy Frost Roan Varnish":{"heavy frost":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":1,"frostProbabilityMultiplier":1},"ratingProfiles":{"conformation":{"head":{"mean":67,"stdDev":7},"neck":{"mean":68,"stdDev":7},"shoulders":{"mean":72,"stdDev":7},"back":{"mean":76,"stdDev":6},"hindquarters":{"mean":80,"stdDev":6},"legs":{"mean":83,"stdDev":6},"hooves":{"mean":86,"stdDev":5},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":80,"stdDev":7},"trot":{"mean":90,"stdDev":8},"canter":{"mean":72,"stdDev":8},"gallop":{"mean":66,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":3,"Calm":12,"Bold":10,"Steady":18,"Willing":23,"Independent":11,"Reactive":4,"Stubborn":5,"Driven":5,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
