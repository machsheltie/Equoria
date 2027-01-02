/**
 * The migrations that let the store sell the colors only foals could have, against the real database (Equoria-dklvd; owner
 * ruling 2026-12-30, chat-1230-no-foal-only-colors). Each landing adds its migration and its rows below.
 *
 * A migration turns the old row of each breed into its seed row, twice over, touches no other row and no horse, and stops
 * with nothing written when a row cannot take the change. Old and new weights are typed here, never derived from the seed.
 * A landing can also give a breed pairs that none of its foals may have (Equoria-dklvd.2).
 * Real SQL in the real database, on temporary tables that hide the real ones. No mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { alwaysDunBreeds } from './alwaysDunBreeds.mjs';
import { doubleW20InTheOthers } from './doubleW20InTheOthers.mjs';
import { gypsyPearlAndChampagne, gypsyPearlAndChampagneShades } from './gypsyPearlAndChampagne.mjs';
import { rareChestnutAndBlack, rareChestnutAndBlackMeans } from './rareChestnutAndBlack.mjs';

const oneCream = ['n/n', 'n/Cr'];
const twoCreams = ['n/n', 'n/Cr', 'Cr/Cr'];

/** The old and new Cream of breeds with these shares of no copy, one copy before, one copy now, and two copies now. */
const cream = (none, oneBefore, oneNow, two, breeds) =>
  breeds.map(breed => [
    breed,
    {
      Cr_Cream: {
        before: { allowed: oneCream, weights: { 'n/n': none, 'n/Cr': oneBefore } },
        after: { allowed: twoCreams, weights: { 'n/n': none, 'n/Cr': oneNow, 'Cr/Cr': two } },
      },
    },
  ]);

const doubleCreamsPartOne = Object.fromEntries([
  ...cream(0.998, 0.002, 0.0016, 0.0004, ['Ardennais']),
  ...cream(0.995, 0.005, 0.004, 0.001, [
    'Anglo-Arabian',
    'Barb horse',
    'British Warmblood',
    'Estonian Native',
    'Galiceno',
  ]),
  ...cream(0.99, 0.01, 0.009, 0.001, ['Canadian horse', 'Hungarian Warmblood']),
  ...cream(0.9875, 0.0125, 0.0115, 0.001, ['Belarusian Harness Horse']),
  ...cream(0.98, 0.02, 0.019, 0.001, ['Canadian Sport Horse', 'Irish Sport (Hunter)', 'Karabakh (Azer At)']),
  ...cream(0.97, 0.03, 0.029, 0.001, ['Azerbaijan', 'Bidet horse']),
  ...cream(0.96, 0.04, 0.039, 0.001, [
    'Banker horse',
    'Bhirum Pony',
    'Chinese Mongolian',
    'Dutch Harness',
    'Karabair',
    'Kathiawari horse',
    'Kisber Felver',
    'Kiso horse',
  ]),
  ...cream(0.95, 0.05, 0.049, 0.001, [
    'Carolina Marsh Tacky',
    'Cumberland Island',
    'Dosanko',
    'Florida Cracker Horse',
    'Henson horse',
    'Jeju horse',
  ]),
]);
const splashPairs = ['n/n', 'SW1/n', 'SW1/SW1'];
doubleCreamsPartOne['Banker horse'].SW_SplashWhite = {
  before: { allowed: splashPairs, weights: { 'n/n': 0.97, 'SW1/n': 0.03 } },
  after: { allowed: splashPairs, weights: { 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 } },
};

const doubleCreamsPartTwo = Object.fromEntries([
  ...cream(0.995, 0.005, 0.004, 0.001, [
    'Mecklenburger',
    'Novokirghiz',
    'Orlov Trotter',
    'Tuva horse',
    'Venezuelan Criollo horse',
    'Wielkopolski',
    'Zangersheide',
    'Zweibrücker',
  ]),
  ...cream(0.98, 0.02, 0.019, 0.001, ['Qatgani', 'Swiss Warmblood', 'Waler', 'Westphalian horse']),
  ...cream(0.974, 0.026, 0.025, 0.001, ['Mezen horse', 'Spanish Sport Horse']),
  ...cream(0.97, 0.03, 0.029, 0.001, ['Swedish Warmblood']),
  ...cream(0.966, 0.034, 0.033, 0.001, ['New Forest pony']),
  ...cream(0.96, 0.04, 0.039, 0.001, ['Marwari horse', 'Nokota horse', 'Yushu Horse']),
  ...cream(0.9546, 0.0454, 0.0444, 0.001, ['North Swedish Horse']),
  ...cream(0.953, 0.047, 0.046, 0.001, ['Timor Pony']),
  ...cream(0.95, 0.05, 0.049, 0.001, [
    'Kurdish horse',
    'Nooitgedachter',
    'Pintabian',
    'Pryor Mountain Mustang',
    'Sindhi horse',
  ]),
  ...cream(0.949, 0.051, 0.05, 0.001, ['Pónei da Terceira']),
  ...cream(0.94, 0.06, 0.059, 0.001, ['Morab']),
]);
// The Waler listed two Creams for its foals already, with weight 0 for new horses.
doubleCreamsPartTwo.Waler.Cr_Cream.before = {
  allowed: twoCreams,
  weights: { 'n/n': 0.98, 'n/Cr': 0.02, 'Cr/Cr': 0 },
};

