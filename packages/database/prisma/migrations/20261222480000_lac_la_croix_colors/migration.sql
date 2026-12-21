-- Equoria-uxim5 (Q-DESK-760 presence check; Q-DESK-682 B one 5-point step). Lac La Croix Pony: the Ojibwe Horse Society standard
-- (predominantly dun, any solid except white and cream and variations, no patterned colours) never describes a grey pony and no
-- grey horse of the breed is named anywhere, so Grey leaves the founders: G_Gray g/g 0.98 -> 1.0, G/g 0.02 -> 0, and the allowed
-- list is g/g only. Grey no longer masks dun, so D_Dun is re-solved to keep visible Dun at 70% of founders: D/nd2 0.7143 -> 0.70,
-- nd2/nd2 0.2857 -> 0.30. Rabicano, never mentioned by any source, takes one 5-point step down: 0.05 -> 0. Sooty, flaxen and
-- pangare are ordinary shading and are not touched (Q-DESK-650), so the derived appearanceTendencyMeans stay as they are.
-- Data only and idempotent: it sets absolute values. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = jsonb_set(
  jsonb_set(
    jsonb_set(
      "breedGeneticProfile",
      '{allowedAlleles}',
      -- Optional keys: a missing or non-object one would pass SQL NULL (or break ||) in jsonb_set, so start from an empty object.
      (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
        THEN "breedGeneticProfile" -> 'allowedAlleles'
        ELSE '{}'::jsonb
      END) || '{"G_Gray": ["g/g"]}'::jsonb
    ),
    '{alleleWeights}',
    (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
      THEN "breedGeneticProfile" -> 'alleleWeights'
      ELSE '{}'::jsonb
    END) || '{"D_Dun": {"D/nd2": 0.70, "nd2/nd2": 0.30}, "G_Gray": {"g/g": 1.0}}'::jsonb
  ),
  '{booleanModifiersPrevalence}',
  (CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
    THEN "breedGeneticProfile" -> 'booleanModifiersPrevalence'
    ELSE '{}'::jsonb
  END) || '{"rabicano": 0}'::jsonb
)
WHERE "name" = 'Lac La Croix Pony'
  AND jsonb_typeof("breedGeneticProfile") = 'object';
