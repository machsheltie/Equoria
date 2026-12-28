-- Pictures for ten newly painted breeds, and the Alter Real's White Grey (Equoria-gfhcu,
-- Stacey 2026-12-28). Data only; no schema change and no breed's genetics change.
--
-- A horse of these breeds (of the Alter Real, a White Grey one) with no picture gets the
-- picture of its color. A picture anybody chose is not touched, and a color with no painting
-- keeps none, so the page shows the breed's own picture. Idempotent. New horses get theirs at
-- creation (backend/modules/horses/data/coatImages.mjs). The redone Abaco Barb paintings keep
-- their names, so its horses need nothing here.

BEGIN;

CREATE TEMP TABLE IF NOT EXISTS "newCoatPictures" ON COMMIT DROP AS
WITH painted ("breedName", folder, "colorNames") AS (
  VALUES
    ('Albanian', '/images/breeds/albanian',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,'
     'Standard Seal Brown'),
    ('Altai', '/images/breeds/altai',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,'
     'Standard Seal Brown,Bay Dun,Grulla,Red Dun,Seal Dun,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,'
     'Bay Dun Roan,Grulla Roan,Red Dun Roan'),
    ('Altwürttemberger', '/images/breeds/altwurttemberger',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,'
     'Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,'
     'Standard Seal Brown'),
    ('American Bashkir Curly', '/images/breeds/americanBashkirCurly',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,Seal Buckskin,'
     'Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,Wild Perlino,Dapple Grey,'
     'Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,Chocolate Palomino,'
     'Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,Light Palomino,Black Seal Brown,'
     'Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown,'
     'Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,Red Dun,Seal Brown Dunskin,Seal Dun,'
     'Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Bay Dun Roan,Buckskin Roan,'
     'Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan,Silver Bay,Silver Black,Silver Buckskin,'
     'Silver Perlino,Silver Seal,Silver Smoky Black,Silver Smoky Cream,Silver Bay Dun,Silver Bay Roan,'
     'Silver Blue Roan,Silver Dapple Grulla,Silver Dunskin,Silver Grulla,Silver Seal Brown Dun,'
     'Amber Champagne,Amber Cream Champagne,Classic Champagne,Classic Cream Champagne,Gold Champagne,'
     'Gold Cream Champagne,Ivory Champagne,Sable Champagne,Sable Cream Champagne,Wild Amber Champagne,'
     'Wild Amber Cream Champagne,Silver Amber Champagne,Silver Amber Cream Champagne,'
     'Silver Classic Champagne,Silver Classic Cream Champagne,Silver Ivory Champagne,'
     'Silver Sable Champagne,Silver Sable Cream Champagne,Amber Champagne Dun,Amber Cream Dun Champagne,'
     'Classic Champagne Dun,Classic Champagne Roan,Classic Cream Dun Champagne,Gold Champagne Dun,'
     'Gold Cream Dun Champagne,Ivory Dun Champagne,Sable Champagne Dun,Sable Cream Dun Champagne,'
     'Silver Amber Cream Dun Champagne,Silver Amber Dun Champagne,Silver Classic Cream Dun Champagne,'
     'Silver Classic Dun Champagne,Silver Ivory Dun Champagne,Silver Sable Cream Dun Champagne,'
     'Silver Sable Dun Champagne'),
    ('American Belgian Draft', '/images/breeds/americanBelgianDraft',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Black Seal Brown,Chocolate Seal Brown,'
     'Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown'),
    ('American Cream Draft', '/images/breeds/americanCreamDraft',
     'Gold Champagne,Gold Cream Champagne'),
    ('American Indian Horse', '/images/breeds/americanIndianHorse',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,Seal Buckskin,'
     'Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,Wild Perlino,Dapple Grey,'
     'Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,Chocolate Palomino,'
     'Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,Light Palomino,Black Seal Brown,'
     'Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown,'
     'Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,Red Dun,Seal Brown Dunskin,Seal Dun,'
     'Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Bay Dun Roan,Buckskin Roan,'
     'Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan,Silver Bay,Silver Black,Silver Buckskin,'
     'Silver Perlino,Silver Seal,Silver Smoky Black,Silver Smoky Cream,Silver Bay Dun,Silver Bay Roan,'
     'Silver Blue Roan,Silver Dapple Grulla,Silver Dunskin,Silver Grulla,Silver Seal Brown Dun,'
     'Amber Champagne,Amber Cream Champagne,Classic Champagne,Classic Cream Champagne,Gold Champagne,'
     'Gold Cream Champagne,Ivory Champagne,Sable Champagne,Sable Cream Champagne,Wild Amber Champagne,'
     'Wild Amber Cream Champagne,Silver Amber Champagne,Silver Amber Cream Champagne,'
     'Silver Classic Champagne,Silver Classic Cream Champagne,Silver Ivory Champagne,'
     'Silver Sable Champagne,Silver Sable Cream Champagne,Amber Champagne Dun,Amber Cream Dun Champagne,'
     'Classic Champagne Dun,Classic Champagne Roan,Classic Cream Dun Champagne,Gold Champagne Dun,'
     'Gold Cream Dun Champagne,Ivory Dun Champagne,Sable Champagne Dun,Sable Cream Dun Champagne,'
     'Silver Amber Cream Dun Champagne,Silver Amber Dun Champagne,Silver Classic Cream Dun Champagne,'
     'Silver Classic Dun Champagne,Silver Ivory Dun Champagne,Silver Sable Cream Dun Champagne,'
     'Silver Sable Dun Champagne'),
    ('American Miniature Horse', '/images/breeds/americanMiniatureHorse',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,Seal Buckskin,'
     'Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Smoky Black,Dapple Grey,Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,'
     'White Grey,Chocolate Palomino,Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,'
     'Light Palomino,Black Seal Brown,Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,'
     'Mahogany Seal Brown,Standard Seal Brown,Bay Dun,Dunalino,Dunskin,Grulla,Red Dun,Seal Brown Dunskin,'
     'Seal Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Bay Dun Roan,Buckskin Roan,'
     'Grulla Roan,Palomino Roan,Red Dun Roan,Silver Bay,Silver Black,Silver Buckskin,Silver Seal,'
     'Silver Smoky Black,Silver Bay Dun,Silver Bay Roan,Silver Blue Roan,Silver Dapple Grulla,'
     'Silver Dunskin,Silver Grulla,Silver Seal Brown Dun,Amber Champagne,Amber Cream Champagne,'
     'Classic Champagne,Classic Cream Champagne,Gold Champagne,Gold Cream Champagne,Sable Champagne,'
     'Sable Cream Champagne,Wild Amber Champagne,Wild Amber Cream Champagne,Silver Amber Champagne,'
     'Silver Amber Cream Champagne,Silver Classic Champagne,Silver Classic Cream Champagne,'
     'Silver Sable Champagne,Silver Sable Cream Champagne,Amber Champagne Dun,Amber Cream Dun Champagne,'
     'Classic Champagne Dun,Classic Champagne Roan,Classic Cream Dun Champagne,Gold Champagne Dun,'
     'Gold Cream Dun Champagne,Sable Champagne Dun,Sable Cream Dun Champagne,'
     'Silver Amber Cream Dun Champagne,Silver Amber Dun Champagne,Silver Classic Cream Dun Champagne,'
     'Silver Classic Dun Champagne,Silver Sable Cream Dun Champagne,Silver Sable Dun Champagne'),
    ('American Paint Horse', '/images/breeds/americanPaintHorse',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,Seal Buckskin,'
     'Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,Wild Perlino,Dapple Grey,'
     'Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,Chocolate Palomino,'
     'Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,Light Palomino,Black Seal Brown,'
     'Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown,'
     'Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,Red Dun,Seal Brown Dunskin,Seal Dun,'
     'Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Bay Dun Roan,Buckskin Roan,'
     'Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan,Silver Bay,Silver Black,Silver Buckskin,'
     'Silver Perlino,Silver Seal,Silver Smoky Black,Silver Smoky Cream,Silver Bay Dun,Silver Bay Roan,'
     'Silver Blue Roan,Silver Dapple Grulla,Silver Dunskin,Silver Grulla,Silver Seal Brown Dun,'
     'Amber Champagne,Amber Cream Champagne,Classic Champagne,Classic Cream Champagne,Gold Champagne,'
     'Gold Cream Champagne,Ivory Champagne,Sable Champagne,Sable Cream Champagne,Wild Amber Champagne,'
     'Wild Amber Cream Champagne,Silver Amber Champagne,Silver Amber Cream Champagne,'
     'Silver Classic Champagne,Silver Classic Cream Champagne,Silver Ivory Champagne,'
     'Silver Sable Champagne,Silver Sable Cream Champagne,Amber Champagne Dun,Amber Cream Dun Champagne,'
     'Classic Champagne Dun,Classic Champagne Roan,Classic Cream Dun Champagne,Gold Champagne Dun,'
     'Gold Cream Dun Champagne,Ivory Dun Champagne,Sable Champagne Dun,Sable Cream Dun Champagne,'
     'Silver Amber Cream Dun Champagne,Silver Amber Dun Champagne,Silver Classic Cream Dun Champagne,'
     'Silver Classic Dun Champagne,Silver Ivory Dun Champagne,Silver Sable Cream Dun Champagne,'
     'Silver Sable Dun Champagne,Amber Champagne Pearl,Amber Cream Pearl Champagne,Bay Pearl,'
     'Bay Pearl Dun,Black Pearl,Black Pearl Dun,Black Pearl Roan,Buckskin Pearl,Chestnut Pearl,'
     'Chestnut Pearl Dun,Chestnut Pearl Roan,Classic Champagne Pearl,Classic Cream Pearl Champagne,'
     'Cremello Pearl,Gold Champagne Pearl,Gold Cream Pearl Champagne,Palomino Pearl,Perlino Pearl,'
     'Sable Champagne Pearl,Sable Cream Pearl Champagne,Seal Brown Pearl Cream,Seal Pearl,Seal Pearl Dun,'
     'Seal Perlino Pearl,Silver Bay Pearl,Silver Black Pearl,Smoky Black Pearl,Smoky Cream Pearl,'
     'Wild Amber Champagne Pearl,Wild Amber Cream Champagne Pearl,Wild Bay Pearl,Wild Buckskin Pearl,'
     'Wild Perlino Pearl'),
    ('American Quarter Horse', '/images/breeds/americanQuarterHorse',
     'Blood Bay,Copper Bay,Golden Bay,Honey Bay,Mahogany Bay,Standard Bay,Wild Bay,Fading Black,'
     'Nonfading Black,Buttermilk Buckskin,Classic Buckskin,Copper Buckskin,Golden Buckskin,Seal Buckskin,'
     'Wild Buckskin,Dark Chestnut,Golden Chestnut,Light Chestnut,Liver Chestnut,Red Chestnut,'
     'Standard Chestnut,Cremello,Perlino,Seal Perlino,Smoky Black,Smoky Cream,Wild Perlino,Dapple Grey,'
     'Fleabitten Grey,Light Dapple Grey,Rose Grey,Steel Grey,White Grey,Chocolate Palomino,'
     'Classic Palomino,Dark Palomino,Golden Palomino,Isabella Palomino,Light Palomino,Black Seal Brown,'
     'Chocolate Seal Brown,Dark Seal Brown,Light Seal Brown,Mahogany Seal Brown,Standard Seal Brown,'
     'Bay Dun,Cremello Dun,Dunalino,Dunskin,Grulla,Perlino Dun,Red Dun,Seal Brown Dunskin,Seal Dun,'
     'Smoky Cream Dun,Smoky Grulla,Bay Roan,Blue Roan,Red Roan,Seal Brown Roan,Bay Dun Roan,Buckskin Roan,'
     'Grulla Roan,Palomino Roan,Perlino Roan,Red Dun Roan,Silver Bay,Silver Black,Silver Buckskin,'
     'Silver Perlino,Silver Seal,Silver Smoky Black,Silver Smoky Cream,Silver Bay Dun,Silver Bay Roan,'
     'Silver Blue Roan,Silver Dapple Grulla,Silver Dunskin,Silver Grulla,Silver Seal Brown Dun,'
     'Amber Champagne,Amber Cream Champagne,Classic Champagne,Classic Cream Champagne,Gold Champagne,'
     'Gold Cream Champagne,Ivory Champagne,Sable Champagne,Sable Cream Champagne,Wild Amber Champagne,'
     'Wild Amber Cream Champagne,Silver Amber Champagne,Silver Amber Cream Champagne,'
     'Silver Classic Champagne,Silver Classic Cream Champagne,Silver Ivory Champagne,'
     'Silver Sable Champagne,Silver Sable Cream Champagne,Amber Champagne Dun,Amber Cream Dun Champagne,'
     'Classic Champagne Dun,Classic Champagne Roan,Classic Cream Dun Champagne,Gold Champagne Dun,'
     'Gold Cream Dun Champagne,Ivory Dun Champagne,Sable Champagne Dun,Sable Cream Dun Champagne,'
     'Silver Amber Cream Dun Champagne,Silver Amber Dun Champagne,Silver Classic Cream Dun Champagne,'
     'Silver Classic Dun Champagne,Silver Ivory Dun Champagne,Silver Sable Cream Dun Champagne,'
     'Silver Sable Dun Champagne,Amber Champagne Pearl,Amber Cream Pearl Champagne,Bay Pearl,'
     'Bay Pearl Dun,Black Pearl,Black Pearl Dun,Black Pearl Roan,Buckskin Pearl,Chestnut Pearl,'
     'Chestnut Pearl Dun,Chestnut Pearl Roan,Classic Champagne Pearl,Classic Cream Pearl Champagne,'
     'Cremello Pearl,Gold Champagne Pearl,Gold Cream Pearl Champagne,Palomino Pearl,Perlino Pearl,'
     'Sable Champagne Pearl,Sable Cream Pearl Champagne,Seal Brown Pearl Cream,Seal Pearl,Seal Pearl Dun,'
     'Seal Perlino Pearl,Silver Bay Pearl,Silver Black Pearl,Smoky Black Pearl,Smoky Cream Pearl,'
     'Wild Amber Champagne Pearl,Wild Amber Cream Champagne Pearl,Wild Bay Pearl,Wild Buckskin Pearl,'
     'Wild Perlino Pearl'),
    ('Alter Real', '/images/breeds/alterReal',
     'White Grey')
)
SELECT "breedName", "colorName",
  folder || '/' || lower(replace("colorName", ' ', '')) || '.webp' AS url
FROM painted, unnest(string_to_array("colorNames", ',')) AS "colorName";

UPDATE "horses" AS h
SET "imageUrl" = p.url
FROM "breeds" AS b, "newCoatPictures" AS p
WHERE h."breedId" = b.id
  AND b."name" = p."breedName"
  AND jsonb_typeof(h."phenotype") = 'object'
  AND p."colorName" = h."phenotype"->>'colorName'
  AND (h."imageUrl" IS NULL OR h."imageUrl" IN ('', '/images/samplehorse.JPG', '/images/samplehorse.jpg'));

COMMIT;
