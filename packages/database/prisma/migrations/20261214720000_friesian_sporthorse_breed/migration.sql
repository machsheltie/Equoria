-- Equoria-l58we: add the Friesian Sporthorse (Friesian Sporthorse Association sport-cross books; distinct from the purebred Friesian) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Friesian Sporthorse.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (black 63, bay 22, tobiano 10, chestnut 3, grey 2), never observations and never
-- shown to players. Seal brown is on top of the bay share (owner ruling 2026-12-11, Q-DESK-672).
-- ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Friesian Sporthorse',
  'Dressage',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to","TO/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"disallowedCombinations":{},"alleleWeights":{"E_Extension":{"e/e":0.0341,"E/e":0.3,"E/E":0.6659},"A_Agouti":{"a/a":0.7412,"A/a":0.103,"A/A":0.0832,"A/At":0.0416,"At/At":0.0052,"At/a":0.0258},"Cr_Cream":{"n/n":1},"D_Dun":{"nd2/nd2":1},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9778,"G/g":0.0222},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":0.9,"TO/to":0.1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.7,"star":0.24,"strip":0.03,"blaze":0,"snip":0.03},"legsGeneralProbability":0.05,"legSpecificProbabilities":{"coronet":0.55,"pastern":0.3,"sock":0.1,"stocking":0.05},"maxLegsMarked":1},"booleanModifiersPrevalence":{"sooty":0.1,"flaxen":0,"pangare":0.03,"rabicano":0.03},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":555,"status":"derived"},"sooty":{"value":372,"status":"derived"},"pangare":{"value":312,"status":"derived"},"flaxen":{"value":0,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.49,"light":0.09,"blood":0.12,"copper":0.09,"dark":0.16,"honey":0.05},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21},"Black":{"standard":0.77,"faded":0.23}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":77,"stdDev":7},"neck":{"mean":87,"stdDev":6},"shoulders":{"mean":81,"stdDev":7},"back":{"mean":78,"stdDev":7},"hindquarters":{"mean":82,"stdDev":6},"legs":{"mean":80,"stdDev":6},"hooves":{"mean":78,"stdDev":6},"topline":{"mean":86,"stdDev":7}},"gaits":{"walk":{"mean":81,"stdDev":7},"trot":{"mean":90,"stdDev":7},"canter":{"mean":83,"stdDev":8},"gallop":{"mean":74,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":8,"Nervous":3,"Calm":13,"Bold":9,"Steady":15,"Willing":23,"Independent":7,"Reactive":5,"Stubborn":5,"Driven":10,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
