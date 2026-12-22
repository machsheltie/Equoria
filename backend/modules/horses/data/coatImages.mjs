/**
 * Coat-color portraits per breed (Equoria-de7ts, Equoria-fowzj).
 *
 * Owner request 2026-10-28: a breed's portrait follows the horse's coat color.
 * Each color name maps to one image name; an image name has one or more files
 * (variants). When a horse is created it rolls ONE variant of its color and keeps
 * it in horses.imageUrl.
 *
 * Shape, per breed name:
 *   folder: the public URL folder the files live in (frontend/public/...).
 *   images: image name -> its files in that folder. The files are ~1024px WebP
 *           copies of the owner's originals (q275, 2026-10-29: the originals stay
 *           out of the repo).
 *   colors: colorName -> either
 *             - an image name, or a list of image names (any shade), or
 *             - { shade: image name | image names } (one entry per shade).
 *           Every file of every listed image name is one variant.
 * A color, or a shade of a color, that is not listed has no portrait yet: the
 * horse keeps no stored image and the page shows the breed's single picture.
 *
 * The owner names each painting after its color, so a breed's entry is made from
 * its color names: Blood Bay is bloodbay1.webp. To give another breed portraits,
 * add its files and their transparent copies (frontend/src/lib/horseStallImage.ts),
 * then its color names here. A color with several paintings goes in the second
 * argument with how many it has.
 */

/** Blood Bay -> bloodbay. */
function imageNameOf(colorName) {
  return colorName.toLowerCase().replaceAll(' ', '');
}

/** One breed's entry: its colors with one painting, and those with several. */
function paintedBreed(folder, onePainting, severalPaintings = {}, borrowed = {}) {
  const counts = {
    ...Object.fromEntries(onePainting.map(colorName => [colorName, 1])),
    ...severalPaintings,
  };
  const images = {};
  const colors = {};
  for (const [colorName, count] of Object.entries(counts)) {
    const imageName = imageNameOf(colorName);
    images[imageName] = Array.from({ length: count }, (_, i) => `${imageName}${i + 1}.webp`);
    colors[colorName] = imageName;
  }
  return Object.freeze({
    folder: `/images/breeds/${folder}`,
    images,
    colors: { ...colors, ...borrowed },
  });
}

const americanSaddlebred = paintedBreed(
  'american_saddlebred',
  [
    'Standard Bay',
    'Mahogany Bay',
    'Golden Bay',
    'Blood Bay',
    'Copper Bay',
    'Honey Bay',
    'Wild Bay',
    'Standard Chestnut',
    'Red Chestnut',
    'Dark Chestnut',
    'Liver Chestnut',
    'Light Chestnut',
    'Golden Chestnut',
    'Nonfading Black',
    'Fading Black',
    'Smoky Black',
    'Golden Buckskin',
    'Classic Buckskin',
    'Buttermilk Buckskin',
    'Copper Buckskin',
    'Seal Buckskin',
    'Wild Buckskin',
    'Classic Palomino',
    'Golden Palomino',
    'Light Palomino',
    'Dark Palomino',
    'Chocolate Palomino',
    'Isabella Palomino',
    'Cremello',
    'Perlino',
    'Seal Perlino',
    'Wild Perlino',
    'Smoky Cream',
    'Standard Seal Brown',
    'Dark Seal Brown',
    'Light Seal Brown',
    'Black Seal Brown',
    'Mahogany Seal Brown',
    'Chocolate Seal Brown',
    'Sealskin',
    'Gold Champagne',
    'Classic Champagne',
    'Amber Champagne',
    'Wild Amber Champagne',
    // Seal Brown + Champagne is Sable Champagne (owner ruling q276, 2026-10-29).
    'Sable Champagne',
    'Gold Cream Champagne',
    'Classic Cream Champagne',
    'Amber Cream Champagne',
    'Wild Amber Cream Champagne',
    'Sable Cream Champagne',
    'Ivory Champagne',
    'Silver Bay',
    'Silver Black',
    'Silver Buckskin',
    'Silver Seal',
    'Silver Smoky Black',
    'Silver Perlino',
    'Silver Smoky Cream',
    'Silver Amber Champagne',
    'Silver Classic Champagne',
    'Silver Sable Champagne',
    'Silver Amber Cream Champagne',
    'Silver Classic Cream Champagne',
    'Silver Sable Cream Champagne',
    'Silver Ivory Champagne',
    'Compound Dominant White',
  ],
  {
    'Dapple Grey': 4,
    'Light Dapple Grey': 4,
    'Fleabitten Grey': 4,
    'White Grey': 4,
    'Rose Grey': 6,
    'Steel Grey': 2,
    'Dominant White': 2,
  },
  // One W22 copy was plain Dominant White before the owner's names (q315); it keeps the picture.
  { 'Dominant White Sabino': 'dominantwhite' },
);