/** One gene of one breed: the allowed pairs and the weights before, and now. */
const gene = (allowedBefore, weightsBefore, allowedNow, weightsNow) => ({
  before: { allowed: allowedBefore, weights: weightsBefore },
  after: { allowed: allowedNow, weights: weightsNow },
});
const splash = (allowedBefore, none, oneBefore, oneNow) => ({
  SW_SplashWhite: gene(allowedBefore, { 'n/n': none, 'SW1/n': oneBefore }, splashPairs, {
    'n/n': none,
    'SW1/n': oneNow,
    'SW1/SW1': 0.001,
  }),
});
const angevinAgouti = ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'];
const skyrosAgouti = ['A/a', 'At/a', 'A+/A+', 'A+/A', 'A+/a', 'A+/At'];
const extensionPairs = ['e/e', 'E/e', 'E/E'];
const rareBaseColors = {
  'Angevin horse': {
    A_Agouti: gene(
      angevinAgouti,
      { 'A/a': 0.396, 'A/A': 0.3168, 'A/At': 0.16, 'At/At': 0.02, 'At/a': 0.1, 'A+/A': 0.0032, 'A+/a': 0.004 },
      [...angevinAgouti, 'a/a'],
      {
        'A/a': 0.394,
        'A/A': 0.3152,
        'A/At': 0.1592,
        'At/At': 0.0199,
        'At/a': 0.0995,
        'A+/A': 0.0032,
        'A+/a': 0.004,
        'a/a': 0.005,
      },
    ),
  },
  'Camarillo White Horse': {
    W_DominantWhite: gene(['W4/w'], { 'W4/w': 1 }, ['W4/w', 'w/w'], { 'W4/w': 0.995, 'w/w': 0.005 }),
  },
  Nonius: {
    E_Extension: gene(extensionPairs, { 'e/e': 0, 'E/e': 0.25, 'E/E': 0.75 }, extensionPairs, {
      'e/e': 0.005,
      'E/e': 0.245,
      'E/E': 0.75,
    }),
  },
  'Orlov-Rostopchin': {
    E_Extension: gene(['E/E', 'E/e'], { 'E/E': 0.95, 'E/e': 0.05 }, ['E/E', 'E/e', 'e/e'], {
      'E/E': 0.95,
      'E/e': 0.045,
      'e/e': 0.005,
    }),
  },
  'Skyros Pony': {
    A_Agouti: gene(skyrosAgouti, { 'A/a': 0.792, 'At/a': 0.2, 'A+/a': 0.008 }, [...skyrosAgouti, 'a/a'], {
      'A/a': 0.788,
      'At/a': 0.199,
      'A+/a': 0.008,
      'a/a': 0.005,
    }),
  },
  Aegidienberger: splash(splashPairs, 0.97, 0.03, 0.029),
  Falabella: splash(splashPairs, 0.98, 0.02, 0.019),
  'Icelandic horse': splash(splashPairs, 0.95, 0.05, 0.049),
  Trakehner: splash(['n/n', 'SW1/n'], 0.995, 0.005, 0.004),
};
const doubleCreamsPartThree = Object.fromEntries([
  ...cream(0.938, 0.062, 0.061, 0.001, ['Cuban Paso']),
  ...cream(0.93, 0.07, 0.0687, 0.0013, ['Boerperd', 'Chilean horse', 'Costa Rican Saddle Horse', 'Tori horse']),
  ...cream(0.92, 0.08, 0.0783, 0.0017, [
    'Blazer horse',
    'Choctaw horse',
    'Dolehest',
    'Kentucky Mountain Saddle',
    'Pampa horse',
    'Žemaitukas',
  ]),
  ...cream(0.914, 0.086, 0.0841, 0.0019, ['Belgian Riding Pony']),
  ...cream(0.9104, 0.0896, 0.0875, 0.0021, ['Puruca']),
  ...cream(0.91, 0.09, 0.0879, 0.0021, ['National Show Horse', 'Peruvian Paso']),
  ...cream(0.9, 0.1, 0.0974, 0.0026, ['Frederiksborger', 'Racking', 'Tiger Horse', 'Walkaloosa']),
  ...cream(0.8877, 0.1123, 0.109, 0.0033, ['North American Sportpony']),
  ...cream(0.88, 0.12, 0.1162, 0.0038, ['Spanish Jennet', 'Spotted Saddle horse']),
  ...cream(0.863, 0.137, 0.132, 0.005, ['Petiso Argentino']),
  ...cream(0.859, 0.141, 0.1356, 0.0054, ['Gotland Russ']),
  ...cream(0.852, 0.148, 0.1421, 0.0059, ['American Shetland Pony']),
  ...cream(0.846, 0.154, 0.1476, 0.0064, ['Danish Sport Pony']),
  ...cream(0.842, 0.158, 0.1512, 0.0068, ['French Saddle Pony']),
  ...cream(0.84, 0.16, 0.153, 0.007, ['Turkoman horse']),
  ...cream(0.835, 0.165, 0.1576, 0.0074, ['Piquira']),
  ...cream(0.8274, 0.1726, 0.1644, 0.0082, ['Baixadeiro']),
  ...cream(0.815, 0.185, 0.1755, 0.0095, ['Mongolian Horse']),
  ...cream(0.8, 0.2, 0.1889, 0.0111, ['German Riding Pony']),
  ...cream(0.795, 0.205, 0.1933, 0.0117, ['Marajoara']),
  ...cream(0.75, 0.25, 0.2321, 0.0179, ['Quarter Pony']),
  ...cream(0.7394, 0.2606, 0.241, 0.0196, ['Lavradeiro']),
  ...cream(0.67, 0.33, 0.2971, 0.0329, ['Canadian Rustic Pony']),
  ...cream(0.588, 0.412, 0.3576, 0.0544, ['Pantaneiro']),
  ...cream(0.5797, 0.4203, 0.3634, 0.0569, ['Campeiro']),
]);
doubleCreamsPartThree['National Show Horse'].SW_SplashWhite = {
  before: { allowed: splashPairs, weights: { 'n/n': 0.97, 'SW1/n': 0.03 } },
  after: { allowed: splashPairs, weights: { 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 } },
};
doubleCreamsPartThree['Spotted Saddle horse'].SW_SplashWhite = {
  before: { allowed: splashPairs, weights: { 'n/n': 0.9, 'SW1/n': 0.1 } },
  after: { allowed: splashPairs, weights: { 'n/n': 0.9, 'SW1/n': 0.0974, 'SW1/SW1': 0.0026 } },
};
doubleCreamsPartThree['Tori horse'].SW_SplashWhite = {
  before: { allowed: ['n/n', 'SW1/n'], weights: { 'n/n': 0.995, 'SW1/n': 0.005 } },
  after: { allowed: splashPairs, weights: { 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 } },
};

