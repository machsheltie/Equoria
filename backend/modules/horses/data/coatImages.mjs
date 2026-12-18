/**
 * Coat-color portraits per breed (Equoria-de7ts).
 *
 * Owner request 2026-10-28: a breed's portrait follows the horse's coat color.
 * Each color (colorName + shade from calculatePhenotype) maps to one of the
 * owner's image names; most image names have two or more files (variants). When
 * a horse is created it rolls ONE variant of its color and keeps it in
 * horses.imageUrl, so its picture never changes.
 *
 * The color-to-image mapping was approved by the owner (decisions page q269,
 * 2026-10-28: "match up the current color + shade system to the ones I turned in").
 *
 * Shape, per breed name:
 *   folder: the public URL folder the files live in (frontend/public/...).
 *   images: image name -> its files in that folder. The files are ~1024px WebP
 *           copies of the owner's originals (q275, 2026-10-29: the originals stay
 *           out of the repo), named as she delivered them (e.g. the misspelled
 *           'classsicchampagne'), except the second rosegrey2 original, whose
 *           copy is rosegrey5 so all five rose grey portraits are used (q276).
 *   colors: colorName -> either
 *             - an image name, or a list of image names (any shade), or
 *             - { shade: image name | image names } (one entry per shade).
 *           Every file of every listed image name is one variant.
 * A color, or a shade of a color, that is not listed has no portrait yet: the
 * horse keeps no stored image and the page shows the breed's single picture.
 *
 * To give another breed portraits, add its entry here with the same shape.
 */

/** name1.webp ... nameN.webp: the numbered variants of one portrait. */
function numbered(name, count = 2) {
  return Array.from({ length: count }, (_, i) => `${name}${i + 1}.webp`);
}

const saddlebredImages = {
  standardbay: numbered('standardbay'),
  mahoganybay: numbered('mahoganybay'),
  goldenbay: numbered('goldenbay'),
  bloodbay: numbered('bloodbay'),
  copperbay: numbered('copperbay'),
  wildbay: numbered('wildbay'),
  redchestnut: numbered('redchestnut'),
  darkchestnut: numbered('darkchestnut'),
  liverchestnut: numbered('liverchestnut'),
  lightchestnut: numbered('lightchestnut'),
  goldenchestnut: numbered('goldenchestnut'),
  nonfadingblack: numbered('nonfadingblack'),
  fadingblack: numbered('fadingblack'),
  smokyblack: numbered('smokyblack'),
  goldenbuckskin: numbered('goldenbuckskin'),
  classicbuckskin: numbered('classicbuckskin'),
  buttermilkbuckskin: numbered('buttermilkbuckskin'),
  sealbuckskin: numbered('sealbuckskin', 1),
  goldenpalomino: numbered('goldenpalomino'),
  lightpalomino: numbered('lightpalomino'),
  darkpalomino: numbered('darkpalomino'),
  chocolatepalomino: numbered('chocolatepalomino'),
  classicpalomino: numbered('classicpalomino'),
  cremello: numbered('cremello'),
  perlino: numbered('perlino'),
  smokycream: numbered('smokycream'),
  sealperlino: numbered('sealperlino'),
  darksealbrown: numbered('darksealbrown'),
  lightsealbrown: numbered('lightsealbrown'),
  sealskin: numbered('sealskin'),
  goldchampagne: numbered('goldchampagne'),
  classsicchampagne: numbered('classsicchampagne'),
  amberchampagne: numbered('amberchampagne'),
  sablechampagne: numbered('sablechampagne'),
  dapplegrey: numbered('dapplegrey'),
  lightdapplegrey: numbered('lightdapplegrey'),
  steelgrey: numbered('steelgrey'),
  rosegrey: numbered('rosegrey', 5),
  whitegrey: numbered('whitegrey'),
  fleabittengrey: numbered('fleabittengrey'),
  dominantwhite: numbered('dominantwhite'),
  compounddominantwhite: numbered('compounddominantwhite', 1),
  ambercreamchampagne: numbered('ambercreamchampagne'),
  classiccreamchampagne: numbered('classiccreamchampagne'),
  sablecreamchampagne: numbered('sablecreamchampagne', 1),
  goldcreamchampagne: numbered('goldcreamchampagne'),
  ivorychampagne: numbered('ivorychampagne'),
};

