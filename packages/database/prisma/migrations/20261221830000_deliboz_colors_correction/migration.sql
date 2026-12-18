-- Equoria-l0o4v. Deliboz may be born chestnut as a very rare roll (owner ruling Q-DESK-942 A, 2026-12-18: about 1 in 200
-- starter horses SHOW chestnut; Q-DESK-681 rare-founder rate). Evidence: the Dilbazi breeders' historical account and Aliyev's research list
-- chestnut (kuren) among Deliboz appearances. E_Extension allows e/e with weight 0.012 (E/E 1.00 -> 0.988, carved proportionally
-- from the other horses): gray (G/g 0.58) hides the base coat, so 0.42 x 0.012 = 0.504 percent of all horses show chestnut, about 1 in 198.
-- Gray (0.58), the A locus, markings, shades and every other locus are unchanged. Existing horses keep
-- their coats and genotypes. Rerunnable: it sets absolute values.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,E_Extension}',
    '["E/E", "e/e"]'::jsonb
  ),
  '{alleleWeights,E_Extension}',
  '{"E/E": 0.988, "e/e": 0.012}'::jsonb
)
WHERE "name" = 'Deliboz'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