const greyPairs = ['g/g', 'G/g', 'G/G'];
// Equoria-dklvd.5 (Q-DESK-681 A, 682 B): the first of two steps down.
const ardennaisGreyStepOne = {
  Ardennais: {
    G_Gray: gene(greyPairs, { 'g/g': 0.93, 'G/g': 0.06, 'G/G': 0.01 }, greyPairs, {
      'g/g': 0.98,
      'G/g': 0.017,
      'G/G': 0.003,
    }),
  },
};
// Round 2, the second and last step.
const ardennaisGreyStepTwo = {
  Ardennais: {
    G_Gray: gene(greyPairs, ardennaisGreyStepOne.Ardennais.G_Gray.after.weights, greyPairs, {
      'g/g': 0.995,
      'G/g': 0.004,
      'G/G': 0.001,
    }),
  },
};
// Equoria-4819t (Q-DESK-969 A, chat-1230-no-foal-only-colors): a new gene, sold in one copy and in two from the start.
const splashInThreeBreeds = Object.fromEntries(
  ['Adaev', 'Kazakh Horse', 'Kustanai'].map(breed => [
    breed,
    {
      SW_SplashWhite: gene(['n/n'], { 'n/n': 1 }, splashPairs, { 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 }),
    },
  ]),
);

// Equoria-fyw3w with Equoria-6d9vi and Equoria-iv7um (Q-DESK-813, 969 A, chat-1230-no-foal-only-colors): the Welara gets
// genes of its two parent breeds and two Creams; the Welsh Cob Section D keeps Dun, more rarely.
const welaraAndWelshCob = {
  Welara: {
    Cr_Cream: cream(0.882, 0.118, 0.1143, 0.0037, ['Welara'])[0][1].Cr_Cream,
    D_Dun: gene(['nd2/nd2'], { 'nd2/nd2': 1 }, ['nd2/nd2', 'nd1/nd2', 'nd1/nd1', 'D/nd1'], {
      'nd2/nd2': 0.745,
      'nd1/nd2': 0.15,
      'nd1/nd1': 0.1,
      'D/nd1': 0.005,
    }),
    Z_Silver: gene(['n/n'], { 'n/n': 1 }, ['n/n', 'Z/n'], { 'n/n': 0.995, 'Z/n': 0.005 }),
    W_DominantWhite: gene(['w/w'], { 'w/w': 1 }, ['w/w', 'W3/w', 'W20/w', 'W20/W20'], {
      'w/w': 0.99,
      'W3/w': 0.005,
      'W20/w': 0.004,
      'W20/W20': 0.001,
    }),
  },
  'Welsh Cob Section D': {
    D_Dun: gene(
      ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
      { 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 },
      ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
      { 'D/nd1': 0.005, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.745 },
    ),
  },
};
// Equoria-dklvd.4 (Q-DESK-1318, 1319, 1329 A, 682 B, chat-1230-no-foal-only-colors): the Nivernais is black only; the Percheron
// sells chestnut and two W20 copies, and has one more step from bay to black.
const tenAgouti = ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'];
const agouti = (black, Aa, AA, AAt, AtAt, Ata, wildA, wilda) => ({
  'a/a': black,
  'A/a': Aa,
  'A/A': AA,
  'A/At': AAt,
  'At/At': AtAt,
  'At/a': Ata,
  'A+/A': wildA,
  'A+/a': wilda,
});
const percheronAndNivernais = {
  Nivernais: {
    E_Extension: gene(extensionPairs, { 'e/e': 0, 'E/e': 0.2, 'E/E': 0.8 }, ['E/E'], { 'E/E': 1 }),
    A_Agouti: gene(tenAgouti, agouti(0.99, 0.0059, 0.0015, 0.0008, 0.0001, 0.0015, 0.0001, 0.0001), ['a/a'], {
      'a/a': 1,
    }),
  },
  Percheron: {
    E_Extension: gene(extensionPairs, { 'e/e': 0, 'E/e': 0.3, 'E/E': 0.7 }, extensionPairs, {
      'e/e': 0.0125,
      'E/e': 0.2875,
      'E/E': 0.7,
    }),
    A_Agouti: gene(
      tenAgouti,
      agouti(0.6, 0.2376, 0.0634, 0.032, 0.004, 0.06, 0.0006, 0.0024),
      tenAgouti,
      agouti(0.72, 0.1901, 0.0253, 0.0128, 0.0016, 0.048, 0.0003, 0.0019),
    ),
    W_DominantWhite: gene(['w/w', 'W20/w'], { 'w/w': 0.995, 'W20/w': 0.005 }, ['w/w', 'W20/w', 'W20/W20'], {
      'w/w': 0.995,
      'W20/w': 0.004,
      'W20/W20': 0.001,
    }),
  },
};
// Part four (Q-DESK-1307 for the two Creams of the Criollo and the Mangalarga Marchador): two Pearls, two leopard copies, the two
// Creams of these breeds, and the two splash genes of the Spanish Mustang.
const pearl = (none, oneBefore, oneNow, two) =>
  gene(['n/n', 'n/prl'], { 'n/n': none, 'n/prl': oneBefore }, ['n/n', 'n/prl', 'prl/prl'], {
    'n/n': none,
    'n/prl': oneNow,
    'prl/prl': two,
  });