const morgan = paintedBreed(
  'morgan',
  [
    'Blood Bay',
    'Copper Bay',
    'Golden Bay',
    'Honey Bay',
    'Mahogany Bay',
    'Standard Bay',
    'Wild Bay',
    'Fading Black',
    'Nonfading Black',
    'Buttermilk Buckskin',
    'Classic Buckskin',
    'Copper Buckskin',
    'Golden Buckskin',
    'Seal Buckskin',
    'Wild Buckskin',
    'Dark Chestnut',
    'Golden Chestnut',
    'Light Chestnut',
    'Liver Chestnut',
    'Red Chestnut',
    'Standard Chestnut',
    'Cremello',
    'Perlino',
    'Seal Perlino',
    'Sealskin',
    'Smoky Black',
    'Smoky Cream',
    'Wild Perlino',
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
    'Fleabitten Grey',
    'Light Dapple Grey',
    'Rose Grey',
    'Steel Grey',
    'White Grey',
    'Classic Palomino',
    'Bay Dun Roan',
    'Bay Roan',
    'Blue Roan',
    'Buckskin Roan',
    'Grulla Roan',
    'Palomino Roan',
    'Perlino Roan',
    'Red Dun Roan',
    'Red Roan',
    'Seal Brown Roan',
    'Black Seal Brown',
    'Chocolate Seal Brown',
    'Dark Seal Brown',
    'Light Seal Brown',
    'Mahogany Seal Brown',
    'Standard Seal Brown',
    'Silver Bay',
    'Silver Bay Dun',
    'Silver Black',
    'Silver Buckskin',
    'Silver Dapple Grulla',
    'Silver Dunskin',
    'Silver Grulla',
    'Silver Perlino',
    'Silver Seal',
    'Silver Seal Brown Dun',
    'Silver Smoky Black',
    'Silver Smoky Cream',
  ],
  {
    'Dapple Grey': 2,
    'Chocolate Palomino': 2,
    'Dark Palomino': 2,
    'Golden Palomino': 2,
    'Isabella Palomino': 2,
    'Light Palomino': 2,
    'Silver Bay Roan': 2,
    'Silver Blue Roan': 2,
  },
);

const adaev = paintedBreed('adaev', [
  'Blood Bay',
  'Copper Bay',
  'Golden Bay',
  'Honey Bay',
  'Mahogany Bay',
  'Standard Bay',
  'Wild Bay',
  'Fading Black',
  'Nonfading Black',
  'Buttermilk Buckskin',
  'Classic Buckskin',
  'Copper Buckskin',
  'Golden Buckskin',
  'Seal Buckskin',
  'Wild Buckskin',
  'Dark Chestnut',
  'Golden Chestnut',
  'Light Chestnut',
  'Liver Chestnut',
  'Red Chestnut',
  'Standard Chestnut',
  'Cremello',
  'Perlino',
  'Seal Perlino',
  'Sealskin',
  'Smoky Black',
  'Smoky Cream',
  'Wild Perlino',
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
  'Dapple Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Rose Grey',
  'Steel Grey',
  'White Grey',
  'Chocolate Palomino',
  'Classic Palomino',
  'Dark Palomino',
  'Golden Palomino',
  'Isabella Palomino',
  'Light Palomino',
  'Bay Dun Roan',
  'Bay Roan',
  'Blue Roan',
  'Buckskin Roan',
  'Grulla Roan',
  'Palomino Roan',
  'Perlino Roan',
  'Red Dun Roan',
  'Red Roan',
  'Seal Brown Roan',
  'Black Seal Brown',
  'Chocolate Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Mahogany Seal Brown',
  'Standard Seal Brown',
]);

export const coatImages = Object.freeze({
  'American Saddlebred': americanSaddlebred,
  Morgan: morgan,
  Adaev: adaev,
});
