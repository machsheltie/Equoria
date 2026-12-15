-- Equoria-25cri. Camargue horse hidden base under the Grey, second fixed 5-point step (Q-DESK-682 B), now with the Bay base
-- the owner allowed in Q-DESK-792 A (2026-12-15: Camargue is treated like the Camarillo White exception, hidden bay and
-- seal brown may sit under the grey, no visible seal brown founder is required). A_Agouti allows a/a, A/a and At/a with
-- weights 0.9474 / 0.0421 / 0.0105 (the A copies split 80 / 20 into A and At as for every bay breed, Q-DESK-672), so the
-- hidden base is Black 90, Chestnut 5, Bay 4 and Seal Brown 1 percent (Black 95 -> 90). Seal Brown lists its seven
-- shades, 0.143 each. Direction evidence only (Rieder et al. 2001, p. 452: a Grey stallion born Bay). Every starting
-- horse stays Grey, so no adult look changes. Existing horses keep their coats and genotypes. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{allowedAlleles,A_Agouti}',
      '["a/a", "A/a", "At/a"]'::jsonb
    ),
    '{alleleWeights,A_Agouti}',
    '{"a/a": 0.9474, "A/a": 0.0421, "At/a": 0.0105}'::jsonb
  ),
  '{shadeBias,Seal Brown}',
  '{"standard": 0.143, "dark": 0.143, "light": 0.143, "sealskin": 0.143, "black": 0.143, "mahogany": 0.143, "chocolate": 0.143}'::jsonb
)
WHERE "name" = 'Camargue horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object';
