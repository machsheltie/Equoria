-- Equoria-3wzc2: add the German Classic Pony (Deutsches Classic Pony) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/German Classic Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (chestnut 56, palomino 16, bay 10, black 8, tobiano 5, grey 3, leopard 2), never
-- observations and never shown to players. Every bay breed carries seal brown (Q-DESK-672).
-- Not gaited. Default discipline Pleasure Driving.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'German Classic Pony',
  'Pleasure Driving',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp","LP/lp"],"PATN1_Pattern1":["patn1/patn1","PATN1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.8,"E/e":0.17,"E/E":0.03},"A_Agouti":{"a/a":0.4444,"A/a":0.16,"A/A":0.2276,"A/At":0.1138,"At/At":0.0142,"At/a":0.04},"Cr_Cream":{"n/n":0.7778,"n/Cr":0.2222},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9684,"G/g":0.0316},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.95,"TO/to":0.05},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":0.9783,"LP/lp":0.0217},"PATN1_Pattern1":{"patn1/patn1":0.5,"PATN1/patn1":0.5},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.55,"star":0.2,"strip":0.12,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.25,"legSpecificProbabilities":{"coronet":0.4,"pastern":0.3,"sock":0.18,"stocking":0.12},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":546,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Fewspot Leopard":{"porcelain":0.6,"frosted":0.4},"Snowcap":{"cream":0.4,"porcelain":0.4,"ivory":0.2},"Leopard":{"light spotted":0.5,"freckled":0.35,"bold spotted":0.15},"Blanket":{"light blanket":0.2,"mottled blanket":0.25,"spotted blanket":0.55},"Varnish Roan":{"roan wash":0.4,"peppered":0.4,"faded":0.2},"Light Snowflake Leopard":{"light snowflake":1},"Moderate Snowflake Leopard":{"moderate snowflake":1},"Heavy Snowflake Leopard":{"heavy snowflake":1},"Light Frost Roan Varnish":{"light frost":1},"Moderate Frost Roan Varnish":{"moderate frost":1},"Heavy Frost Roan Varnish":{"heavy frost":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":1,"frostProbabilityMultiplier":1},"ratingProfiles":{"conformation":{"head":{"mean":72,"stdDev":7},"neck":{"mean":70,"stdDev":7},"shoulders":{"mean":71,"stdDev":7},"back":{"mean":74,"stdDev":6},"hindquarters":{"mean":74,"stdDev":6},"legs":{"mean":79,"stdDev":6},"hooves":{"mean":82,"stdDev":5},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":76,"stdDev":7},"trot":{"mean":83,"stdDev":8},"canter":{"mean":73,"stdDev":8},"gallop":{"mean":65,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":3,"Calm":14,"Bold":9,"Steady":19,"Willing":22,"Independent":10,"Reactive":4,"Stubborn":6,"Driven":4,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
