-- Equoria-eawdh (Q-DESK-612, Q-DESK-760). American Indian Horse: unsupported W4 removed (found only in the Camarillo White
-- family) and rabicano 0.06 -> 0 (not named by the registry or in the breed descriptions). W20 stays at 0.005 and w/w
-- takes W4's share, 0.99 -> 0.995. Nothing else changes.
-- Seed: backend/data/breeds/American Indian Horse.txt. Data only, name-scoped and idempotent: it sets absolute values for
-- these keys, so it is safe to run again. Existing horses keep their stored genes, coats and markings: no horses row is
-- touched.
BEGIN;

UPDATE "breeds"
SET "breedGeneticProfile" = "breedGeneticProfile" || jsonb_build_object(
  'allowedAlleles',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'allowedAlleles') = 'object'
    THEN "breedGeneticProfile" -> 'allowedAlleles'
    ELSE '{}'::jsonb
  END || '{"W_DominantWhite":["w/w","W20/w","W20/W20"]}'::jsonb,
  'alleleWeights',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'alleleWeights') = 'object'
    THEN "breedGeneticProfile" -> 'alleleWeights'
    ELSE '{}'::jsonb
  END || '{"W_DominantWhite":{"w/w":0.995,"W20/w":0.005}}'::jsonb,
  'booleanModifiersPrevalence',
  CASE WHEN jsonb_typeof("breedGeneticProfile" -> 'booleanModifiersPrevalence') = 'object'
    THEN "breedGeneticProfile" -> 'booleanModifiersPrevalence'
    ELSE '{}'::jsonb
  END || '{"rabicano":0}'::jsonb
)
WHERE "name" = 'American Indian Horse'
  AND jsonb_typeof("breedGeneticProfile") = 'object';

COMMIT;
