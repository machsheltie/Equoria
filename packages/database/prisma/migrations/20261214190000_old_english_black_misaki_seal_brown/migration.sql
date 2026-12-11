-- Equoria-0lhhk / Equoria-0cvv9: the Old English Black and the Misaki horse carry seal brown.
-- Data only; no schema change.
--
-- Owner ruling 2026-12-11 (Q-DESK-672): "Any breed that carries bay should carry seal."
-- Migration 20261214100000_bay_breeds_carry_seal_brown did this for 353 named breeds. These two
-- breeds were added by 20261214040000 and 20261214050000 before that ruling reached them, so
-- they were not in its list. This migration applies the same rule to just these two rows, so a
-- fresh database (which runs the two add-breed migrations, then this one) and the live databases
-- end up exactly as the seed files backend/data/breeds/Old English Black.txt and
-- backend/data/breeds/Misaki horse.txt read now.
--
-- For each row, four keys of breeds."breedGeneticProfile" are set:
--    - allowedAlleles.A_Agouti gains A/At, At/At, At/a.
--    - alleleWeights.A_Agouti: 20% of each A copy moves to At (A/A p -> A/A 0.64p, A/At 0.32p,
--      At/At 0.04p; A/a q -> A/a 0.8q, At/a 0.2q; a/a unchanged), rounded to four places.
--    - shadeBias."Seal Brown" gets all seven shades at 0.143, only where missing.
--    - appearanceTendencyMeans.bayBlackDistribution, status "derived", follows the agouti
--      weights by the rule of backend/scripts/generate-appearance-tendency-means.mjs
--      (Old English Black 556, Misaki horse 535).
-- Every other key is left as it is. No horses row is touched; existing horses keep their coats.
--
-- Name-scoped and guarded by IS DISTINCT FROM, so running it again changes nothing, and a
-- database without one of these rows is untouched for it.

BEGIN;

WITH src("name", "agoutiAllowed", "agoutiWeights", "bayBlack") AS (VALUES
  ('Old English Black', '["a/a","A/a","A/A","A/At","At/At","At/a"]', '{"a/a":0.8,"A/a":0.08,"At/a":0.02,"A/A":0.064,"A/At":0.032,"At/At":0.004}', '{"value":556,"status":"derived"}'),
  ('Misaki horse', '["a/a","A/a","A/A","A/At","At/At","At/a"]', '{"a/a":0.1413,"A/a":0.28,"At/a":0.07,"A/A":0.3256,"A/At":0.1628,"At/At":0.0203}', '{"value":535,"status":"derived"}')
),
target AS (
  SELECT
    patched."id",
    jsonb_set(
      patched."agouti",
      '{appearanceTendencyMeans,bayBlackDistribution}',
      patched."bayBlack"::jsonb
    ) AS "profile"
  FROM (
    SELECT
      b2."id",
      src."bayBlack",
      jsonb_set(
        jsonb_set(
          CASE
            WHEN jsonb_typeof(b2."breedGeneticProfile" -> 'shadeBias') = 'object'
              AND NOT (b2."breedGeneticProfile" -> 'shadeBias') ? 'Seal Brown'
            THEN jsonb_set(
              b2."breedGeneticProfile",
              '{shadeBias,"Seal Brown"}',
              '{"standard": 0.143, "dark": 0.143, "light": 0.143, "sealskin": 0.143, "black": 0.143, "mahogany": 0.143, "chocolate": 0.143}'::jsonb
            )
            ELSE b2."breedGeneticProfile"
          END,
          '{allowedAlleles,A_Agouti}',
          src."agoutiAllowed"::jsonb
        ),
        '{alleleWeights,A_Agouti}',
        src."agoutiWeights"::jsonb
      ) AS "agouti"
    FROM "breeds" AS b2
    JOIN src ON src."name" = b2."name"
    WHERE jsonb_typeof(b2."breedGeneticProfile" -> 'allowedAlleles') = 'object'
      AND jsonb_typeof(b2."breedGeneticProfile" -> 'alleleWeights') = 'object'
      AND jsonb_typeof(b2."breedGeneticProfile" -> 'appearanceTendencyMeans') = 'object'
  ) AS patched
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
