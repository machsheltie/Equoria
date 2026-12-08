-- Equoria-a5x2w, Morgan USA: Morgans carry W20, the white enhancer. Data only;
-- no schema change.
--
-- Owner ruling 2026-12-07 (Q-DESK-534): W20 adds white, it does not make a
-- white horse; Morgans get W20 at the real rate. The color engine now names a
-- W20/w or W20/W20 horse by its own color and adds W20's white to its markings
-- (Equoria-a5x2w), so a Morgan with W20 is never named Dominant White.
--
-- Rate: Avila et al. 2022 (Genes 13:1641) found 73 W20/N and 9 W20/W20 of 464
-- UC Davis VGL-tested Morgans, allele frequency 0.092 after removing first-degree
-- relatives. Those horses were sent in for color testing. In the same data the
-- Morgan splash (SW1) carrier share is 3.25 times the breed estimate
-- (3.9% vs 1.2%, Equoria-svj33), the strongest selection the sample shows; W20
-- is subtler, so its true share lies between 0.092 / 3.25 and 0.092. The
-- geometric middle, 0.092 / sqrt(3.25) = 0.051, gives Hardy-Weinberg weights
-- w/w 0.9006, W20/w 0.0968, W20/W20 0.0026 (about 1 Morgan in 10 carries W20).
--
-- breeds."breedGeneticProfile" for 'Morgan USA' becomes exactly the profile in
-- backend/data/breeds/Morgan USA.txt, as parseBreedSourceFile
-- (backend/seed/syncBreedGeneticProfiles.mjs) reads it. Against
-- 20261207230000_morgan_wild_bay_birth_shade only W_DominantWhite changes:
-- allowedAlleles w/w -> w/w, W20/w, W20/W20 and the weights above.
-- Existing horses keep their genotype and color: only the breed profile, used
-- for new Morgans, changes.
--
-- The whole profile is replaced rather than patched key by key, and the only
-- guard is that the row differs from the target: a row whose old profile
-- drifted from the seed file still ends on the file's profile instead of being
-- skipped. Running it again changes nothing. A database with no 'Morgan USA'
-- row (fresh, before seeding) is untouched; seeding then reads the new file.

BEGIN;

