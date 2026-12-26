-- Leg feather starting values (Equoria-8xxnf.16.2). Data only; no schema change, and no gene, color or marking changes.
--
-- Each breed below takes a feathering value its own breed society or a national breed record describes (pure-breed
-- evidence only, Q-DESK-760; long hair at the heels and fetlocks counts, Q-DESK-1142 A; no stated amount reads as
-- Moderate, Q-DESK-1134 A). Each value names its source and is a game estimate, never shown to players.
--
-- The value is merged into what the row already holds: only the feathering key is added, and every mane and tail value
-- stays as it is. No horses row is touched. A row that already holds the target is skipped, so a second run changes
-- nothing. Values equal backend/data/breeds.

BEGIN;

WITH src("name", "scores") AS (VALUES
  ('Dales Pony', '{"feathering":{"value":900,"status":"gameplayEstimate","source":"Dales Pony Society: https://www.dalespony.org/breed-standard/"}}'),
  ('Fell pony', '{"feathering":{"value":900,"status":"gameplayEstimate","source":"Fell Pony Society: https://www.fellponysociety.org.uk/about_breed.htm"}}'),
  ('Shetland pony', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Shetland Pony Stud-Book Society rule book: https://www.shetlandponystudbooksociety.co.uk/wp-content/uploads/2026/01/2026-rule-book.pdf"}}'),
  ('Newfoundland pony', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Newfoundland Pony Society: https://newfoundlandpony.com/?p=641"}}'),
  ('Auvergne', '{"feathering":{"value":900,"status":"gameplayEstimate","source":"ANCRA: https://chevalauvergne.fr/page/110-standard-de-la-race-auvergne"}}'),
  ('Criollo', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Asociación Criadores de Caballos Criollos 2004 standard, a copy: https://www.produccion-animal.com.ar/produccion_equinos/curso_equinos_I/30-standar_raza_criolla.pdf"}}'),
  ('Hispano-Bretón', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"MAPA: https://www.mapa.gob.es/es/dam/jcr:ed600c78-1b58-46eb-9abd-656e2b05f320/pc_hispano_breton_2026.7d7f861de39e8e5ee0a97718a0a6a390.pdf"}}'),
  ('Barraquand horse', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"ANCVB: https://cheval-vercors-barraquand.fr/page/43-le-standard-de-race"}}'),
  ('Shire horse', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Shire Horse Society: https://www.shire-horse.org.uk/breeding-shire-horses"}}'),
  ('Highland pony', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Highland Pony Society: https://www.highlandponysociety.com/breed"}}'),
  ('Belgian Draft', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Belgisch Trekpaard studbook: https://userfiles.trekpaard.net/stamboek/nieuws/2017/110-rasstandaard.pdf"}}'),
  ('Jutland horse', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Den Jydske Hest: https://denjydskehest.dk/avl/avlsm%C3%A5l"}}'),
  ('Schleswig Coldblood', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Schleswiger Kaltblut breeders club: https://www.schleswiger-kaltblut.de/seite/751337/rassebeschreibung.html"}}'),
  ('Coldblood Trotter', '{"feathering":{"value":775,"status":"gameplayEstimate","source":"Norwegian Trotting Association: https://ovrevoll.no/Global/www.travsport.no/Administrasjonen/AVLSPLAN%20FOR%20KALDBLODS%20TRAVER-endelig.pdf"}}'),
  ('Dolehest', '{"feathering":{"value":900,"status":"gameplayEstimate","source":"Norwegian studbook plan 2024: https://www.dolehesten.no/wp-content/uploads/2025/03/Avlsplan-dol-vedtatt-04.12.24_uten-synlige-endringer.pdf"}}'),
  ('Poitevin', '{"feathering":{"value":900,"status":"gameplayEstimate","source":"CRAPAL leaflet quoting the standard: https://crapal.fr/wp-content/uploads/2022/04/Poster-Trait-Poitevin.pdf"}}')
),
target AS (
  SELECT
    b."id",
    jsonb_set(
      b."breedGeneticProfile",
      '{hairPriorScores}',
      COALESCE(b."breedGeneticProfile" -> 'hairPriorScores', '{}'::jsonb) || src."scores"::jsonb
    ) AS "profile"
  FROM "breeds" AS b
  JOIN src ON src."name" = b."name"
  WHERE jsonb_typeof(b."breedGeneticProfile") = 'object'
    AND COALESCE(jsonb_typeof(b."breedGeneticProfile" -> 'hairPriorScores'), 'object') = 'object'
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" = target."profile"
FROM target
WHERE b."id" = target."id"
  AND b."breedGeneticProfile" IS DISTINCT FROM target."profile";

COMMIT;