// Keyed by the horse's color name (Equoria-7woyj: the owner's names; a color
// family's shade is part of the name, e.g. Bay + dark = Mahogany Bay).
const saddlebredColors = {
  'Standard Bay': 'standardbay',
  'Mahogany Bay': 'mahoganybay',
  'Golden Bay': 'goldenbay',
  'Blood Bay': 'bloodbay',
  'Copper Bay': 'copperbay',
  'Wild Bay': 'wildbay',
  'Red Chestnut': 'redchestnut',
  'Dark Chestnut': 'darkchestnut',
  'Liver Chestnut': 'liverchestnut',
  'Light Chestnut': 'lightchestnut',
  'Golden Chestnut': 'goldenchestnut',
  'Nonfading Black': 'nonfadingblack',
  'Fading Black': 'fadingblack',
  'Smoky Black': 'smokyblack',
  'Golden Buckskin': 'goldenbuckskin',
  'Classic Buckskin': 'classicbuckskin',
  'Buttermilk Buckskin': 'buttermilkbuckskin',
  'Seal Buckskin': 'sealbuckskin',
  'Golden Palomino': 'goldenpalomino',
  'Light Palomino': 'lightpalomino',
  'Dark Palomino': 'darkpalomino',
  'Chocolate Palomino': 'chocolatepalomino',
  Cremello: 'cremello',
  Perlino: 'perlino',
  'Smoky Cream': 'smokycream',
  'Seal Perlino': 'sealperlino',
  'Dark Seal Brown': 'darksealbrown',
  'Light Seal Brown': 'lightsealbrown',
  Sealskin: 'sealskin',
  // Owner 2026-12-08 (Equoria-yi7o2): three new Seal Brown shades. Until the
  // owner's own art for them exists they borrow the nearest seal brown portrait:
  // Black Seal Brown the near-black Sealskin, Mahogany and Chocolate Seal Brown
  // the Dark Seal Brown. When their art arrives, point these at the new image
  // names; horses created before then keep the portrait they rolled.
  'Black Seal Brown': 'sealskin',
  'Mahogany Seal Brown': 'darksealbrown',
  'Chocolate Seal Brown': 'darksealbrown',
  // Owner 2026-12-10 (Equoria-ra3gs): Saddlebreds now roll Standard Seal Brown
  // too. It has no art of its own yet, so it borrows the Dark Seal Brown portrait.
  'Standard Seal Brown': 'darksealbrown',
  'Gold Champagne': 'goldchampagne',
  'Classic Champagne': 'classsicchampagne',
  'Amber Champagne': 'amberchampagne',
  // Seal Brown + Champagne is Sable Champagne (owner ruling q276, 2026-10-29).
  'Sable Champagne': 'sablechampagne',
  'Dapple Grey': 'dapplegrey',
  'Light Dapple Grey': 'lightdapplegrey',
  'Steel Grey': 'steelgrey',
  'Rose Grey': 'rosegrey',
  'White Grey': 'whitegrey',
  'Fleabitten Grey': 'fleabittengrey',
  // Owner added these portraits 2026-10-29.
  'Dominant White': 'dominantwhite',
  'Compound Dominant White': 'compounddominantwhite',
  // One W22 copy was plain Dominant White before the owner's names (q315); it keeps the picture.
  'Dominant White Sabino': 'dominantwhite',
  'Amber Cream Champagne': 'ambercreamchampagne',
  'Classic Cream Champagne': 'classiccreamchampagne',
  'Sable Cream Champagne': 'sablecreamchampagne',
  'Gold Cream Champagne': 'goldcreamchampagne',
  'Ivory Champagne': 'ivorychampagne',
  // Owner added these portraits 2026-10-30 (q320).
  'Classic Palomino': 'classicpalomino',
  // Owner 2026-12-18 (Q-DESK-941 A): the Saddlebred colour commit added these colors. Until the owner's
  // own art for them is added to the repo (her untracked PNG/JPG files are not shipped; the game serves WebP),
  // each borrows the closest existing portrait. When her art arrives, point these at the new image names.
  'Copper Buckskin': 'goldenbuckskin',
  'Honey Bay': 'goldenbay',
  'Isabella Palomino': 'lightpalomino',
  'Standard Chestnut': 'redchestnut',
  'Wild Amber Champagne': 'amberchampagne',
  'Wild Amber Cream Champagne': 'ambercreamchampagne',
  'Wild Buckskin': 'classicbuckskin',
  'Wild Perlino': 'perlino',
  // Owner 2026-12-10/14 (Equoria-ml2mc, Q-DESK-644): Saddlebreds carry silver. Until the owner's
  // own silver art exists, each silver color borrows the portrait of the same color without silver
  // (Silver Seal the Dark Seal Brown, as Standard Seal Brown does). When her art arrives, point
  // these at the new image names; horses created before then keep the portrait they rolled.
  'Silver Bay': 'standardbay',
  'Silver Black': 'nonfadingblack',
  'Silver Buckskin': 'classicbuckskin',
  'Silver Seal': 'darksealbrown',
  'Silver Smoky Black': 'smokyblack',
  'Silver Perlino': 'perlino',
  'Silver Smoky Cream': 'smokycream',
  'Silver Amber Champagne': 'amberchampagne',
  'Silver Classic Champagne': 'classsicchampagne',
  'Silver Sable Champagne': 'sablechampagne',
  'Silver Amber Cream Champagne': 'ambercreamchampagne',
  'Silver Classic Cream Champagne': 'classiccreamchampagne',
  'Silver Sable Cream Champagne': 'sablecreamchampagne',
  'Silver Ivory Champagne': 'ivorychampagne',
};

export const coatImages = Object.freeze({
  'American Saddlebred': Object.freeze({
    folder: '/images/breeds/american_saddlebred',
    images: saddlebredImages,
    colors: saddlebredColors,
  }),
});
