/**
 * Coat-color pictures per breed (Equoria-de7ts, Equoria-fowzj, Equoria-6877c).
 *
 * Owner ruling 2026-12-23: every named color of a breed has ONE picture, always on
 * a transparent background. A horse's stored picture (horses.imageUrl) is the one
 * of its color.
 *
 * Shape, per breed name:
 *   folder: the public URL folder the files live in (frontend/public/...).
 *   colors: colorName -> its file in that folder.
 * A color that is not listed has no picture yet: the horse keeps no stored image
 * and the page shows the breed's single picture.
 *
 * The owner names each picture after its color, so a breed's entry is made from
 * its color names: Blood Bay is bloodbay.webp. The groups below are the folders she
 * sorts her originals into. To give another breed pictures, add its files and name
 * its groups here; frontend/src/lib/breed-images.ts needs a line only for the
 * breed's own picture.
 */

const bays = [
  'Blood Bay',
  'Copper Bay',
  'Golden Bay',
  'Honey Bay',
  'Mahogany Bay',
  'Standard Bay',
  'Wild Bay',
];
const blacks = ['Fading Black', 'Nonfading Black'];
const buckskins = [
  'Buttermilk Buckskin',
  'Classic Buckskin',
  'Copper Buckskin',
  'Golden Buckskin',
  'Seal Buckskin',
  'Wild Buckskin',
];
const chestnuts = [
  'Dark Chestnut',
  'Golden Chestnut',
  'Light Chestnut',
  'Liver Chestnut',
  'Red Chestnut',
  'Standard Chestnut',
];
const creams = [
  'Cremello',
  'Perlino',
  'Seal Perlino',
  'Smoky Black',
  'Smoky Cream',
  'Wild Perlino',
];
const duns = [
  'Bay Dun',
  'Cremello Dun',
  'Dunalino',
  'Dunskin',
  'Grulla',
  'Perlino Dun',
  'Red Dun',
  'Seal Brown Dunskin',
  'Seal Dun',
  'Smoky Cream Dun',
  'Smoky Grulla',
];
const greys = [
  'Dapple Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Rose Grey',
  'Steel Grey',
  'White Grey',
];
const palominos = [
  'Chocolate Palomino',
  'Classic Palomino',
  'Dark Palomino',
  'Golden Palomino',
  'Isabella Palomino',
  'Light Palomino',
];
const plainRoans = ['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan'];
const roans = [
  ...plainRoans,
  'Bay Dun Roan',
  'Buckskin Roan',
  'Grulla Roan',
  'Palomino Roan',
  'Perlino Roan',
  'Red Dun Roan',
];
const seals = [
  'Black Seal Brown',
  'Chocolate Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Mahogany Seal Brown',
  'Standard Seal Brown',
];
const silvers = [
  'Silver Bay',
  'Silver Black',
  'Silver Buckskin',
  'Silver Perlino',
  'Silver Seal',
  'Silver Smoky Black',
  'Silver Smoky Cream',
];
const silverDunsAndRoans = [
  'Silver Bay Dun',
  'Silver Bay Roan',
  'Silver Blue Roan',
  'Silver Dapple Grulla',
  'Silver Dunskin',
  'Silver Grulla',
  'Silver Seal Brown Dun',
];
// Seal Brown + Champagne is Sable Champagne (owner ruling q276, 2026-10-29).
const champagnes = [
  'Amber Champagne',
  'Amber Cream Champagne',
  'Classic Champagne',
  'Classic Cream Champagne',
  'Gold Champagne',
  'Gold Cream Champagne',
  'Ivory Champagne',
  'Sable Champagne',
  'Sable Cream Champagne',
  'Wild Amber Champagne',
  'Wild Amber Cream Champagne',
];
const silverChampagnes = [
  'Silver Amber Champagne',
  'Silver Amber Cream Champagne',
  'Silver Classic Champagne',
  'Silver Classic Cream Champagne',
  'Silver Ivory Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
];