const leopardPairs = ['lp/lp', 'LP/lp', 'LP/LP'];
const leopard = (none, oneBefore, oneNow, two, allowedBefore = ['lp/lp', 'LP/lp']) =>
  gene(allowedBefore, { 'lp/lp': none, 'LP/lp': oneBefore }, leopardPairs, {
    'lp/lp': none,
    'LP/lp': oneNow,
    'LP/LP': two,
  });
const rarePearl = { Prl_Pearl: pearl(0.99, 0.01, 0.009, 0.001) };
const doublePearlsAndLeopards = {
  Azteca: { ...rarePearl },
  Cartujano: { Prl_Pearl: pearl(0.98, 0.02, 0.019, 0.001) },
  Warlander: { ...rarePearl },
  ...Object.fromEntries([
    ...cream(0.9, 0.1, 0.0974, 0.0026, ['Criollo']),
    ...cream(0.93, 0.07, 0.0687, 0.0013, ['Cuban Criollo', 'Mangalarga', 'Mangalarga Marchador']),
    ...cream(0.772, 0.228, 0.2133, 0.0147, ['Colonial Spanish horse']),
    ...cream(0.87, 0.13, 0.1255, 0.0045, ['Dutch Miniature']),
    ...cream(0.7778, 0.2222, 0.2083, 0.0139, ['German Classic Pony']),
    ...cream(0.989, 0.011, 0.01, 0.001, ['Polish Half-bred']),
  ]),
  'Datong horse': { LP_LeopardComplex: leopard(0.97, 0.03, 0.029, 0.001) },
  'Miquelon horse': { LP_LeopardComplex: leopard(0.98, 0.02, 0.019, 0.001) },
  // Two leopard copies were allowed before, only without a weight.
  'South German Coldblood': { LP_LeopardComplex: leopard(0.99, 0.01, 0.009, 0.001, leopardPairs) },
  'Spanish Mustang': {
    LP_LeopardComplex: leopard(0.98, 0.02, 0.019, 0.001),
    SW_SplashWhite: gene(splashPairs, { 'n/n': 0.98, 'SW1/n': 0.02 }, splashPairs, {
      'n/n': 0.98,
      'SW1/n': 0.019,
      'SW1/SW1': 0.001,
    }),
  },
  'Tushetian horse': { LP_LeopardComplex: leopard(0.95, 0.05, 0.049, 0.001) },
};
for (const breed of ['Criollo', 'Cuban Criollo', 'Mangalarga', 'Mangalarga Marchador']) {
  Object.assign(doublePearlsAndLeopards[breed], rarePearl);
}
doublePearlsAndLeopards['Colonial Spanish horse'].LP_LeopardComplex = leopard(0.9467, 0.0533, 0.0523, 0.001);
doublePearlsAndLeopards['Dutch Miniature'].LP_LeopardComplex = leopard(0.9765, 0.0235, 0.0225, 0.001);
doublePearlsAndLeopards['German Classic Pony'].LP_LeopardComplex = leopard(0.9783, 0.0217, 0.0207, 0.001);
doublePearlsAndLeopards['Polish Half-bred'].LP_LeopardComplex = leopard(0.9877, 0.0123, 0.0113, 0.001);
// Part five: two W20 copies, and the two Creams, two Pearls and two splash genes of some of these breeds.
const whites = (pairsBefore, weightsBefore, weightsNow) => ({
  W_DominantWhite: gene(pairsBefore, weightsBefore, [...pairsBefore, 'W20/W20'], weightsNow),
});
const w20 = whites(
  ['w/w', 'W20/w'],
  { 'w/w': 0.995, 'W20/w': 0.005 },
  { 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 },
);
const splashW20 = { ...w20, ...splash(['n/n', 'SW1/n'], 0.995, 0.005, 0.004) };
const creamOf = (none, oneBefore, oneNow, two) => Object.fromEntries(cream(none, oneBefore, oneNow, two, ['one'])).one;
const doubleW20 = {
  Adaev: w20,
  'American Miniature Horse': {
    ...splashW20,
    ...whites(
      ['w/w', 'W13/w', 'W20/w'],
      { 'w/w': 0.9825, 'W13/w': 0.0125, 'W20/w': 0.005 },
      { 'w/w': 0.9825, 'W13/w': 0.0125, 'W20/w': 0.004, 'W20/W20': 0.001 },
    ),
  },
  Andalusian: w20,
  // Two splash genes were allowed before, only without a weight.
  Appaloosa: { ...w20, ...splash(splashPairs, 0.97, 0.03, 0.029) },
  'Chincoteague pony': splashW20,
  'Connemara pony': w20,
  'Dutch Warmblood': { ...splashW20, ...creamOf(0.98, 0.02, 0.019, 0.001) },
  Freiberger: whites(
    ['w/w', 'W20/w', 'W1/w'],
    { 'w/w': 0.99, 'W20/w': 0.005, 'W1/w': 0.005 },
    { 'w/w': 0.99, 'W20/w': 0.004, 'W1/w': 0.005, 'W20/W20': 0.001 },
  ),
  'Gypsy horse': { ...splashW20, ...creamOf(0.756, 0.244, 0.227, 0.017) },
  'Kazakh Horse': w20,
  Knabstrupper: { ...w20, ...creamOf(0.94, 0.06, 0.059, 0.001) },
  Kustanai: w20,
  'Kyrgyz Horse': w20,
  Lusitano: { ...w20, ...creamOf(0.96, 0.04, 0.039, 0.001), Prl_Pearl: pearl(0.97, 0.03, 0.029, 0.001) },
  'New Altai': w20,
  Oldenburger: {
    ...splashW20,
    ...creamOf(0.97, 0.03, 0.029, 0.001),
    ...whites(
      ['w/w', 'W20/w', 'W22/w'],
      { 'w/w': 0.99, 'W20/w': 0.005, 'W22/w': 0.005 },
      { 'w/w': 0.99, 'W20/w': 0.004, 'W22/w': 0.005, 'W20/W20': 0.001 },
    ),
  },
  'Selle Français': w20,
  Thoroughbred: whites(
    ['w/w', 'W3/w', 'W20/w', 'W5/w', 'W22/w'],
    { 'w/w': 0.985, 'W20/w': 0.005, 'W5/w': 0.005, 'W22/w': 0.005 },
    { 'w/w': 0.985, 'W20/w': 0.004, 'W5/w': 0.005, 'W22/w': 0.005, 'W20/W20': 0.001 },
  ),
};
/** The bay/black tendency mean of a breed before and after the landing that moves its Agouti weights. */
const movedMeans = { Nivernais: { before: 555, after: 500 }, Percheron: { before: 551, after: 554 } };
const threeShades = { light: 0.3, standard: 0.4, dark: 0.3 };
/** The shade tables a landing adds to a breed for its new colors: none was there before. */
const addedShades = {
  Welara: {
    ...Object.fromEntries(
      [
        'Red Dun Roan',
        'Dunalino',
        'Cremello Dun',
        'Grulla Roan',
        'Smoky Grulla',
        'Smoky Cream Dun',
        'Bay Dun',
        'Bay Dun Roan',
        'Dunskin',
        'Perlino Dun',
        'Seal Dun',
        'Seal Brown Dunskin',
        'Silver Black',
        'Silver Blue Roan',
        'Silver Grulla',
        'Silver Smoky Black',
        'Silver Dapple Grulla',
        'Silver Smoky Cream',
        'Silver Bay',
        'Silver Bay Roan',
        'Silver Bay Dun',
        'Silver Buckskin',
        'Silver Dunskin',
        'Silver Perlino',
        'Silver Seal Brown Dun',
      ].map(color => [color, threeShades]),
    ),
    'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
    Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
    'Silver Seal': { light: 0.333, standard: 0.333, dark: 0.333 },
    'Dominant White': { white: 1 },
  },
};

