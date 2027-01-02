/**
 * The Pearl and Champagne coats of the Gypsy horse (Equoria-m17cc; owner ruling Q-DESK-969 A: a gene that a lab study found in
 * the breed is very rare there; and 2026-12-30, chat-1230-no-foal-only-colors). Old contract: no Pearl and no Champagne. New
 * contract: new horses have each gene in one copy or two, very rarely. Typed here, not read from the breed file or the namer.
 * Read by gypsyHorseCoatColors, foalColorsAreSold, foalColorsSoldMigrations and appearanceFounderGeneration.
 */
const bases = [
  { E_Extension: 'e/e' },
  { A_Agouti: 'A/a' },
  { A_Agouti: 'A+/a' },
  { A_Agouti: 'a/a' },
  { A_Agouti: 'At/a' },
];
const champagne = { Ch_Champagne: 'Ch/n' };
const oneCream = { Cr_Cream: 'n/Cr' };
const twoCreams = { Cr_Cream: 'Cr/Cr' };
const onePearl = { Prl_Pearl: 'n/prl' };
const twoPearls = { Prl_Pearl: 'prl/prl' };
const twoSnowdrops = { Sdp_Snowdrop: 'sdp/sdp' };

/** The names for chestnut, bay, wild bay, black and seal brown, each with the genes of its base and these. */
const onEachBase = (genes, names) => names.map((name, i) => [name, { ...bases[i], ...genes }]);

/** All 41 coats: [color name, the genes that make it]. */
export const gypsyPearlAndChampagneCoats = [
  ...onEachBase(champagne, [
    'Gold Champagne',
    'Amber Champagne',
    'Wild Amber Champagne',
    'Classic Champagne',
    'Sable Champagne',
  ]),
  ...onEachBase({ ...champagne, ...oneCream }, [
    'Gold Cream Champagne',
    'Amber Cream Champagne',
    'Wild Amber Cream Champagne',
    'Classic Cream Champagne',
    'Sable Cream Champagne',
  ]),
  ['Ivory Champagne', { ...champagne, ...twoCreams }],
  ...onEachBase(twoPearls, [
    'Chestnut Pearl',
    'Bay Pearl',
    'Wild Bay Pearl',
    'Black Pearl',
    'Seal Pearl',
  ]),
  ...onEachBase({ ...onePearl, ...oneCream }, [
    'Palomino Pearl',
    'Buckskin Pearl',
    'Wild Buckskin Pearl',
    'Smoky Black Pearl',
    'Seal Brown Pearl Cream',
  ]),
  ...onEachBase({ ...onePearl, ...twoCreams }, [
    'Cremello Pearl',
    'Perlino Pearl',
    'Wild Perlino Pearl',
    'Smoky Cream Pearl',
    'Seal Perlino Pearl',
  ]),
  ...onEachBase({ ...champagne, ...twoPearls }, [
    'Gold Champagne Pearl',
    'Amber Champagne Pearl',
    'Wild Amber Champagne Pearl',
    'Classic Champagne Pearl',
    'Sable Champagne Pearl',
  ]),
  ...onEachBase({ ...champagne, ...onePearl, ...oneCream }, [
    'Gold Cream Pearl Champagne',
    'Amber Cream Pearl Champagne',
    'Wild Amber Cream Champagne Pearl',
    'Classic Cream Pearl Champagne',
    'Sable Cream Pearl Champagne',
  ]),
  ...onEachBase({ ...twoPearls, ...twoSnowdrops }, [
    'Snowdrop Chestnut Pearl',
    'Snowdrop Bay Pearl',
    'Snowdrop Wild Bay Pearl',
    'Snowdrop Black Pearl',
    'Snowdrop Seal Pearl',
  ]),
];

/** The shade weights of one of these coats. */
export const gypsyShadesOf = color =>
  color === 'Amber Champagne'
    ? { light: 0.3, standard: 0.7 }
    : { light: 0.3, standard: 0.4, dark: 0.3 };

