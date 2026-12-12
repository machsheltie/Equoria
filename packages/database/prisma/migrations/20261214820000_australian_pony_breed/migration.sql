-- Equoria-qb08e: add the Australian Pony (Australian Pony Stud Book Society purebred population) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Australian Pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (grey 42, bay 21 with seal brown inside it, chestnut 15, black 9, palomino 4,
-- tobiano pinto 3, buckskin 3, roan 2, dun 1), never observations and never shown to players; cream
-- is fitted (it rolls independently of base colour), see the seed file header.
-- Not gaited. Default discipline Hunter.
--
-- The row is inserted only when no breed of that name exists (ON CONFLICT DO NOTHING),
-- so running it again, or on a database where the sync script already inserted the
-- breed, changes nothing. No horses row is touched. The starter-stat means live in
-- backend/data/breedStarterStats.json, not in the database.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile") VALUES
(
  'Australian Pony',
  'Hunter',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.3494,"E/e":0.3,"E/E":0.3506},"A_Agouti":{"a/a":0.266,"A/a":0.2832,"A/A":0.2432,"A/At":0.1216,"At/At":0.0152,"At/a":0.0708},"Cr_Cream":{"n/n":0.842,"n/Cr":0.158},"D_Dun":{"D/nd2":0.0189,"nd2/nd2":0.9811},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.567,"G/g":0.4,"G/G":0.033},"Rn_Roan":{"rn/rn":0.9636,"Rn/rn":0.0364},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.97,"TO/to":0.03},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.5,"star":0.2,"strip":0.12,"blaze":0.1,"snip":0.08},"legsGeneralProbability":0.3,"legSpecificProbabilities":{"coronet":0.38,"pastern":0.3,"sock":0.19,"stocking":0.13},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.1,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":541,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":372,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.82,"faded":0.18},"Palomino":{"standard":0.35,"golden":0.25,"light":0.15,"dark":0.12,"chocolate":0.08,"isabella":0.05},"Buckskin":{"standard":0.45,"golden":0.28,"cream":0.17,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Grulla":{"silver grey":0.3,"standard":0.4,"burnished":0.3},"Red Dun":{"strawberry":0.4,"medium":0.3,"dark red":0.3},"Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":79,"stdDev":7},"neck":{"mean":75,"stdDev":7},"shoulders":{"mean":77,"stdDev":7},"back":{"mean":76,"stdDev":6},"hindquarters":{"mean":76,"stdDev":6},"legs":{"mean":77,"stdDev":6},"hooves":{"mean":80,"stdDev":5},"topline":{"mean":76,"stdDev":7}},"gaits":{"walk":{"mean":76,"stdDev":7},"trot":{"mean":80,"stdDev":8},"canter":{"mean":76,"stdDev":8},"gallop":{"mean":66,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":4,"Calm":16,"Bold":10,"Steady":16,"Willing":21,"Independent":6,"Reactive":5,"Stubborn":5,"Driven":7,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
