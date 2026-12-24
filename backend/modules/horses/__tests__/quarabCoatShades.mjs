// Shade splits for quarabCoatColors.test.mjs (Equoria-0r2eu, review 1). Hard-coded; never read from the seed or from the
// Quarter Horse's table, so a wrong Quarab shade weight fails even when the seed and its migration agree.
// Every shade entry of the Quarab: [color, the loci that make it over a plain base, expected percent of each coat name, or
// of "name / shade" where the shade is stored beside the name]. Dun is D/nd1, the pair a Quarab founder carries. Red
// Roan's 0.45 / 0.35 / 0.2 weights round to 5 / 4 / 2 of 11 slots in the shared shade roll (coatShade.mjs).
// Equoria-j6cg4 (owner rulings 2026-12-17 and 2026-12-22): every shade of every color the breed carries. Combination colors
// that had no shades before take light 30, standard 40, dark 30.
// Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
// All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
// Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
// This replaces any line above that says otherwise.
// Light, standard and dark for nine silver colors (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade;
// they authorise changing this test).
// Old contract: Silver Seal, Silver Smoky Black and seven Silver champagnes had older words (brushed bronze, steel, peachy...),
// two of them only two words. New contract: three words each; the colors are as common as they were.
const combinationColors = [
  ['Red Dun Roan', { E_Extension: 'e/e', D_Dun: 'D/nd1', Rn_Roan: 'Rn/rn' }],
  ['Chestnut Pearl Dun', { E_Extension: 'e/e', D_Dun: 'D/nd1', Prl_Pearl: 'prl/prl' }],
  ['Chestnut Pearl Roan', { E_Extension: 'e/e', Rn_Roan: 'Rn/rn', Prl_Pearl: 'prl/prl' }],
  ['Gold Champagne Pearl', { E_Extension: 'e/e', Ch_Champagne: 'Ch/n', Prl_Pearl: 'prl/prl' }],
  ['Dunalino', { E_Extension: 'e/e', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }],
  [
    'Gold Cream Dun Champagne',
    { E_Extension: 'e/e', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Ivory Dun Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'n/Cr',
      D_Dun: 'D/nd1',
      Ch_Champagne: 'Ch/n',
      Prl_Pearl: 'n/prl',
    },
  ],
  ['Palomino Roan', { E_Extension: 'e/e', Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' }],
  [
    'Gold Cream Pearl Champagne',
    { E_Extension: 'e/e', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n', Prl_Pearl: 'n/prl' },
  ],
  ['Cremello Dun', { E_Extension: 'e/e', Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1' }],
  ['Cremello Pearl', { E_Extension: 'e/e', Cr_Cream: 'Cr/Cr', Prl_Pearl: 'n/prl' }],
  [
    'Ivory Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr', Ch_Champagne: 'Ch/n' },
  ],
  ['Grulla Roan', { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', Rn_Roan: 'Rn/rn' }],
  [
    'Black Pearl Dun',
    { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', Prl_Pearl: 'prl/prl' },
  ],
  [
    'Silver Black Pearl',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n', Prl_Pearl: 'prl/prl' },
  ],
  [
    'Silver Classic Dun Champagne',
    { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Black Pearl Roan',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn', Prl_Pearl: 'prl/prl' },
  ],
  [
    'Classic Champagne Roan',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Rn_Roan: 'Rn/rn' },
  ],
  [
    'Classic Champagne Pearl',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Prl_Pearl: 'prl/prl' },
  ],
  ['Silver Blue Roan', { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }],
  ['Smoky Grulla', { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }],
  [
    'Classic Cream Dun Champagne',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Silver Dapple Grulla',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
  ],
  [
    'Silver Classic Cream Dun Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      Cr_Cream: 'n/Cr',
      D_Dun: 'D/nd1',
      Z_Silver: 'Z/n',
      Ch_Champagne: 'Ch/n',
    },
  ],
  [
    'Silver Ivory Dun Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'n/Cr',
      D_Dun: 'D/nd1',
      Z_Silver: 'Z/n',
      Ch_Champagne: 'Ch/n',
      Prl_Pearl: 'n/prl',
    },
  ],
  [
    'Classic Cream Pearl Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Prl_Pearl: 'n/prl',
    },
  ],
  ['Smoky Cream Dun', { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1' }],
  [
    'Smoky Cream Pearl',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', Prl_Pearl: 'n/prl' },
  ],
  [
    'Silver Smoky Cream',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' },
  ],
  ['Bay Dun Roan', { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', Rn_Roan: 'Rn/rn' }],
  ['Bay Pearl Dun', { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', Prl_Pearl: 'prl/prl' }],
  ['Silver Bay Dun', { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n' }],
  [
    'Silver Bay Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n', Prl_Pearl: 'prl/prl' },
  ],
  [
    'Silver Amber Dun Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
  ],
  ['Bay Roan', { E_Extension: 'E/e', A_Agouti: 'A/a', Rn_Roan: 'Rn/rn' }],
  [
    'Amber Champagne Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', Prl_Pearl: 'prl/prl' },
  ],
  ['Silver Bay Roan', { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }],
  ['Dunskin', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }],
  [
    'Amber Cream Dun Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Silver Dunskin',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
  ],
  [
    'Silver Amber Cream Dun Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'n/Cr',
      D_Dun: 'D/nd1',
      Z_Silver: 'Z/n',
      Ch_Champagne: 'Ch/n',
    },
  ],
  ['Buckskin Roan', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' }],
  [
    'Amber Cream Pearl Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Prl_Pearl: 'n/prl',
    },
  ],
  ['Perlino Dun', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1' }],
  ['Perlino Pearl', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr', Prl_Pearl: 'n/prl' }],
  ['Silver Perlino', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' }],
  ['Perlino Roan', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr', Rn_Roan: 'Rn/rn' }],
  ['Seal Dun', { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1' }],
  ['Seal Brown Roan', { E_Extension: 'E/e', A_Agouti: 'At/a', Rn_Roan: 'Rn/rn' }],
  [
    'Seal Pearl Dun',
    { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1', Prl_Pearl: 'prl/prl' },
  ],
  [
    'Sable Champagne Dun',
    { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Silver Seal Brown Dun',
    { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
  ],
  [
    'Silver Sable Dun Champagne',
    { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
  ],
  ['Seal Pearl', { E_Extension: 'E/e', A_Agouti: 'At/a', Prl_Pearl: 'prl/prl' }],
  ['Sable Champagne', { E_Extension: 'E/e', A_Agouti: 'At/a', Ch_Champagne: 'Ch/n' }],
  [
    'Sable Champagne Pearl',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Ch_Champagne: 'Ch/n', Prl_Pearl: 'prl/prl' },
  ],
  [
    'Seal Brown Dunskin',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
  ],
  [
    'Seal Brown Pearl Cream',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' },
  ],
  [
    'Sable Cream Dun Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/Cr',
      D_Dun: 'D/nd1',
      Ch_Champagne: 'Ch/n',
    },
  ],
  [
    'Silver Sable Cream Dun Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/Cr',
      D_Dun: 'D/nd1',
      Z_Silver: 'Z/n',
      Ch_Champagne: 'Ch/n',
    },
  ],
  [
    'Sable Cream Champagne',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Sable Cream Pearl Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Prl_Pearl: 'n/prl',
    },
  ],
  ['Seal Perlino', { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr' }],
  [
    'Seal Perlino Pearl',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr', Prl_Pearl: 'n/prl' },
  ],
  ['Wild Bay Pearl', { E_Extension: 'E/e', A_Agouti: 'A+/a', Prl_Pearl: 'prl/prl' }],
  ['Wild Amber Champagne', { E_Extension: 'E/e', A_Agouti: 'A+/a', Ch_Champagne: 'Ch/n' }],
  [
    'Wild Amber Champagne Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A+/a', Ch_Champagne: 'Ch/n', Prl_Pearl: 'prl/prl' },
  ],
  ['Wild Buckskin', { E_Extension: 'E/e', A_Agouti: 'A+/a', Cr_Cream: 'n/Cr' }],
  [
    'Wild Buckskin Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A+/a', Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' },
  ],
  [
    'Wild Amber Cream Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A+/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
  ],
  [
    'Wild Amber Cream Champagne Pearl',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A+/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Prl_Pearl: 'n/prl',
    },
  ],
  ['Wild Perlino', { E_Extension: 'E/e', A_Agouti: 'A+/a', Cr_Cream: 'Cr/Cr' }],
  [
    'Wild Perlino Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A+/a', Cr_Cream: 'Cr/Cr', Prl_Pearl: 'n/prl' },
  ],
];
export const shadeTable = [
  ...combinationColors.map(([color, loci]) => [
    color,
    loci,
    { [`${color} / light`]: 30, [color]: 40, [`${color} / dark`]: 30 },
  ]),
  [
    'Seal Buckskin',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr' },
    {
      'Seal Buckskin / light': 33.33333,
      'Seal Buckskin': 33.33333,
      'Seal Buckskin / dark': 33.33333,
    },
  ],
  [
    'Chestnut',
    { E_Extension: 'e/e' },
    {
      'Standard Chestnut': 29,
      'Red Chestnut': 32,
      'Light Chestnut': 11,
      'Golden Chestnut': 7,
      'Dark Chestnut': 21,
    },
  ],
  [
    'Bay',
    { E_Extension: 'E/e', A_Agouti: 'A/a' },
    {
      'Standard Bay': 49,
      'Golden Bay': 9,
      'Blood Bay': 12,
      'Copper Bay': 9,
      'Mahogany Bay': 16,
      'Honey Bay': 5,
    },
  ],
  [
    'Seal Brown',
    { E_Extension: 'E/e', A_Agouti: 'At/a' },
    {
      'Standard Seal Brown': 16.66667,
      'Dark Seal Brown': 16.66667,
      'Light Seal Brown': 16.66667,
      'Black Seal Brown': 16.66667,
      'Mahogany Seal Brown': 16.66667,
      'Chocolate Seal Brown': 16.66667,
    },
  ],
  ['Black', { E_Extension: 'E/e', A_Agouti: 'a/a' }, { 'Nonfading Black': 50, 'Fading Black': 50 }],
  [
    'Palomino',
    { E_Extension: 'e/e', Cr_Cream: 'n/Cr' },
    {
      'Classic Palomino': 35,
      'Golden Palomino': 25,
      'Light Palomino': 15,
      'Dark Palomino': 12,
      'Chocolate Palomino': 8,
      'Isabella Palomino': 5,
    },
  ],
  [
    'Buckskin',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
    {
      'Classic Buckskin': 45,
      'Golden Buckskin': 28,
      'Buttermilk Buckskin': 17,
      'Copper Buckskin': 10,
    },
  ],
  [
    'Smoky Black',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    { 'Smoky Black': 100 },
  ],
  [
    'Grulla',
    { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1' },
    {
      'Grulla / light': 20,
      Grulla: 20,
      'Grulla / mouse': 20,
      'Grulla / slate': 20,
      'Grulla / dark': 20,
    },
  ],
  [
    'Red Dun',
    { E_Extension: 'e/e', D_Dun: 'D/nd1' },
    { 'Red Dun / light': 40, 'Red Dun': 30, 'Red Dun / dark': 30 },
  ],
  [
    'Bay Dun',
    { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1' },
    { 'Bay Dun / light': 30, 'Bay Dun': 40, 'Bay Dun / dark': 30 },
  ],
  [
    'Cremello',
    { E_Extension: 'e/e', Cr_Cream: 'Cr/Cr' },
    { 'Cremello / light': 30, Cremello: 40, 'Cremello / dark': 30 },
  ],
  [
    'Perlino',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr' },
    { 'Perlino / light': 30, Perlino: 40, 'Perlino / dark': 30 },
  ],
  [
    'Smoky Cream',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr' },
    { 'Smoky Cream': 50, 'Smoky Cream / dark': 50 },
  ],
  [
    'Gold Champagne',
    { E_Extension: 'e/e', Ch_Champagne: 'Ch/n' },
    { 'Gold Champagne / light': 30, 'Gold Champagne': 40, 'Gold Champagne / dark': 30 },
  ],
  [
    'Amber Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Ch_Champagne: 'Ch/n' },
    { 'Amber Champagne / light': 30, 'Amber Champagne': 70 },
  ],
  [
    'Classic Champagne',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n' },
    { 'Classic Champagne / light': 30, 'Classic Champagne': 40, 'Classic Champagne / dark': 30 },
  ],
  [
    'Gold Cream Champagne',
    { E_Extension: 'e/e', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Gold Cream Champagne / light': 30,
      'Gold Cream Champagne': 40,
      'Gold Cream Champagne / dark': 30,
    },
  ],
  [
    'Amber Cream Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Amber Cream Champagne / light': 30,
      'Amber Cream Champagne': 40,
      'Amber Cream Champagne / dark': 30,
    },
  ],
  [
    'Classic Cream Champagne',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Classic Cream Champagne / light': 30,
      'Classic Cream Champagne': 40,
      'Classic Cream Champagne / dark': 30,
    },
  ],
  [
    'Gold Champagne Dun',
    { E_Extension: 'e/e', Ch_Champagne: 'Ch/n', D_Dun: 'D/nd1' },
    { 'Gold Champagne Dun / light': 30, 'Gold Champagne Dun': 40, 'Gold Champagne Dun / dark': 30 },
  ],
  [
    'Amber Champagne Dun',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', D_Dun: 'D/nd1' },
    {
      'Amber Champagne Dun / light': 30,
      'Amber Champagne Dun': 40,
      'Amber Champagne Dun / dark': 30,
    },
  ],
  [
    'Classic Champagne Dun',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', D_Dun: 'D/nd1' },
    {
      'Classic Champagne Dun / light': 30,
      'Classic Champagne Dun': 40,
      'Classic Champagne Dun / dark': 30,
    },
  ],
  [
    'Blue Roan',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    { 'Blue Roan / light': 40, 'Blue Roan': 40, 'Blue Roan / dark': 20 },
  ],
  [
    'Red Roan',
    { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' },
    { 'Red Roan / light': 45.45455, 'Red Roan': 36.36364, 'Red Roan / dark': 18.18182 },
  ],
  [
    'Bay Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Prl_Pearl: 'prl/prl' },
    { 'Bay Pearl / light': 30, 'Bay Pearl': 40, 'Bay Pearl / dark': 30 },
  ],
  [
    'Chestnut Pearl',
    { E_Extension: 'e/e', Prl_Pearl: 'prl/prl' },
    { 'Chestnut Pearl / light': 30, 'Chestnut Pearl': 40, 'Chestnut Pearl / dark': 30 },
  ],
  [
    'Black Pearl',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Prl_Pearl: 'prl/prl' },
    { 'Black Pearl / light': 30, 'Black Pearl': 40, 'Black Pearl / dark': 30 },
  ],
  [
    'Buckskin Pearl',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' },
    { 'Buckskin Pearl / light': 30, 'Buckskin Pearl': 40, 'Buckskin Pearl / dark': 30 },
  ],
  [
    'Palomino Pearl',
    { E_Extension: 'e/e', Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' },
    { 'Palomino Pearl / light': 30, 'Palomino Pearl': 40, 'Palomino Pearl / dark': 30 },
  ],
  [
    'Smoky Black Pearl',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' },
    { 'Smoky Black Pearl / light': 30, 'Smoky Black Pearl': 40, 'Smoky Black Pearl / dark': 30 },
  ],
  [
    'Silver Bay',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n' },
    { 'Silver Bay / light': 30, 'Silver Bay': 40, 'Silver Bay / dark': 30 },
  ],
  [
    'Silver Black',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n' },
    { 'Silver Black / light': 30, 'Silver Black': 40, 'Silver Black / dark': 30 },
  ],
  [
    'Silver Buckskin',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    { 'Silver Buckskin / light': 30, 'Silver Buckskin': 40, 'Silver Buckskin / dark': 30 },
  ],
  [
    'Silver Seal',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Z_Silver: 'Z/n' },
    {
      'Silver Seal / light': 33.33333,
      'Silver Seal': 33.33333,
      'Silver Seal / dark': 33.33333,
    },
  ],
  [
    'Silver Smoky Black',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    { 'Silver Smoky Black / light': 30, 'Silver Smoky Black': 40, 'Silver Smoky Black / dark': 30 },
  ],
  [
    'Silver Grulla',
    { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
    { 'Silver Grulla / light': 30, 'Silver Grulla': 40, 'Silver Grulla / dark': 30 },
  ],
  [
    'Silver Amber Champagne',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Ch_Champagne: 'Ch/n', Z_Silver: 'Z/n' },
    {
      'Silver Amber Champagne / light': 33.33333,
      'Silver Amber Champagne': 33.33333,
      'Silver Amber Champagne / dark': 33.33333,
    },
  ],
  [
    'Silver Classic Champagne',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Z_Silver: 'Z/n' },
    {
      'Silver Classic Champagne / light': 33.33333,
      'Silver Classic Champagne': 33.33333,
      'Silver Classic Champagne / dark': 33.33333,
    },
  ],
  [
    'Silver Sable Champagne',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Ch_Champagne: 'Ch/n', Z_Silver: 'Z/n' },
    {
      'Silver Sable Champagne / light': 33.33333,
      'Silver Sable Champagne': 33.33333,
      'Silver Sable Champagne / dark': 33.33333,
    },
  ],
  [
    'Silver Amber Cream Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Z_Silver: 'Z/n',
    },
    {
      'Silver Amber Cream Champagne / light': 33.33333,
      'Silver Amber Cream Champagne': 33.33333,
      'Silver Amber Cream Champagne / dark': 33.33333,
    },
  ],
  [
    'Silver Classic Cream Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Z_Silver: 'Z/n',
    },
    {
      'Silver Classic Cream Champagne / light': 33.33333,
      'Silver Classic Cream Champagne': 33.33333,
      'Silver Classic Cream Champagne / dark': 33.33333,
    },
  ],
  [
    'Silver Sable Cream Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/Cr',
      Ch_Champagne: 'Ch/n',
      Z_Silver: 'Z/n',
    },
    {
      'Silver Sable Cream Champagne / light': 33.33333,
      'Silver Sable Cream Champagne': 33.33333,
      'Silver Sable Cream Champagne / dark': 33.33333,
    },
  ],
  [
    'Silver Ivory Champagne',
    {
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'Cr/Cr',
      Ch_Champagne: 'Ch/n',
      Z_Silver: 'Z/n',
    },
    {
      'Silver Ivory Champagne / light': 30,
      'Silver Ivory Champagne': 40,
      'Silver Ivory Champagne / dark': 30,
    },
  ],
  ['Dominant White', { W_DominantWhite: 'W3/w' }, { 'Dominant White / white': 100 }],
];
