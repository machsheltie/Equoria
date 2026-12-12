-- Equoria-lkcx0: add the Batak pony (small North Sumatran horse of the Batak uplands) as a playable breed. Data only; no schema change.
--
-- One breed data set (owner ruling 2026-10-22): the profile below is the seed file
-- backend/data/breeds/Batak pony.txt, parsed the way
-- backend/seed/syncBreedGeneticProfiles.mjs --insert-missing stores it. Coat odds are the bead's
-- game estimates (Bay 51, Chestnut 19, Black 10, Gray 9, Dun 6, Unknown 5 left out; seal brown inside
-- Bay and Seal Dun inside Dun by the Q-DESK-672 rule), never observations and never shown to players.
-- Not gaited; default discipline Endurance. ON CONFLICT DO NOTHING keeps any hand-edited row.

BEGIN;

INSERT INTO "breeds" ("name", "defaultTrait", "breedGeneticProfile")
VALUES (
  'Batak pony',
  'Endurance',
  '{"allowedAlleles":{"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n"],"D_Dun":["D/nd2","nd2/nd2"],"Z_Silver":["n/n"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g"],"Rn_Roan":["rn/rn"],"W_DominantWhite":["w/w"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},"alleleWeights":{"E_Extension":{"e/e":0.2375,"E/e":0.4,"E/E":0.3625},"A_Agouti":{"A/A":0.2675,"A/At":0.1338,"At/At":0.0168,"A/a":0.3344,"At/a":0.0836,"a/a":0.1639},"Cr_Cream":{"n/n":1},"D_Dun":{"D/nd2":0.0698,"nd2/nd2":0.9302},"Z_Silver":{"n/n":1},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.9053,"G/g":0.0947},"Rn_Roan":{"rn/rn":1},"W_DominantWhite":{"w/w":1},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":1},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":1},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},"markingBias":{"face":{"none":0.3,"star":0.22,"strip":0.16,"blaze":0.18,"snip":0.14},"legsGeneralProbability":0.4,"legSpecificProbabilities":{"coronet":0.3,"pastern":0.3,"sock":0.24,"stocking":0.16},"maxLegsMarked":4},"booleanModifiersPrevalence":{"sooty":0.25,"flaxen":0.08,"pangare":0.15,"rabicano":0.05},"appearanceTendencyMeans":{"modelVersion":1,"bayBlackDistribution":{"value":538,"status":"derived"},"sooty":{"value":433,"status":"derived"},"pangare":{"value":396,"status":"derived"},"flaxen":{"value":359,"status":"derived"}},"shadeBias":{"Bay":{"standard":0.45,"light":0.04,"blood":0.08,"copper":0.06,"dark":0.34,"honey":0.03},"Black":{"standard":0.77,"faded":0.23},"Bay Dun":{"standard":1},"Red Dun":{"standard":1},"Grulla":{"standard":1},"Seal Brown":{"standard":0.143,"dark":0.143,"light":0.143,"sealskin":0.143,"black":0.143,"mahogany":0.143,"chocolate":0.143},"Chestnut":{"standard":0.29,"medium":0.32,"light":0.11,"golden":0.07,"dark":0.21}},"advancedMarkingsBias":{"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},"ratingProfiles":{"conformation":{"head":{"mean":66,"stdDev":7},"neck":{"mean":62,"stdDev":7},"shoulders":{"mean":66,"stdDev":7},"back":{"mean":71,"stdDev":6},"hindquarters":{"mean":70,"stdDev":6},"legs":{"mean":77,"stdDev":6},"hooves":{"mean":81,"stdDev":5},"topline":{"mean":69,"stdDev":7}},"gaits":{"walk":{"mean":80,"stdDev":7},"trot":{"mean":73,"stdDev":8},"canter":{"mean":66,"stdDev":8},"gallop":{"mean":72,"stdDev":8},"gaiting":null},"isGaitedBreed":false},"temperamentWeights":{"Spirited":11,"Nervous":4,"Calm":9,"Bold":14,"Steady":17,"Willing":14,"Independent":13,"Reactive":6,"Stubborn":6,"Driven":4,"Lazy":1,"Aggressive":1}}'
)
ON CONFLICT ("name") DO NOTHING;

COMMIT;
