-- Equoria-wusnv: add the Cavallo Romano della Maremma Laziale (Lazio butteri horse, separate from the Maremmano) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Cavallo Romano della Maremma Laziale.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 52, Black 21, Chestnut 15, Grey 12; seal brown inside Bay by the Q-DESK-672
-- rule), never observations and never shown to players. Not gaited; default discipline Team Penning.
-- ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Cavallo Romano della Maremma Laziale',
  'Team Penning',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.1705,"E/e":0.45,"E/E":0.3795},"A_Agouti":{"a/a":0.2877,"A/a":0.24,"A/A":0.2639,"A/At":0.1319,"At/At":0.0165,"At/a":0.06},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.88,"G/g":0.12},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.6,"star":0.17,"strip":0.1,"blaze":0.05,"snip":0.08},"legsGeneralProbability":0.2,"legSpecificProbabilities":{"coronet":0.45,"pastern":0.3,"sock":0.15,"stocking":0.1},"maxLegsMarked":2},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":541,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":69,"stdDev":7},"neck":{"mean":75,"stdDev":7},"shoulders":{"mean":75,"stdDev":7},"back":{"mean":77,"stdDev":6},"hindquarters":{"mean":81,"stdDev":6},"legs":{"mean":83,"stdDev":6},"hooves":{"mean":81,"stdDev":5},"topline":{"mean":75,"stdDev":7}},"gaits":{"walk":{"mean":81,"stdDev":7},"trot":{"mean":75,"stdDev":8},"canter":{"mean":82,"stdDev":8},"gallop":{"mean":79,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":10,"Nervous":3,"Calm":10,"Bold":18,"Steady":14,"Willing":20,"Independent":7,"Reactive":5,"Stubborn":5,"Driven":6,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