WITH src(profile) AS (VALUES ('{
  "allowedAlleles": {"E_Extension":["e/e","E/e","E/E"],"A_Agouti":["a/a","A/a","A/A","A/At","At/At","At/a"],"Cr_Cream":["n/n","n/Cr","Cr/Cr"],"D_Dun":["D/D","D/nd1","D/nd2","nd1/nd1","nd1/nd2","nd2/nd2"],"Z_Silver":["n/n","Z/n","Z/Z"],"Ch_Champagne":["n/n"],"G_Gray":["g/g","G/g","G/G"],"Rn_Roan":["rn/rn","Rn/rn"],"W_DominantWhite":["w/w","W20/w","W20/W20"],"TO_Tobiano":["to/to"],"O_FrameOvero":["n/n","O/n"],"SB1_Sabino1":["n/n"],"SW_SplashWhite":["n/n","SW1/n","SW1/SW1"],"LP_LeopardComplex":["lp/lp"],"PATN1_Pattern1":["patn1/patn1"],"EDXW":["n/n"],"MFSD12_Mushroom":["N/N"],"Prl_Pearl":["n/n"],"BR1_Brindle1":["n/n"]},
  "disallowedCombinations": {},
  "alleleWeights": {"E_Extension":{"e/e":0.32,"E/e":0.49,"E/E":0.19},"A_Agouti":{"a/a":0.293,"A/a":0.41,"A/A":0.143,"A/At":0.061,"At/At":0.006,"At/a":0.087},"Cr_Cream":{"n/n":0.919,"n/Cr":0.075,"Cr/Cr":0.006},"D_Dun":{"D/D":0.000025,"D/nd1":0.0031,"D/nd2":0.00685,"nd1/nd1":0.0961,"nd1/nd2":0.4247,"nd2/nd2":0.469225},"Z_Silver":{"n/n":0.99298,"Z/n":0.007,"Z/Z":0.00002},"Ch_Champagne":{"n/n":1},"G_Gray":{"g/g":0.99399,"G/g":0.006,"G/G":0.00001},"Rn_Roan":{"rn/rn":0.99994,"Rn/rn":0.00006},"W_DominantWhite":{"w/w":0.9006,"W20/w":0.0968,"W20/W20":0.0026},"TO_Tobiano":{"to/to":1},"O_FrameOvero":{"n/n":0.9999,"O/n":0.0001},"SB1_Sabino1":{"n/n":1},"SW_SplashWhite":{"n/n":0.9878,"SW1/n":0.012,"SW1/SW1":0.0002},"LP_LeopardComplex":{"lp/lp":1},"PATN1_Pattern1":{"patn1/patn1":1},"EDXW":{"n/n":1},"MFSD12_Mushroom":{"N/N":1},"Prl_Pearl":{"n/n":1},"BR1_Brindle1":{"n/n":1}},
  "markingBias": {"face":{"none":0.28,"star":0.26,"strip":0.16,"blaze":0.16,"snip":0.14},"legsGeneralProbability":0.45,"legSpecificProbabilities":{"coronet":0.26,"pastern":0.27,"sock":0.25,"stocking":0.22},"maxLegsMarked":4},
  "booleanModifiersPrevalence": {"sooty":0.18,"flaxen":0.12,"pangare":0.08,"rabicano":0.01},
  "appearanceTendencyMeans": {"modelVersion":1,"bayBlackDistribution":{"value":539,"status":"derived"},"sooty":{"value":408,"status":"derived"},"pangare":{"value":359,"status":"derived"},"flaxen":{"value":383,"status":"derived"}},
  "shadeBias": {"Chestnut":{"light":0.2,"standard":0.2,"medium":0.2,"dark":0.3,"golden":0.1},"Bay":{"light":0.1,"standard":0.2,"dark":0.2,"blood":0.2,"copper":0.1,"honey":0.1,"wild":0.1},"Seal Brown":{"standard":0.3,"dark":0.3,"light":0.2,"sealskin":0.2},"Black":{"standard":0.5,"faded":0.5},"Palomino":{"pale":0.2,"golden":0.2,"classic":0.2,"copper":0.2,"chocolate":0.1,"isabella":0.1},"Buckskin":{"cream":0.3,"golden":0.3,"burnished":0.3,"copper":0.1},"Smoky Black":{"faded":0.5,"rich chocolate":0.5},"Cremello":{"ice":0.5,"peachy":0.5},"Perlino":{"cream":0.5,"peachy":0.5},"Smoky Cream":{"light cream":0.5,"dark cream":0.5},"Grulla":{"silver grey":0.3,"standard":0.4,"burnished":0.3},"Red Dun":{"strawberry":0.4,"medium":0.3,"dark red":0.3},"Bay Dun":{"light":0.3,"standard":0.4,"dark":0.3},"Silver Bay":{"light":0.3,"brushed bronze":0.4,"burnished":0.3},"Silver Black":{"steel":0.5,"rich black":0.5},"Red Roan":{"rose":0.25,"cherry":0.15,"rust":0.1,"pinkish":0.2,"amber":0.2,"wine":0.1},"Blue Roan":{"steel":0.4,"cool grey":0.4,"charcoal":0.2}},
  "advancedMarkingsBias": {"bloodyShoulderProbabilityMultiplier":1,"snowflakeProbabilityMultiplier":0,"frostProbabilityMultiplier":0},
  "ratingProfiles": {"conformation":{"head":{"mean":80,"stdDev":7},"neck":{"mean":84,"stdDev":6},"shoulders":{"mean":82,"stdDev":7},"back":{"mean":80,"stdDev":7},"hindquarters":{"mean":84,"stdDev":6},"legs":{"mean":82,"stdDev":7},"hooves":{"mean":82,"stdDev":6},"topline":{"mean":70,"stdDev":8}},"gaits":{"walk":{"mean":78,"stdDev":8},"trot":{"mean":84,"stdDev":7},"canter":{"mean":82,"stdDev":7},"gallop":{"mean":78,"stdDev":8},"gaiting":null},"isGaitedBreed":false},
  "temperamentWeights": {"Spirited":12,"Nervous":4,"Calm":14,"Bold":15,"Steady":15,"Willing":12,"Independent":5,"Reactive":5,"Stubborn":4,"Driven":12,"Lazy":1,"Aggressive":1}
}'::jsonb))
UPDATE "breeds" AS b
SET "breedGeneticProfile" = src.profile
FROM src
WHERE b."name" = 'Morgan USA'
  AND b."breedGeneticProfile" IS DISTINCT FROM src.profile;

COMMIT;
