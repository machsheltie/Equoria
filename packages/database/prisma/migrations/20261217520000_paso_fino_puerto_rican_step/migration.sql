-- Equoria-hnino (Q-DESK-673 A, Q-DESK-682 B). The existing Paso Fino stands for the Puerto Rican Paso Fino. One small
-- step in the research's direction (no family moves more than 5 points of the breed's starting horses): gray 10 -> 13
-- per cent, chestnut base 27.0 -> 27.84, black base 15.75 -> 16.56, bay base (Seal Brown included) 47.25 -> 42.60, roan
-- 2.7 -> 1.74. The Seal Brown 20 per cent split of the A weights stays exact. The derived bay-black tendency mean
-- follows the new A weights (543 -> 544). Conformation and gait means and the temperament weights take the research
-- values. Data only and idempotent: it sets absolute values for these keys, so it is safe to run again. Existing horses
-- keep their coats and scores.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"E_Extension":{"e/e":0.32,"E/e":0.41,"E/E":0.27},"A_Agouti":{"a/a":0.28,"A/a":0.3456,"A/A":0.18432,"A/At":0.09216,"At/At":0.01152,"At/a":0.0864},"G_Gray":{"g/g":0.87,"G/g":0.13},"Rn_Roan":{"rn/rn":0.98,"Rn/rn":0.02}}'::jsonb,
  'appearanceTendencyMeans',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
        THEN "breedGeneticProfile" -> 'appearanceTendencyMeans'
        ELSE '{}'::jsonb
      END || '{"bayBlackDistribution":{"value":544,"status":"derived"}}'::jsonb,
  'ratingProfiles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'ratingProfiles') = 'object'
        THEN "breedGeneticProfile" -> 'ratingProfiles'
        ELSE '{}'::jsonb
      END || '{"conformation":{"head":{"mean":80,"stdDev":7},"neck":{"mean":81,"stdDev":7},"shoulders":{"mean":79,"stdDev":7},"back":{"mean":78,"stdDev":7},"hindquarters":{"mean":80,"stdDev":6},"legs":{"mean":81,"stdDev":7},"hooves":{"mean":80,"stdDev":6},"topline":{"mean":81,"stdDev":8}},"gaits":{"walk":{"mean":82,"stdDev":7},"trot":{"mean":64,"stdDev":8},"canter":{"mean":71,"stdDev":8},"gallop":{"mean":71,"stdDev":8},"gaiting":{"mean":93,"stdDev":8}}}'::jsonb,
  'temperamentWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'temperamentWeights') = 'object'
        THEN "breedGeneticProfile" -> 'temperamentWeights'
        ELSE '{}'::jsonb
      END || '{"Spirited":19,"Nervous":5,"Calm":8,"Bold":13,"Steady":13,"Willing":18,"Independent":7,"Reactive":6,"Stubborn":4,"Driven":6,"Lazy":0,"Aggressive":1}'::jsonb
)
WHERE "name" = 'Paso Fino'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
