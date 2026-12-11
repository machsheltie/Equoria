-- Equoria-kbasf: add the Dutch Miniature (Dutch registry miniature horse) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Dutch Miniature.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's game
-- estimates (nine exclusive categories summing to 100, no unknown share), never observations and
-- never shown to players. Not gaited. Default discipline Pleasure Driving.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Dutch Miniature',
  'Pleasure Driving',
  '{"allowedAlleles":{"E_Extension":["E/E","E/e","e/e"],"A_Agouti":["a/a","A/a","A/A"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to","TO/TO"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp","LP/lp"],"PATN1_Pattern1":["patn1/patn1","PATN1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"alleleWeights":{"E_Extension":{"E/E":0.2,"E/e":0.472,"e/e":0.328},"A_Agouti":{"a/a":0.496,"A/a":0.45,"A/A":0.054},"Cr_Cream":{"n/n":0.87,"n/Cr":0.13},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9444,"G/g":0.0556},"Rn_Roan":{"rn/rn":0.9759,"Rn/rn":0.0241},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.9,"TO/to":0.099,"TO/TO":0.001},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":0.9765,"LP/lp":0.0235},"PATN1_Pattern1":{"patn1/patn1":0.4,"PATN1/patn1":0.6},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.22,"star":0.2,"strip":0.16,"blaze":0.24,"snip":0.18},"legsGeneralProbability":0.5,"legSpecificProbabilities":{"coronet":0.25,"pastern":0.28,"sock":0.27,"stocking":0.2},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":500,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.81,"faded":0.19},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1},"Fewspot Leopard":{"porcelain":0.6,"frosted":0.4},"Snowcap":{"cream":0.4,"porcelain":0.4,"ivory":0.2},"Leopard":{"light spotted":0.4,"freckled":0.4,"bold spotted":0.2},"Blanket":{"light blanket":0.4,"mottled blanket":0.4,"spotted blanket":0.2},"Varnish Roan":{"roan wash":0.4,"peppered":0.4,"faded":0.2},"Light Snowflake Leopard":{"light snowflake":1},"Moderate Snowflake Leopard":{"moderate snowflake":1},"Heavy Snowflake Leopard":{"heavy snowflake":1},"Light Frost Roan Varnish":{"light frost":1},"Moderate Frost Roan Varnish":{"moderate frost":1},"Heavy Frost Roan Varnish":{"heavy frost":1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":1,"frostProbabilityMultiplier":1},"ratingProfiles":{"conformation":{"head":{"mean":77,"stdDev":7},"neck":{"mean":73,"stdDev":7},"shoulders":{"mean":70,"stdDev":7},"back":{"mean":74,"stdDev":6},"hindquarters":{"mean":72,"stdDev":6},"legs":{"mean":75,"stdDev":6},"hooves":{"mean":78,"stdDev":6},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":72,"stdDev":8},"trot":{"mean":81,"stdDev":8},"canter":{"mean":67,"stdDev":8},"gallop":{"mean":60,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":7,"Nervous":4,"Calm":14,"Bold":8,"Steady":18,"Willing":21,"Independent":10,"Reactive":5,"Stubborn":7,"Driven":4,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