// Equoria-kd8vf (Q-DESK-969 A): Champagne in one copy or two, and the shades of its 21 coats.
const spanishMustangChampagne = {
  'Spanish Mustang': {
    Ch_Champagne: {
      before: { allowed: ['n/n'], weights: { 'n/n': 1 } },
      after: { allowed: ['n/n', 'Ch/n', 'Ch/Ch'], weights: { 'n/n': 0.995, 'Ch/n': 0.004, 'Ch/Ch': 0.001 } },
    },
  },
};
const champagneShades = {
  'Spanish Mustang': {
    ...Object.fromEntries(
      [
        ...['Gold', 'Amber', 'Wild Amber', 'Classic', 'Sable'].flatMap(base => [
          `${base} Champagne`,
          `${base} Cream Champagne`,
        ]),
        ...['Gold', 'Amber', 'Classic', 'Sable'].flatMap(base => [
          `${base} Champagne Dun`,
          `${base} Cream Dun Champagne`,
        ]),
        'Ivory Champagne',
        'Ivory Dun Champagne',
        'Classic Champagne Roan',
      ].map(color => [color, threeShades]),
    ),
    'Amber Champagne': { light: 0.3, standard: 0.7 },
  },
};

/** Migration directory, how many breeds it changes, what it changes, the shade tables it adds, and the means it moves. */
const landings = [
  ['20261231100000_double_creams_part_one', 28, doubleCreamsPartOne],
  ['20261231110000_double_creams_part_two', 28, doubleCreamsPartTwo],
  ['20261231170000_rare_base_colors', 9, rareBaseColors],
  ['20261231180000_double_creams_part_three', 38, doubleCreamsPartThree],
  ['20270103130000_ardennais_grey_step_one', 1, ardennaisGreyStepOne],
  ['20270103140000_breed_white_patterns_three_more', 3, splashInThreeBreeds],
  ['20270103150000_welara_and_welsh_cob_colors', 2, welaraAndWelshCob, addedShades],
  ['20270103160000_percheron_and_nivernais_colors', 2, percheronAndNivernais, {}, movedMeans],
  ['20270103180000_double_pearls_and_leopards', 16, doublePearlsAndLeopards],
  ['20270103190000_double_w20', 18, doubleW20],
  ['20270103195000_double_w20_in_the_other_breeds', 19, doubleW20InTheOthers],
  ['20270103195100_spanish_mustang_champagne', 1, spanishMustangChampagne, champagneShades],
  ['20270103195200_rare_chestnut_and_black', 8, rareChestnutAndBlack, {}, rareChestnutAndBlackMeans],
  ['20270103195300_always_dun', 2, alwaysDunBreeds],
  ['20270103220100_gypsy_pearl_and_champagne', 1, gypsyPearlAndChampagne, gypsyPearlAndChampagneShades],
  ['20270103220200_ardennais_grey_step_two', 1, ardennaisGreyStepTwo],
];

