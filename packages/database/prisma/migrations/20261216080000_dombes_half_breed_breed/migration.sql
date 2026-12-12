-- Equoria-le8fn: add the Dombes half-breed (Demi-sang de la Dombes, an extinct French regional half-bred saddle and
-- cavalry type, an Equoria reconstruction of a historical population) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Dombes half-breed.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Unknown 100, split per the Q-DESK-660 default A: Bay 50, Chestnut 25, Black 15, Gray 10;
-- Seal Brown comes from the Q-DESK-672 rule, see the seed header), never observations and never shown
-- to players. Not gaited; default discipline Cross Country.
-- ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Dombes half-breed',
  'Cross Country',
  '{"allowedAlleles":{"E_Extension":["E/E","E/e","e/e"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"E/E":0.2,"E/e":0.5222,"e/e":0.2778},"A_Agouti":{"a/a":0.2308,"A/a":0.4101,"A/A":0.1641,"A/At":0.0821,"At/At":0.0103,"At/a":0.1026},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9,"G/g":0.1},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.24,"strip":0.16,"blaze":0.14,"snip":0.16},"legsGeneralProbability":0.45,"legSpecificProbabilities":{"coronet":0.28,"pastern":0.28,"sock":0.26,"stocking":0.18},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":543,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":62,"stdDev":7},"neck":{"mean":67,"stdDev":7},"shoulders":{"mean":68,"stdDev":7},"back":{"mean":73,"stdDev":6},"hindquarters":{"mean":75,"stdDev":6},"legs":{"mean":77,"stdDev":6},"hooves":{"mean":76,"stdDev":6},"topline":{"mean":71,"stdDev":7}},"gaits":{"walk":{"mean":75,"stdDev":8},"trot":{"mean":72,"stdDev":8},"canter":{"mean":74,"stdDev":8},"gallop":{"mean":71,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":9,"Nervous":5,"Calm":10,"Bold":12,"Steady":17,"Willing":17,"Independent":9,"Reactive":5,"Stubborn":6,"Driven":8,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
