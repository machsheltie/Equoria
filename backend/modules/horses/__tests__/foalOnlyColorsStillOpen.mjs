/**
 * The breeds that still have colors or looks only their foals can have (Equoria-dklvd), grouped by those colors.
 *
 * Read by everyFoalColorIsSold.test.mjs, which wants the breed files to give exactly this list: a breed whose colors are all
 * sold must leave it, and a new gap in any breed fails. Each landing of Equoria-dklvd takes its breeds out; nothing is added
 * without an owner ruling. The two W20, two splash and two leopard entries are looks without a color name of their own.
 */
export const foalOnlyColorsStillOpen = [
  {
    foalOnly: [
      'Black Seal Brown',
      'Blood Bay',
      'Chocolate Seal Brown',
      'Copper Bay',
      'Dark Chestnut',
      'Dark Seal Brown',
      'Fading Black',
      'Golden Bay',
      'Golden Chestnut',
      'Honey Bay',
      'Light Chestnut',
      'Light Seal Brown',
      'Liver Chestnut',
      'Mahogany Bay',
      'Mahogany Seal Brown',
      'Nonfading Black',
      'Red Chestnut',
      'Standard Bay',
      'Standard Chestnut',
      'Standard Seal Brown',
      'Wild Bay',
    ],
    breeds: ['Camargue horse', 'Heck horse'],
  },
  {
    foalOnly: [
      'Black Seal Brown',
      'Blood Bay',
      'Chocolate Seal Brown',
      'Copper Bay',
      'Dark Chestnut',
      'Dark Seal Brown',
      'Fading Black',
      'Golden Bay',
      'Golden Chestnut',
      'Honey Bay',
      'Light Chestnut',
      'Light Seal Brown',
      'Liver Chestnut',
      'Mahogany Bay',
      'Mahogany Seal Brown',
      'Nonfading Black',
      'Red Chestnut',
      'Red Dun',
      'Standard Bay',
      'Standard Chestnut',
      'Standard Seal Brown',
      'Wild Bay',
    ],
    breeds: ['Sorraia'],
  },
];
