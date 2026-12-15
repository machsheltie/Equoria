-- Equoria-dyf1d: Cauchois horse coats under owner ruling Q-DESK-706 B (2026-12-14). The 20261214550000 insert made every roan a bay roan (E/E, no a allele, Bay 36). The ruling favors blue roan, keeps 64 percent roan, takes about two-thirds black bases (a provisional mix) with the rest bay family, and allows plain black and bay roans. A_Agouti now lists a/a, A/a, A/A, A/At, At/At and At/a at 0.6667 / 0.2397 / 0.0216 / 0.0108 / 0.0013 / 0.0599 (the Q-DESK-672 80/20 A and At split of the bay share); Black and Blue Roan shade weights are added; bayBlackDistribution becomes 555 (rule computed). Roan, extension, all other loci, ratings, temperaments and the other shades are untouched. Existing horses keep their coats and genotypes. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          "breedGeneticProfile",
          '{allowedAlleles,A_Agouti}',
          '["a/a","A/a","A/A","A/At","At/At","At/a"]'::jsonb
        ),
        '{alleleWeights,A_Agouti}',
        '{"a/a":0.6667,"A/a":0.2397,"A/A":0.0216,"A/At":0.0108,"At/At":0.0013,"At/a":0.0599}'::jsonb
      ),
      '{shadeBias,Black}',
      '{"standard":0.77,"faded":0.23}'::jsonb
    ),
    '{shadeBias,Blue Roan}',
    '{"steel":0.4,"cool grey":0.4,"charcoal":0.2}'::jsonb
  ),
  '{appearanceTendencyMeans,bayBlackDistribution}',
  '{"value":555,"status":"derived"}'::jsonb
)
WHERE "name" = 'Cauchois horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object';
