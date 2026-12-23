-- Sealskin is Seal Buckskin (Equoria-jrqpy, owner rulings 2026-12-23: "use seal buckskin.
-- Eliminate sealskin" and Q-DESK-1084 "sealskin goes away. All are seal buckskin").
-- Data only; no schema change, and no gene of any breed or horse changes.
--
-- 1. Each breed below loses the sealskin shade from its Seal Buckskin table. The shades that
--    are left share its place in proportion, so Seal Buckskin is as common as the two names
--    were together. The table is computed from the stored row, so this file works before or
--    after another correction of the same breed.
-- 2. A horse named Sealskin becomes Seal Buckskin when its genes show cream, and Standard Seal
--    Brown (with that picture, if it showed the breed's Seal Buckskin one) when they do not.
--    A horse with no stored genes goes by its breed: Seal Buckskin when the breed has that
--    table. The shade word sealskin beside any other name becomes standard.
-- Nothing else about a horse is touched. A second run matches no row.

BEGIN;

WITH kept AS (
  SELECT b."id", s.key, s.value::numeric AS weight,
    sum(s.value::numeric) OVER (PARTITION BY b."id") AS total
  FROM "breeds" AS b
  CROSS JOIN LATERAL jsonb_each_text(b."breedGeneticProfile" #> ARRAY['shadeBias', 'Seal Buckskin']) AS s
  WHERE b."name" IN (
    'Abyssinian', 'Adaev', 'Aegidienberger', 'Akhal-Teke', 'American Bashkir Curly',
    'American Cream Draft', 'American Indian Horse', 'American Miniature Horse', 'American Paint Horse',
    'American Quarter Horse', 'American Saddlebred', 'American Shetland Pony', 'American Walking Pony',
    'American Warmblood', 'Andalusian', 'Anglo-Arabian', 'Appaloosa', 'Ardennais', 'Australian Pony',
    'Australian Riding Pony', 'Australian Stock Horse', 'Azerbaijan', 'Azteca', 'Baixadeiro',
    'Banker horse', 'Barb horse', 'Belarusian Harness Horse', 'Belgian Riding Pony', 'Bhirum Pony',
    'Bidet horse', 'Blazer horse', 'Boerperd', 'British Warmblood', 'Brumby', 'Burmese Horse',
    'Campeiro', 'Canadian horse', 'Canadian Rustic Pony', 'Canadian Sport Horse',
    'Carolina Marsh Tacky', 'Chilean horse', 'Chincoteague pony', 'Chinese Mongolian', 'Choctaw horse',
    'Colonial Spanish horse', 'Connemara pony', 'Costa Rican Saddle Horse', 'Criollo', 'Cuban Criollo',
    'Cuban Paso', 'Cumberland Island', 'Danish Sport Pony', 'Dolehest', 'Dosanko', 'Dutch Harness',
    'Dutch Miniature', 'Dutch Warmblood', 'Estonian Native', 'Falabella', 'Finnhorse', 'Fjord horse',
    'Florida Cracker Horse', 'Frederiksborger', 'French Saddle Pony', 'Galiceno', 'German Classic Pony',
    'German Riding Pony', 'Gotland Russ', 'Gypsy horse', 'Henson horse', 'Hungarian Warmblood',
    'Icelandic horse', 'Irish Sport (Hunter)', 'Jeju horse', 'Karabair', 'Karabakh (Azer At)',
    'Kathiawari horse', 'Kentucky Mountain Saddle', 'Kinsky horse', 'Kisber Felver', 'Kiso horse',
    'Knabstrupper', 'Kurdish horse', 'Lavradeiro', 'Lipizzan', 'Lusitano', 'Mangalarga Marchador',
    'Mangalarga', 'Marajoara', 'Marwari horse', 'Mecklenburger', 'Mezen horse', 'Mongolian Horse',
    'Morab', 'Morgan', 'Mountain Pleasure', 'Mustang', 'National Show Horse', 'New Forest pony',
    'Nez Perce', 'Nokota horse', 'Nooitgedachter', 'Nordlandshest', 'North American Sportpony',
    'North Swedish Horse', 'Novokirghiz', 'Oldenburger', 'Orlov Trotter', 'Pampa horse', 'Pantaneiro',
    'Paso Fino', 'Peruvian Paso', 'Petiso Argentino', 'Pintabian', 'Piquira', 'Polish Half-bred',
    'Pony Of The Americas', 'Pryor Mountain Mustang', 'Puruca', 'Pónei da Terceira', 'Qatgani',
    'Quarab', 'Quarter Pony', 'Racking', 'Rocky Mountain', 'Sandalwood Pony', 'Santa Cruz Island',
    'Shetland pony', 'Sindhi horse', 'Spanish Barb', 'Spanish Jennet', 'Spanish Mustang',
    'Spanish Sport Horse', 'Spotted Saddle horse', 'Standardbred', 'Swedish Warmblood',
    'Swiss Warmblood', 'Tennessee Walking Horse', 'Tiger Horse', 'Timor Pony', 'Tori horse',
    'Turkoman horse', 'Tuva horse', 'Venezuelan Criollo horse', 'Vyatka horse', 'Waler', 'Walkaloosa',
    'Warlander', 'Welara', 'Welsh Cob Section D', 'Westphalian horse', 'Wielkopolski', 'Yushu Horse',
    'Zangersheide', 'Zweibrücker', 'Žemaitukas'
  )
    AND jsonb_typeof(b."breedGeneticProfile" #> ARRAY['shadeBias', 'Seal Buckskin']) = 'object'
    AND b."breedGeneticProfile" #> ARRAY['shadeBias', 'Seal Buckskin', 'sealskin'] IS NOT NULL
    AND s.key <> 'sealskin'
), target AS (
  SELECT "id", jsonb_object_agg(key, round(weight / total, 3)) AS shades
  FROM kept
  WHERE total > 0
  GROUP BY "id"
)
UPDATE "breeds" AS b
SET "breedGeneticProfile" =
  jsonb_set(b."breedGeneticProfile", ARRAY['shadeBias', 'Seal Buckskin'], target.shades)
FROM target
WHERE b."id" = target."id";

WITH named AS (
  SELECT h."id",
    CASE
      WHEN jsonb_typeof(h."colorGenotype") = 'object' AND h."colorGenotype" <> '{}'::jsonb
        THEN COALESCE(h."colorGenotype" ->> 'Cr_Cream', 'n/n') ~ '(^|/)Cr(/|$)'
      WHEN b."id" IS NULL THEN true
      ELSE b."breedGeneticProfile" #> ARRAY['shadeBias', 'Seal Buckskin'] IS NOT NULL
    END AS cream
  FROM "horses" AS h
  LEFT JOIN "breeds" AS b ON b."id" = h."breedId"
  WHERE jsonb_typeof(h."phenotype") = 'object'
    AND jsonb_typeof(h."phenotype" -> 'colorName') = 'string'
    AND (h."phenotype" ->> 'colorName' = 'Sealskin' OR h."phenotype" ->> 'shade' = 'sealskin')
)
UPDATE "horses" AS h
SET
  "phenotype" = h."phenotype" || jsonb_build_object(
    'shade', 'standard',
    'colorName', CASE
      WHEN h."phenotype" ->> 'colorName' NOT IN ('Sealskin', 'Seal Brown') THEN h."phenotype" ->> 'colorName'
      WHEN named.cream THEN 'Seal Buckskin'
      ELSE 'Standard Seal Brown'
    END
  ),
  "imageUrl" = CASE
    WHEN h."phenotype" ->> 'colorName' = 'Sealskin' AND NOT named.cream
      AND h."imageUrl" ~ '^/images/breeds/[^/]+/sealbuckskin[.]webp$'
      THEN replace(h."imageUrl", '/sealbuckskin.webp', '/standardsealbrown.webp')
    ELSE h."imageUrl"
  END
FROM named
WHERE h."id" = named."id";

COMMIT;