/** What the seed files hold today: each gene of `changes` as the last landing that names it leaves it. */
const lastNamed = changes =>
  Object.fromEntries(
    Object.entries(changes).map(([breedName, genes]) => [
      breedName,
      Object.fromEntries(
        Object.keys(genes).map(locus => [
          locus,
          landings.findLast(([, , later]) => later[breedName]?.[locus])[2][breedName][locus],
        ]),
      ),
    ]),
  );

/** Where a profile holds each typed value of a gene. A value that is null is not in the profile. */
const sections = { allowed: 'allowedAlleles', weights: 'alleleWeights', banned: 'disallowedCombinations' };
const hasBans = changes =>
  Object.values(changes).some(genes => Object.values(genes).some(({ after }) => 'banned' in after));

const copyOf = value => JSON.parse(JSON.stringify(value));

/** The breed's seed profile with one side ('before' or 'after') of the typed values in it. */
function profileWith(changes, shades, means, breedName, side) {
  const profile = copyOf(readBreed(breedName).profile);
  for (const [locus, values] of Object.entries(changes[breedName])) {
    for (const [part, value] of Object.entries(values[side])) {
      const section = profile[sections[part]];
      if (value === null) {
        delete section[locus];
      } else {
        section[locus] = copyOf(value);
      }
    }
  }
  if (means[breedName]) {
    profile.appearanceTendencyMeans.bayBlackDistribution = { value: means[breedName][side], status: 'derived' };
  }
  for (const [color, table] of Object.entries(shades[breedName] ?? {})) {
    delete profile.shadeBias[color];
    if (side === 'after') {
      profile.shadeBias[color] = { ...table };
    }
  }
  return profile;
}