const champagneDuns = [
  'Amber Champagne Dun',
  'Amber Cream Dun Champagne',
  'Classic Champagne Dun',
  'Classic Champagne Roan',
  'Classic Cream Dun Champagne',
  'Gold Champagne Dun',
  'Gold Cream Dun Champagne',
  'Ivory Dun Champagne',
  'Sable Champagne Dun',
  'Sable Cream Dun Champagne',
];
const silverChampagneDuns = [
  'Silver Amber Cream Dun Champagne',
  'Silver Amber Dun Champagne',
  'Silver Classic Cream Dun Champagne',
  'Silver Classic Dun Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
];
const pearls = [
  'Amber Champagne Pearl',
  'Amber Cream Pearl Champagne',
  'Bay Pearl',
  'Bay Pearl Dun',
  'Black Pearl',
  'Black Pearl Dun',
  'Black Pearl Roan',
  'Buckskin Pearl',
  'Chestnut Pearl',
  'Chestnut Pearl Dun',
  'Chestnut Pearl Roan',
  'Classic Champagne Pearl',
  'Classic Cream Pearl Champagne',
  'Cremello Pearl',
  'Gold Champagne Pearl',
  'Gold Cream Pearl Champagne',
  'Palomino Pearl',
  'Perlino Pearl',
  'Sable Champagne Pearl',
  'Sable Cream Pearl Champagne',
  'Seal Brown Pearl Cream',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Silver Bay Pearl',
  'Silver Black Pearl',
  'Smoky Black Pearl',
  'Smoky Cream Pearl',
  'Wild Amber Champagne Pearl',
  'Wild Amber Cream Champagne Pearl',
  'Wild Bay Pearl',
  'Wild Buckskin Pearl',
  'Wild Perlino Pearl',
];

const everyPlainColor = [
  ...bays,
  ...blacks,
  ...buckskins,
  ...chestnuts,
  ...creams,
  ...greys,
  ...palominos,
  ...seals,
];
const everyDunAndRoan = [...everyPlainColor, ...duns, ...roans];
const everySilver = [...everyDunAndRoan, ...silvers, ...silverDunsAndRoans];
/** The American Bashkir Curly and the American Indian Horse. */
const everyChampagne = [
  ...everySilver,
  ...champagnes,
  ...silverChampagnes,
  ...champagneDuns,
  ...silverChampagneDuns,
];
/** The American Paint Horse and the American Quarter Horse. */
const everyPearl = [...everyChampagne, ...pearls];
/** The Albanian and the Altwürttemberger. */
const solidsAndGreys = [...bays, ...blacks, ...chestnuts, ...greys, ...seals];

/** Blood Bay -> bloodbay.webp */
function pictureOf(colorName) {
  return `${colorName.toLowerCase().replaceAll(' ', '')}.webp`;
}

/** One breed's entry: its painted colors, and any color that borrows another's picture. */
function paintedBreed(folder, colorNames, borrowed = {}) {
  return Object.freeze({
    folder,
    colors: Object.freeze({
      ...Object.fromEntries(colorNames.map(colorName => [colorName, pictureOf(colorName)])),
      ...borrowed,
    }),
  });
}

