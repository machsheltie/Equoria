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
/** The Alter Real's White Grey has not been painted yet. */
const greysButWhite = [
  'Dapple Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Rose Grey',
  'Steel Grey',
];
const greys = [...greysButWhite, 'White Grey'];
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

/**
 * Owner ruling 2026-12-23: Sealskin is Seal Buckskin, and its pictures are gone. Horses
 * still named Sealskin show Seal Buckskin until the name goes too.
 */
const sealskin = { Sealskin: 'sealbuckskin.webp' };

export const coatImages = Object.freeze({
  'Abaco Barb': paintedBreed('/images/breeds/abacoBarb', [
    ...bays,
    ...blacks,
    ...chestnuts,
    ...plainRoans,
    ...seals,
  ]),
  // No Abaga carries cream, so it has no Seal Buckskin: an old Sealskin one is a seal brown.
  Abaga: paintedBreed('/images/breeds/abaga', [...blacks, ...seals], {
    Sealskin: 'standardsealbrown.webp',
  }),
  Abyssinian: paintedBreed('/images/breeds/abyssinian', everyDunAndRoan, sealskin),
  Adaev: paintedBreed('/images/breeds/adaev', everyDunAndRoan, sealskin),
  Aegidienberger: paintedBreed('/images/breeds/aegidienberger', everySilver, sealskin),
  'Akhal-Teke': paintedBreed('/images/breeds/akhal-teke', everyPlainColor, sealskin),
  'Alter Real': paintedBreed('/images/breeds/alterReal', [
    ...bays,
    ...blacks,
    ...chestnuts,
    ...greysButWhite,
    ...seals,
  ]),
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
    { ...sealskin, 'Dominant White Sabino': 'dominantwhite.webp' },
  ),
  'Hackney Pony': paintedBreed('/images/breeds/hackneyPony', [
    ...bays,
    ...blacks,
    ...chestnuts,
    ...seals,
  ]),
  Morgan: paintedBreed('/images/breeds/morgan', everySilver, sealskin),
});