class Rollback extends Error {}

const makeBreedsTable = tx =>
  tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;

/** Runs `check` on empty temporary tables named like the real ones, and leaves nothing behind. */
async function onTemporaryTables(check) {
  await expect(
    prisma.$transaction(
      async tx => {
        await makeBreedsTable(tx);
        await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "colorGenotype" jsonb, "phenotype" jsonb) ON COMMIT DROP`;
        await check(tx);
        throw new Rollback();
      },
      { timeout: 60000 },
    ),
  ).rejects.toThrow(Rollback);
}

const addBreed = (tx, id, name, profile) =>
  tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
const breedRows = tx => tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "id"`;
/** Where each row is stored: every write of a row moves it, also a write of the values it already holds. */
const rowVersions = tx => tx.$queryRaw`SELECT "id", ctid::text AS "version" FROM "breeds" ORDER BY "id"`;

describe.each(landings)('the migration %s', (dir, breedCount, changes, shades = {}, means = {}) => {
  const breedNames = Object.keys(changes);
  const before = breedName => profileWith(changes, shades, means, breedName, 'before');
  const after = breedName => profileWith(changes, shades, means, breedName, 'after');
  let sql;

  beforeAll(() => {
    const file = `../../../../packages/database/prisma/migrations/${dir}/migration.sql`;
    sql = readFileSync(new URL(file, import.meta.url), 'utf8');
  });

  /**
   * What the migration says when the table holds these [name, profile] rows. Read from the error itself: Jest's toThrow does
   * not take the database client's error class for an Error.
   */
  const answerTo = rows =>
    prisma
      .$transaction(async tx => {
        await makeBreedsTable(tx);
        for (const [id, [name, profile]] of rows.entries()) {
          await addBreed(tx, id, name, profile);
        }
        await tx.$executeRawUnsafe(sql);
      })
      .then(
        () => 'the migration ran',
        error => error.message,
      );

  it('names no horses table, and its breeds are listed here', () => {
    expect(sql).not.toContain('"horses"');
    expect(breedNames).toHaveLength(breedCount);
  });

  it('has the new values in every seed file and in every database row', async () => {
    const rows = await prisma.breed.findMany({ where: { name: { in: breedNames } } });
    const inDatabase = new Map(rows.map(row => [row.name, row.breedGeneticProfile]));
    for (const breedName of breedNames) {
      const { profile } = readBreed(breedName);
      // A later landing can change a gene again, so only here each gene comes from the last landing that names it.
      const today = profileWith(lastNamed(changes), shades, means, breedName, 'after');
      expect([breedName, profile]).toEqual([breedName, today]);
      expect([breedName, inDatabase.get(breedName)]).toEqual([breedName, profile]);
    }
  });

  it('turns the old rows into the new rows, changes nothing the second time, and leaves other rows and horses alone', async () => {
    await onTemporaryTables(async tx => {
      const horse = { id: 1, colorGenotype: { E_Extension: 'E/e' }, phenotype: { colorName: 'Standard Bay' } };
      await tx.$executeRaw`INSERT INTO "horses" VALUES
        (${horse.id}, ${JSON.stringify(horse.colorGenotype)}::jsonb, ${JSON.stringify(horse.phenotype)}::jsonb)`;
      const wanted = [];
      for (const [i, breedName] of breedNames.entries()) {
        const other = `Another ${breedName}`;
        await addBreed(tx, i * 2, breedName, before(breedName));
        await addBreed(tx, i * 2 + 1, other, before(breedName));
        wanted.push({ id: i * 2, name: breedName, breedGeneticProfile: after(breedName) });
        wanted.push({ id: i * 2 + 1, name: other, breedGeneticProfile: before(breedName) });
      }
      // The first run writes the breed's own rows and no other; the second writes none at all.
      const targets = breedNames.map((_, i) => i * 2);
      for (const written of [targets, []]) {
        const start = await rowVersions(tx);
        await tx.$executeRawUnsafe(sql);
        const end = await rowVersions(tx);
        expect(end.filter((row, i) => row.version !== start[i].version).map(row => row.id)).toEqual(written);
        expect(await breedRows(tx)).toEqual(wanted);
        expect(await tx.$queryRaw`SELECT * FROM "horses"`).toEqual([horse]);
      }
    });
  }, 60000);

  it('gives the ruled values to a row that holds other ones, and keeps every other gene of that row', async () => {
    await onTemporaryTables(async tx => {
      const wanted = [];
      for (const [id, breedName] of breedNames.entries()) {
        const row = before(breedName);
        const right = after(breedName);
        for (const [locus, values] of Object.entries(changes[breedName])) {
          for (const part of Object.keys(values.after)) {
            row[sections[part]][locus] = part === 'weights' ? { 'n/n': 1 } : ['n/n'];
          }
        }
        // A gene this breed's landing does not touch: one with made-up values of its own.
        const untouched = 'G_Gray' in changes[breedName] ? 'Rn_Roan' : 'G_Gray';
        for (const profile of [row, right]) {
          profile.alleleWeights[untouched] = { 'g/g': 0.123, 'G/g': 0.877 };
          if (hasBans(changes)) {
            profile.disallowedCombinations.LP_LeopardComplex = ['LP/LP'];
          }
          profile.note = 'kept';
          if (shades[breedName]) {
            profile.shadeBias.Bay = { standard: 1 };
          }
        }
        for (const color of Object.keys(shades[breedName] ?? {})) {
          row.shadeBias[color] = { dark: 1 };
        }
        if (means[breedName]) {
          row.appearanceTendencyMeans.bayBlackDistribution = { value: 1, status: 'unknown' };
        }
        await addBreed(tx, id, breedName, row);
        wanted.push({ id, name: breedName, breedGeneticProfile: right });
      }
      await tx.$executeRawUnsafe(sql);
      expect(await breedRows(tx)).toEqual(wanted);
    });
  }, 60000);

  it('passes over a breed that is not there yet: the seed load brings it with the right values', async () => {
    await onTemporaryTables(async tx => {
      await tx.$executeRawUnsafe(sql);
      expect(await breedRows(tx)).toEqual([]);
    });
  }, 60000);

  it.each([
    ['no profile', () => null],
    ['a list', () => []],
    ['a text', () => 'legacy'],
    ['no sections', () => ({})],
    ['no allowed pairs', profile => ({ ...profile, allowedAlleles: undefined })],
    ['allowed pairs that are null', profile => ({ ...profile, allowedAlleles: null })],
    ['allowed pairs that are empty', profile => ({ ...profile, allowedAlleles: {} })],
    ['weights that are a list', profile => ({ ...profile, alleleWeights: [] })],
    ['weights that are a text', profile => ({ ...profile, alleleWeights: 'legacy' })],
    ['weights that are empty', profile => ({ ...profile, alleleWeights: {} })],
    // An empty list of forbidden pairs is right: every row this landing changes had one.
    ...(hasBans(changes)
      ? [
          ['no forbidden pairs', profile => ({ ...profile, disallowedCombinations: undefined })],
          ['forbidden pairs that are null', profile => ({ ...profile, disallowedCombinations: null })],
          ['forbidden pairs that are a list', profile => ({ ...profile, disallowedCombinations: [] })],
          ['forbidden pairs that are a text', profile => ({ ...profile, disallowedCombinations: 'legacy' })],
        ]
      : []),
  ])(
    'stops and names the breed when its row holds %s',
    async (_label, broken) => {
      for (const breedName of breedNames) {
        const answer = await answerTo([[breedName, broken(before(breedName))]]);
        expect(answer).toContain(`cannot take the change: ${breedName}`);
      }
    },
    60000,
  );

  const otherSections = [
    ['shade tables', 'shadeBias', Object.keys(shades)],
    ['tendency means', 'appearanceTendencyMeans', Object.keys(means)],
  ];
  for (const [label, section, sectionBreeds] of otherSections.filter(([, , breeds]) => breeds.length > 0)) {
    it.each([
      ['are missing', undefined],
      ['are null', null],
      ['are a list', []],
      ['are empty', {}],
    ])(`stops and names the breed when its ${label} %s, and no healthy breed`, async (_label, broken) => {
      for (const breedName of sectionBreeds) {
        const healthy = breedNames.filter(name => name !== breedName);
        const answer = await answerTo([
          [breedName, { ...before(breedName), [section]: broken }],
          ...healthy.map(name => [name, before(name)]),
        ]);
        expect(answer).toContain(`cannot take the change: ${breedName}`);
        healthy.forEach(name => expect(answer).not.toContain(name));
      }
    });
  }

  if (breedCount === 2) {
    it('names both broken breeds at once, and only the broken one when the other is healthy', async () => {
      const [first, last] = [...breedNames].sort();
      const bothBroken = await answerTo([
        [last, {}],
        [first, null],
      ]);
      expect(bothBroken).toContain(`cannot take the change: ${first}, ${last}`);
      for (const [broken, healthy] of [
        [first, last],
        [last, first],
      ]) {
        const answer = await answerTo([
          [healthy, before(healthy)],
          [broken, {}],
        ]);
        expect(answer).toContain(`cannot take the change: ${broken}`);
        expect(answer).not.toContain(healthy);
      }
    });
  }

  // It takes three breeds; two have the test above. A landing of one breed has that breed broken in each way further up.
  if (breedCount >= 3) {
    it('names every broken breed at once, and no healthy one', async () => {
      const [first, healthy, last] = [...breedNames].sort();
      const answer = await answerTo([
        [last, {}],
        [healthy, before(healthy)],
        [first, null],
      ]);
      expect(answer).toContain(`cannot take the change: ${first}, ${last}`);
      expect(answer).not.toContain(healthy);
    });
  }
});
