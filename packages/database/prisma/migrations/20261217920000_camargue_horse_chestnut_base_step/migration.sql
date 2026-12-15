-- Equoria-25cri. Camargue horse hidden base under the Grey, one fixed 5-point step toward a Chestnut base (Q-DESK-682 B):
-- Black 100 -> 95 percent of genotype draws (E/E 1.00 -> 0.95), Chestnut 0 -> 5 percent (e/e 0.05). Direction evidence only
-- (Rieder et al. 2001, p. 452: a Grey mare born Chestnut; IFCE programme: adult Grey required). Every starting horse stays
-- Grey (G_Gray, markings, shades and every other locus unchanged), so no adult look changes. The Bay base is not added
-- (it needs the A and At alleles and a ruling on the seal brown rules for an all-Grey breed). Existing horses keep their
-- coats and genotypes. Rerunnable.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    "breedGeneticProfile",
    '{allowedAlleles,E_Extension}',
    '["E/E", "e/e"]'::jsonb
  ),
  '{alleleWeights,E_Extension}',
  '{"E/E": 0.95, "e/e": 0.05}'::jsonb
)
WHERE "name" = 'Camargue horse'
  AND jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object';
