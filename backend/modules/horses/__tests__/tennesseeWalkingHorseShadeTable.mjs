// Tennessee Walking Horse shade tables (Equoria-a44iv): [color, the loci that make it, percent of each name or of
// "name / shade" where the shade is stored beside the name]. Hard-coded; never read from the seed under test.
// Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
// All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
// Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
// This replaces any line above that says otherwise.
export const shades = [
  [
    'Chestnut',
    { E_Extension: 'e/e', A_Agouti: 'a/a' },
    {
      'Standard Chestnut': 29,
      'Red Chestnut': 32,
      'Light Chestnut': 11,
      'Golden Chestnut': 7,
      'Dark Chestnut': 10.5,
      'Liver Chestnut': 10.5,
    },
  ],
  [
    'Bay',
    {},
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
    { A_Agouti: 'At/a' },
    {
      'Standard Seal Brown': 16.6667,
      'Dark Seal Brown': 16.6667,
      'Light Seal Brown': 16.6667,
      'Black Seal Brown': 16.6667,
      'Mahogany Seal Brown': 16.6667,
      'Chocolate Seal Brown': 16.6667,
    },
  ],
  ['Black', { A_Agouti: 'a/a' }, { 'Nonfading Black': 50, 'Fading Black': 50 }],
  [
    'Palomino',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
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
    { Cr_Cream: 'n/Cr' },
    {
      'Classic Buckskin': 45,
      'Golden Buckskin': 28,
      'Buttermilk Buckskin': 17,
      'Copper Buckskin': 10,
    },
  ],
  ['Smoky Black', { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }, { 'Smoky Black': 100 }],
  [
    'Grulla',
    { A_Agouti: 'a/a', D_Dun: 'D/nd1' },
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
    { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd1' },
    { 'Red Dun / light': 40, 'Red Dun': 30, 'Red Dun / dark': 30 },
  ],
  ['Bay Dun', { D_Dun: 'D/nd1' }, { 'Bay Dun / light': 30, 'Bay Dun': 40, 'Bay Dun / dark': 30 }],
  [
    'Red Roan',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    { 'Red Roan / light': 45.4533, 'Red Roan': 36.3633, 'Red Roan / dark': 18.1833 },
  ],
  [
    'Blue Roan',
    { A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    { 'Blue Roan / light': 40, 'Blue Roan': 40, 'Blue Roan / dark': 20 },
  ],
  [
    'Cremello',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr' },
    { 'Cremello / light': 30, Cremello: 40, 'Cremello / dark': 30 },
  ],
  ['Perlino', { Cr_Cream: 'Cr/Cr' }, { 'Perlino / light': 30, Perlino: 40, 'Perlino / dark': 30 }],
  [
    'Smoky Cream',
    { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr' },
    { 'Smoky Cream': 50, 'Smoky Cream / dark': 50 },
  ],
  [
    'Gold Champagne',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n' },
    { 'Gold Champagne / light': 30, 'Gold Champagne': 40, 'Gold Champagne / dark': 30 },
  ],
  [
    'Amber Champagne',
    { Ch_Champagne: 'Ch/n' },
    { 'Amber Champagne / light': 30, 'Amber Champagne': 70 },
  ],
  [
    'Classic Champagne',
    { A_Agouti: 'a/a', Ch_Champagne: 'Ch/n' },
    { 'Classic Champagne / light': 30, 'Classic Champagne': 40, 'Classic Champagne / dark': 30 },
  ],
  [
    'Seal Buckskin',
    { A_Agouti: 'At/a', Cr_Cream: 'n/Cr' },
    {
      'Seal Buckskin / light': 33.33333,
      'Seal Buckskin': 33.33333,
      'Seal Buckskin / dark': 33.33333,
    },
  ],
  [
    'Red Dun Roan',
    { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', Rn_Roan: 'Rn/rn' },
    { 'Red Dun Roan / light': 30, 'Red Dun Roan': 40, 'Red Dun Roan / dark': 30 },
  ],
  [
    'Gold Champagne Dun',
    { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    { 'Gold Champagne Dun / light': 30, 'Gold Champagne Dun': 40, 'Gold Champagne Dun / dark': 30 },
  ],
  [
    'Dunalino',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    { 'Dunalino / light': 30, Dunalino: 40, 'Dunalino / dark': 30 },
  ],
  [
    'Gold Cream Dun Champagne',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Gold Cream Dun Champagne / light': 30,
      'Gold Cream Dun Champagne': 40,
      'Gold Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Palomino Roan',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' },
    { 'Palomino Roan / light': 30, 'Palomino Roan': 40, 'Palomino Roan / dark': 30 },
  ],
  [
    'Gold Cream Champagne',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Gold Cream Champagne / light': 30,
      'Gold Cream Champagne': 40,
      'Gold Cream Champagne / dark': 30,
    },
  ],
  [
    'Cremello Dun',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1' },
    { 'Cremello Dun / light': 30, 'Cremello Dun': 40, 'Cremello Dun / dark': 30 },
  ],
  [
    'Ivory Dun Champagne',
    {
      E_Extension: 'e/e',
      A_Agouti: 'a/a',
      Cr_Cream: 'Cr/Cr',
      D_Dun: 'D/nd1',
      Ch_Champagne: 'Ch/n',
    },
    {
      'Ivory Dun Champagne / light': 30,
      'Ivory Dun Champagne': 40,
      'Ivory Dun Champagne / dark': 30,
    },
  ],
  [
    'Ivory Champagne',
    { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', Ch_Champagne: 'Ch/n' },
    { 'Ivory Champagne / light': 30, 'Ivory Champagne': 40, 'Ivory Champagne / dark': 30 },
  ],
  [
    'Grulla Roan',
    { A_Agouti: 'a/a', D_Dun: 'D/nd1', Rn_Roan: 'Rn/rn' },
    { 'Grulla Roan / light': 30, 'Grulla Roan': 40, 'Grulla Roan / dark': 30 },
  ],
  [
    'Classic Champagne Dun',
    { A_Agouti: 'a/a', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Classic Champagne Dun / light': 30,
      'Classic Champagne Dun': 40,
      'Classic Champagne Dun / dark': 30,
    },
  ],
  [
    'Classic Champagne Roan',
    { A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Rn_Roan: 'Rn/rn' },
    {
      'Classic Champagne Roan / light': 30,
      'Classic Champagne Roan': 40,
      'Classic Champagne Roan / dark': 30,
    },
  ],
  [
    'Smoky Grulla',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    { 'Smoky Grulla / light': 30, 'Smoky Grulla': 40, 'Smoky Grulla / dark': 30 },
  ],
  [
    'Classic Cream Dun Champagne',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Classic Cream Dun Champagne / light': 30,
      'Classic Cream Dun Champagne': 40,
      'Classic Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Classic Cream Champagne',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Classic Cream Champagne / light': 30,
      'Classic Cream Champagne': 40,
      'Classic Cream Champagne / dark': 30,
    },
  ],
  [
    'Smoky Cream Dun',
    { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1' },
    { 'Smoky Cream Dun / light': 30, 'Smoky Cream Dun': 40, 'Smoky Cream Dun / dark': 30 },
  ],
  [
    'Bay Dun Roan',
    { D_Dun: 'D/nd1', Rn_Roan: 'Rn/rn' },
    { 'Bay Dun Roan / light': 30, 'Bay Dun Roan': 40, 'Bay Dun Roan / dark': 30 },
  ],
  [
    'Amber Champagne Dun',
    { D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Amber Champagne Dun / light': 30,
      'Amber Champagne Dun': 40,
      'Amber Champagne Dun / dark': 30,
    },
  ],
  [
    'Bay Roan',
    { Rn_Roan: 'Rn/rn' },
    { 'Bay Roan / light': 30, 'Bay Roan': 40, 'Bay Roan / dark': 30 },
  ],
  [
    'Dunskin',
    { Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    { 'Dunskin / light': 30, Dunskin: 40, 'Dunskin / dark': 30 },
  ],
  [
    'Amber Cream Dun Champagne',
    { Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Amber Cream Dun Champagne / light': 30,
      'Amber Cream Dun Champagne': 40,
      'Amber Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Buckskin Roan',
    { Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' },
    { 'Buckskin Roan / light': 30, 'Buckskin Roan': 40, 'Buckskin Roan / dark': 30 },
  ],
  [
    'Amber Cream Champagne',
    { Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Amber Cream Champagne / light': 30,
      'Amber Cream Champagne': 40,
      'Amber Cream Champagne / dark': 30,
    },
  ],
  [
    'Perlino Dun',
    { Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1' },
    { 'Perlino Dun / light': 30, 'Perlino Dun': 40, 'Perlino Dun / dark': 30 },
  ],
  [
    'Perlino Roan',
    { Cr_Cream: 'Cr/Cr', Rn_Roan: 'Rn/rn' },
    { 'Perlino Roan / light': 30, 'Perlino Roan': 40, 'Perlino Roan / dark': 30 },
  ],
  [
    'Seal Dun',
    { A_Agouti: 'At/a', D_Dun: 'D/nd1' },
    { 'Seal Dun / light': 30, 'Seal Dun': 40, 'Seal Dun / dark': 30 },
  ],
  [
    'Seal Brown Roan',
    { A_Agouti: 'At/a', Rn_Roan: 'Rn/rn' },
    { 'Seal Brown Roan / light': 30, 'Seal Brown Roan': 40, 'Seal Brown Roan / dark': 30 },
  ],
  [
    'Sable Champagne Dun',
    { A_Agouti: 'At/a', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Sable Champagne Dun / light': 30,
      'Sable Champagne Dun': 40,
      'Sable Champagne Dun / dark': 30,
    },
  ],
  [
    'Sable Champagne',
    { A_Agouti: 'At/a', Ch_Champagne: 'Ch/n' },
    { 'Sable Champagne / light': 30, 'Sable Champagne': 40, 'Sable Champagne / dark': 30 },
  ],
  [
    'Seal Brown Dunskin',
    { A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    { 'Seal Brown Dunskin / light': 30, 'Seal Brown Dunskin': 40, 'Seal Brown Dunskin / dark': 30 },
  ],
  [
    'Sable Cream Dun Champagne',
    { A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Ch_Champagne: 'Ch/n' },
    {
      'Sable Cream Dun Champagne / light': 30,
      'Sable Cream Dun Champagne': 40,
      'Sable Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Sable Cream Champagne',
    { A_Agouti: 'At/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Sable Cream Champagne / light': 30,
      'Sable Cream Champagne': 40,
      'Sable Cream Champagne / dark': 30,
    },
  ],
  [
    'Seal Perlino',
    { A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr' },
    { 'Seal Perlino / light': 30, 'Seal Perlino': 40, 'Seal Perlino / dark': 30 },
  ],
  [
    'Wild Amber Champagne',
    { A_Agouti: 'A+/a', Ch_Champagne: 'Ch/n' },
    {
      'Wild Amber Champagne / light': 30,
      'Wild Amber Champagne': 40,
      'Wild Amber Champagne / dark': 30,
    },
  ],
  [
    'Wild Buckskin',
    { A_Agouti: 'A+/a', Cr_Cream: 'n/Cr' },
    { 'Wild Buckskin / light': 30, 'Wild Buckskin': 40, 'Wild Buckskin / dark': 30 },
  ],
  [
    'Wild Amber Cream Champagne',
    { A_Agouti: 'A+/a', Cr_Cream: 'n/Cr', Ch_Champagne: 'Ch/n' },
    {
      'Wild Amber Cream Champagne / light': 30,
      'Wild Amber Cream Champagne': 40,
      'Wild Amber Cream Champagne / dark': 30,
    },
  ],
  [
    'Wild Perlino',
    { A_Agouti: 'A+/a', Cr_Cream: 'Cr/Cr' },
    { 'Wild Perlino / light': 30, 'Wild Perlino': 40, 'Wild Perlino / dark': 30 },
  ],
  [
    'Silver Grulla',
    { A_Agouti: 'a/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
    { 'Silver Grulla / light': 30, 'Silver Grulla': 40, 'Silver Grulla / dark': 30 },
  ],
  [
    'Silver Classic Dun Champagne',
    { A_Agouti: 'a/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Classic Dun Champagne / light': 30,
      'Silver Classic Dun Champagne': 40,
      'Silver Classic Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Black',
    { A_Agouti: 'a/a', Z_Silver: 'Z/n' },
    { 'Silver Black / light': 30, 'Silver Black': 40, 'Silver Black / dark': 30 },
  ],
  [
    'Silver Blue Roan',
    { A_Agouti: 'a/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' },
    { 'Silver Blue Roan / light': 30, 'Silver Blue Roan': 40, 'Silver Blue Roan / dark': 30 },
  ],
  [
    'Silver Classic Champagne',
    { A_Agouti: 'a/a', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Classic Champagne / light': 30,
      'Silver Classic Champagne': 40,
      'Silver Classic Champagne / dark': 30,
    },
  ],
  [
    'Silver Dapple Grulla',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
    {
      'Silver Dapple Grulla / light': 30,
      'Silver Dapple Grulla': 40,
      'Silver Dapple Grulla / dark': 30,
    },
  ],
  [
    'Silver Classic Cream Dun Champagne',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Classic Cream Dun Champagne / light': 30,
      'Silver Classic Cream Dun Champagne': 40,
      'Silver Classic Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Smoky Black',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    { 'Silver Smoky Black / light': 30, 'Silver Smoky Black': 40, 'Silver Smoky Black / dark': 30 },
  ],
  [
    'Silver Classic Cream Champagne',
    { A_Agouti: 'a/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Classic Cream Champagne / light': 30,
      'Silver Classic Cream Champagne': 40,
      'Silver Classic Cream Champagne / dark': 30,
    },
  ],
  [
    'Silver Smoky Cream',
    { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' },
    { 'Silver Smoky Cream / light': 30, 'Silver Smoky Cream': 40, 'Silver Smoky Cream / dark': 30 },
  ],
  [
    'Silver Ivory Dun Champagne',
    { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Ivory Dun Champagne / light': 30,
      'Silver Ivory Dun Champagne': 40,
      'Silver Ivory Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Ivory Champagne',
    { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Ivory Champagne / light': 30,
      'Silver Ivory Champagne': 40,
      'Silver Ivory Champagne / dark': 30,
    },
  ],
  [
    'Silver Bay Dun',
    { D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
    { 'Silver Bay Dun / light': 30, 'Silver Bay Dun': 40, 'Silver Bay Dun / dark': 30 },
  ],
  [
    'Silver Amber Dun Champagne',
    { D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Amber Dun Champagne / light': 30,
      'Silver Amber Dun Champagne': 40,
      'Silver Amber Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Bay',
    { Z_Silver: 'Z/n' },
    { 'Silver Bay / light': 30, 'Silver Bay': 40, 'Silver Bay / dark': 30 },
  ],
  [
    'Silver Bay Roan',
    { Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' },
    { 'Silver Bay Roan / light': 30, 'Silver Bay Roan': 40, 'Silver Bay Roan / dark': 30 },
  ],
  [
    'Silver Amber Champagne',
    { Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Amber Champagne / light': 30,
      'Silver Amber Champagne': 40,
      'Silver Amber Champagne / dark': 30,
    },
  ],
  [
    'Silver Dunskin',
    { Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
    { 'Silver Dunskin / light': 30, 'Silver Dunskin': 40, 'Silver Dunskin / dark': 30 },
  ],
  [
    'Silver Amber Cream Dun Champagne',
    { Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Amber Cream Dun Champagne / light': 30,
      'Silver Amber Cream Dun Champagne': 40,
      'Silver Amber Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Buckskin',
    { Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' },
    { 'Silver Buckskin / light': 30, 'Silver Buckskin': 40, 'Silver Buckskin / dark': 30 },
  ],
  [
    'Silver Amber Cream Champagne',
    { Cr_Cream: 'n/Cr', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Amber Cream Champagne / light': 30,
      'Silver Amber Cream Champagne': 40,
      'Silver Amber Cream Champagne / dark': 30,
    },
  ],
  [
    'Silver Perlino',
    { Cr_Cream: 'Cr/Cr', Z_Silver: 'Z/n' },
    { 'Silver Perlino / light': 30, 'Silver Perlino': 40, 'Silver Perlino / dark': 30 },
  ],
  [
    'Silver Seal Brown Dun',
    { A_Agouti: 'At/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n' },
    {
      'Silver Seal Brown Dun / light': 30,
      'Silver Seal Brown Dun': 40,
      'Silver Seal Brown Dun / dark': 30,
    },
  ],
  [
    'Silver Sable Dun Champagne',
    { A_Agouti: 'At/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Sable Dun Champagne / light': 30,
      'Silver Sable Dun Champagne': 40,
      'Silver Sable Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Seal',
    { A_Agouti: 'At/a', Z_Silver: 'Z/n' },
    { 'Silver Seal / light': 30, 'Silver Seal': 40, 'Silver Seal / dark': 30 },
  ],
  [
    'Silver Sable Champagne',
    { A_Agouti: 'At/a', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Sable Champagne / light': 30,
      'Silver Sable Champagne': 40,
      'Silver Sable Champagne / dark': 30,
    },
  ],
  [
    'Silver Sable Cream Dun Champagne',
    { A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Sable Cream Dun Champagne / light': 30,
      'Silver Sable Cream Dun Champagne': 40,
      'Silver Sable Cream Dun Champagne / dark': 30,
    },
  ],
  [
    'Silver Sable Cream Champagne',
    { A_Agouti: 'At/a', Cr_Cream: 'n/Cr', Z_Silver: 'Z/n', Ch_Champagne: 'Ch/n' },
    {
      'Silver Sable Cream Champagne / light': 30,
      'Silver Sable Cream Champagne': 40,
      'Silver Sable Cream Champagne / dark': 30,
    },
  ],
];