const champagneForced = { Ch_Champagne: { 'Ch/n': 0.8, 'Ch/Ch': 0.2 } };
const pearlForced = { Prl_Pearl: { 'n/prl': 0.8, 'prl/prl': 0.2 } };
const noChampagne = { Ch_Champagne: { 'n/n': 1 } };
const noPearl = { Prl_Pearl: { 'n/n': 1 } };
const withoutSnowdrop = { Sdp_Snowdrop: { 'n/n': 1 } };
const withCreamAndPearl = {
  'Smoky Black Pearl': 9.7292,
  'Buckskin Pearl': 6.7837,
  'Palomino Pearl': 5.1983,
  'Seal Brown Pearl Cream': 0.9328,
  'Smoky Cream Pearl': 0.7286,
  'Perlino Pearl': 0.508,
  'Cremello Pearl': 0.3893,
  'Seal Perlino Pearl': 0.0699,
  'Wild Buckskin Pearl': 0.056,
  'Wild Perlino Pearl': 0.0042,
};

/**
 * These coats are too rare to be counted among all new horses. So each stream of new horses has the rare genes forced, one copy
 * in four fifths of them as the breed has it: [label, weights that are forced, percent of each coat]. Every other weight is the
 * breed's own; the percents are worked out from the weights, not from a run. One Pearl without Cream does not show: 60.48 percent.
 */
export const gypsyForcedStreams = [
  [
    'Champagne',
    { ...champagneForced, ...noPearl },
    {
      'Classic Champagne': 32.4021,
      'Amber Champagne': 22.5923,
      'Gold Champagne': 17.3124,
      'Classic Cream Champagne': 9.7292,
      'Amber Cream Champagne': 6.7837,
      'Gold Cream Champagne': 5.1983,
      'Sable Champagne': 3.1067,
      'Ivory Champagne': 1.7,
      'Sable Cream Champagne': 0.9328,
      'Wild Amber Champagne': 0.1865,
      'Wild Amber Cream Champagne': 0.056,
    },
  ],
  [
    'Pearl',
    { ...pearlForced, ...noChampagne, ...withoutSnowdrop },
    {
      ...withCreamAndPearl,
      'Black Pearl': 6.4804,
      'Bay Pearl': 4.5185,
      'Chestnut Pearl': 3.4625,
      'Seal Pearl': 0.6213,
      'Wild Bay Pearl': 0.0373,
    },
  ],
  [
    'Champagne with Pearl',
    { ...champagneForced, ...pearlForced },
    {
      'Classic Champagne': 25.9217,
      'Amber Champagne': 18.0738,
      'Gold Champagne': 13.8499,
      'Classic Cream Pearl Champagne': 9.7292,
      'Amber Cream Pearl Champagne': 6.7837,
      'Classic Champagne Pearl': 6.4804,
      'Gold Cream Pearl Champagne': 5.1983,
      'Amber Champagne Pearl': 4.5185,
      'Gold Champagne Pearl': 3.4625,
      'Sable Champagne': 2.4854,
      'Ivory Champagne': 1.7,
      'Sable Cream Pearl Champagne': 0.9328,
      'Sable Champagne Pearl': 0.6213,
      'Wild Amber Champagne': 0.1492,
      'Wild Amber Cream Champagne Pearl': 0.056,
      'Wild Amber Champagne Pearl': 0.0373,
    },
  ],
  [
    'Snowdrop with Pearl',
    { ...pearlForced, ...noChampagne, Sdp_Snowdrop: { 'sdp/sdp': 1 } },
    {
      ...withCreamAndPearl,
      'Snowdrop Black Pearl': 6.4804,
      'Snowdrop Bay Pearl': 4.5185,
      'Snowdrop Chestnut Pearl': 3.4625,
      'Snowdrop Seal Pearl': 0.6213,
      'Snowdrop Wild Bay Pearl': 0.0373,
    },
  ],
];

/** What the migration changes in each gene, and the shade tables it adds. */
export const gypsyPearlAndChampagne = {
  'Gypsy horse': {
    Ch_Champagne: {
      before: { allowed: ['n/n'], weights: { 'n/n': 1 } },
      after: {
        allowed: ['n/n', 'Ch/n', 'Ch/Ch'],
        weights: { 'n/n': 0.995, 'Ch/n': 0.004, 'Ch/Ch': 0.001 },
      },
    },
    Prl_Pearl: {
      before: { allowed: ['n/n'], weights: { 'n/n': 1 } },
      after: {
        allowed: ['n/n', 'n/prl', 'prl/prl'],
        weights: { 'n/n': 0.995, 'n/prl': 0.004, 'prl/prl': 0.001 },
      },
    },
  },
};
export const gypsyPearlAndChampagneShades = {
  'Gypsy horse': Object.fromEntries(
    gypsyPearlAndChampagneCoats.map(([color]) => [color, gypsyShadesOf(color)]),
  ),
};