export const coatImages = Object.freeze({
  'Abaco Barb': paintedBreed('/images/breeds/abacoBarb', [
    ...bays,
    ...blacks,
    ...chestnuts,
    ...plainRoans,
    ...seals,
  ]),
  Abaga: paintedBreed('/images/breeds/abaga', [...blacks, ...seals]),
  Abyssinian: paintedBreed('/images/breeds/abyssinian', everyDunAndRoan),
  Adaev: paintedBreed('/images/breeds/adaev', everyDunAndRoan),
  Aegidienberger: paintedBreed('/images/breeds/aegidienberger', everySilver),
  'Akhal-Teke': paintedBreed('/images/breeds/akhal-teke', everyPlainColor),
  Albanian: paintedBreed('/images/breeds/albanian', solidsAndGreys),
  Altai: paintedBreed('/images/breeds/altai', [
    ...solidsAndGreys,
    'Bay Dun',
    'Grulla',
    'Red Dun',
    'Seal Dun',
    ...plainRoans,
    'Bay Dun Roan',
    'Grulla Roan',
    'Red Dun Roan',
  ]),
  'Alter Real': paintedBreed('/images/breeds/alterReal', solidsAndGreys),
  Altwürttemberger: paintedBreed('/images/breeds/altwurttemberger', solidsAndGreys),
  'American Bashkir Curly': paintedBreed('/images/breeds/americanBashkirCurly', everyChampagne),
  'American Belgian Draft': paintedBreed('/images/breeds/americanBelgianDraft', [
    ...bays,
    ...blacks,
    ...chestnuts,
    ...plainRoans,
    ...seals,
  ]),
  'American Cream Draft': paintedBreed('/images/breeds/americanCreamDraft', [
    'Gold Champagne',
    'Gold Cream Champagne',
  ]),
  'American Indian Horse': paintedBreed('/images/breeds/americanIndianHorse', everyChampagne),
  'American Miniature Horse': paintedBreed('/images/breeds/americanMiniatureHorse', [
    ...bays,
    ...blacks,
    ...buckskins,
    ...chestnuts,
    'Smoky Black',
    ...greys,
    ...palominos,
    ...seals,
    'Bay Dun',
    'Dunalino',
    'Dunskin',
    'Grulla',
    'Red Dun',
    'Seal Brown Dunskin',
    'Seal Dun',
    'Smoky Grulla',
    ...plainRoans,
    'Bay Dun Roan',
    'Buckskin Roan',
    'Grulla Roan',
    'Palomino Roan',
    'Red Dun Roan',
    'Silver Bay',
    'Silver Black',
    'Silver Buckskin',
    'Silver Seal',
    'Silver Smoky Black',
    ...silverDunsAndRoans,
    'Amber Champagne',
    'Amber Cream Champagne',
    'Classic Champagne',
    'Classic Cream Champagne',
    'Gold Champagne',
    'Gold Cream Champagne',
    'Sable Champagne',
    'Sable Cream Champagne',
    'Wild Amber Champagne',
    'Wild Amber Cream Champagne',
    'Silver Amber Champagne',
    'Silver Amber Cream Champagne',
    'Silver Classic Champagne',
    'Silver Classic Cream Champagne',
    'Silver Sable Champagne',
    'Silver Sable Cream Champagne',
    'Amber Champagne Dun',
    'Amber Cream Dun Champagne',
    'Classic Champagne Dun',
    'Classic Champagne Roan',
    'Classic Cream Dun Champagne',
    'Gold Champagne Dun',
    'Gold Cream Dun Champagne',
    'Sable Champagne Dun',
    'Sable Cream Dun Champagne',
    'Silver Amber Cream Dun Champagne',
    'Silver Amber Dun Champagne',
    'Silver Classic Cream Dun Champagne',
    'Silver Classic Dun Champagne',
    'Silver Sable Cream Dun Champagne',
    'Silver Sable Dun Champagne',
  ]),
  'American Paint Horse': paintedBreed('/images/breeds/americanPaintHorse', everyPearl),
  'American Quarter Horse': paintedBreed('/images/breeds/americanQuarterHorse', everyPearl),
  'American Saddlebred': paintedBreed(
    '/images/breeds/american_saddlebred',
    [
      ...everyPlainColor,
      ...champagnes,
      ...silvers,
      ...silverChampagnes,
      'Dominant White',
      'Compound Dominant White',
    ],
    // One W22 copy was plain Dominant White before the owner's names (q315); it keeps the picture.
    { 'Dominant White Sabino': 'dominantwhite.webp' },
  ),
  'Hackney Pony': paintedBreed('/images/breeds/hackneyPony', [
    ...bays,
    ...blacks,
    ...chestnuts,
    ...seals,
  ]),
  Morgan: paintedBreed('/images/breeds/morgan', everySilver),
});
