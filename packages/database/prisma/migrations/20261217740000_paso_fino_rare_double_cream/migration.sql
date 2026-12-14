-- Equoria-lzmqh, Equoria-egmvc (Q-DESK-756 C). Paso Fino has no true dun, so the leftover dun shade tables (Grulla, Red
-- Dun, Bay Dun) leave its shadeBias; the color audit flagged them as shades with no D allele. Data only and idempotent:
-- removing an absent key changes nothing. Existing horses keep their coats.
UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'shadeBias',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object'
    THEN ("breedGeneticProfile" -> 'shadeBias') - 'Grulla' - 'Red Dun' - 'Bay Dun'
    ELSE '{}'::jsonb
  END
)
WHERE "name" = 'Paso Fino'
  AND jsonb_typeof("breedGeneticProfile") = 'object'
  AND jsonb_typeof("breedGeneticProfile" -> 'shadeBias') = 'object';
