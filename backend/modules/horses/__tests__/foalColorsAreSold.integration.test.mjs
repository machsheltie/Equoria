/**
 * The colors that only foals could have come from the store too, through the real ways in (Equoria-dklvd.1, Equoria-dklvd.3).
 *
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors): "There should be zero breeds where the horses only come in those
 * colors as born foals", because all foundation stock comes from the store. By her answers: the Henson horse, the Marwari horse
 * and the Waler (Q-DESK-1307), the North Swedish Horse (Q-DESK-1308), the Ardennais, the New Forest pony, the Nooitgedachter and
 * the Pónei da Terceira (Q-DESK-1311), chestnut and black in four breeds (Q-DESK-1309), the colored Camarillo White Horse
 * (Q-DESK-1310), and two splash genes in four breeds that had one (Q-DESK-1286); in part three the Chilean horse, Marajoara,
 * Pantaneiro, Peruvian Paso and Puruca (Q-DESK-1306), the Boerperd (1307), the Dolehest (1308), the Blazer horse and the
 * Gotland Russ (1311). Three more breeds got the splash gene with both its pairs (Equoria-4819t). The Welara got
 * two Creams together with Dun, Silver and two whites of its parent breeds (Equoria-fyw3w, Equoria-6d9vi; Q-DESK-813). The
 * Percheron got chestnut, and two W20 copies (Equoria-dklvd.4; Q-DESK-1329). In part four 16 breeds sell two Pearls or two
 * leopard copies, some with their two Creams (Criollo and Mangalarga Marchador Q-DESK-1307), the Spanish Mustang two splash genes.
 * In part five 18 breeds sell two W20 copies, some with two Creams, two Pearls or two splash genes; in part six the last 19.
 * The Spanish Mustang also sells its Champagne coats (Equoria-kd8vf; Q-DESK-969 A).
 * The Gypsy horse also sells its Pearl and its Champagne coats (Equoria-m17cc; Q-DESK-969 A).
 * In part seven eight breeds sell the chestnut or the black that their carriers had in foals only (Equoria-dklvd.2; Q-DESK-1327).
 * In part eight the Fjord horse sells its two-Cream colors (Q-DESK-1308), and the Konik its four dun colors
 * (Equoria-dklvd.4; Q-DESK-1320). These two are always dun.
 * Each landing adds its breeds. everyFoalColorIsSold.test.mjs proves the same for every breed from the breed files; here the horses are really made. soldColorsSuite.mjs says how.
 *
 * The creation service makes every color of every breed. The Horse Trader and the starter step use the same generator with
 * the breed's own profile, so one breed for each gene is enough there.
 *
 * Two breeds can give the same horse for every color asked here (the Hungarian Warmblood and the Kisber Felver do). So each
 * breed is also asked for a horse whose genes no other breed of the game gives (breedsToldApart.mjs). The draws for it come from
 * the database rows, never from the seed files: the database keeps the keys of a profile in an order of its own, a gene is
 * picked in that order, and so the same draw can pick another gene from a row than from its seed file.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { drawsThatTellApart, genesFrom } from './breedsToldApart.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { gypsyPearlAndChampagneCoats } from './gypsyPearlAndChampagne.mjs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { isInBreedRegistry } from '../services/breedRegistryService.mjs';
import { coreLoci } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import {
  colorsNotSold,
  doubleCreamGenes,
  doublePearlGenes,
  drawsBeforeGenes,
  genesNotOfThisBreed,
  leopardGenes,
  plainColorGenes,
  waysIn,
} from './soldColorsSuite.mjs';

const always = ['Cremello', 'Perlino', 'Seal Perlino', 'Wild Perlino'];
const five = [...always, 'Smoky Cream'];
const duns = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun'];
const silvers = ['Silver Perlino', 'Silver Smoky Cream'];
const blacks = ['Nonfading Black', 'Fading Black'];
const chestnuts = ['Standard', 'Red', 'Light', 'Golden', 'Dark', 'Liver'].map(shade => `${shade} Chestnut`);
const ivory = 'Ivory Champagne';
// A coat with two splash genes has the name of its color.
const twoSplashGenes = ['Standard Bay', { SW_SplashWhite: 'SW1/SW1' }];
// The Lipizzan has the second splash gene only.
const twoSplash2Genes = ['Standard Bay', { SW_SplashWhite: 'SW2/SW2' }];
const pearls = ['Chestnut Pearl', 'Black Pearl', 'Bay Pearl', 'Seal Pearl', 'Wild Bay Pearl'];
const pearlDuns = ['Chestnut Pearl Dun', 'Black Pearl Dun', 'Bay Pearl Dun', 'Seal Pearl Dun'];
const pearlRoans = ['Chestnut Pearl Roan', 'Black Pearl Roan'];
const pearlSilvers = ['Silver Black Pearl', 'Silver Bay Pearl'];
const pearlChampagnes = ['Gold', 'Classic', 'Amber', 'Sable', 'Wild Amber'].map(name => `${name} Champagne Pearl`);
const pearlCreams = [...five, 'Perlino Roan', ...five.map(name => `${name} Pearl`)];
// Two leopard copies: with the pattern gene a Fewspot Leopard, without it a Snowcap.
const leopards = ['Fewspot Leopard', 'Snowcap'];
const dun = { D_Dun: 'D/nd1' };
// A Seal Perlino with Dun has no name of its own, and a Fjord horse always has Dun.
const dunSealPerlino = ['Seal Perlino', { ...doubleCreamGenes['Seal Perlino'], ...dun }];
const silver = { Z_Silver: 'Z/n' };
/** Every Champagne coat of a breed with Cream, Dun and Roan; one with two copies, which has the same name. */
const champagne = { Ch_Champagne: 'Ch/n' };
const oneCream = { Cr_Cream: 'n/Cr' };
const champagneBases = {
  Gold: { E_Extension: 'e/e' },
  Amber: {},
  Classic: { A_Agouti: 'a/a' },
  Sable: { A_Agouti: 'At/a' },
};
const champagneCoats = [
  ...Object.entries(champagneBases).flatMap(([base, genes]) => [
    [`${base} Champagne`, { ...genes, ...champagne }],
    [`${base} Cream Champagne`, { ...genes, ...champagne, ...oneCream }],
    [`${base} Champagne Dun`, { ...genes, ...champagne, ...dun }],
    [`${base} Cream Dun Champagne`, { ...genes, ...champagne, ...oneCream, ...dun }],
  ]),
  ['Wild Amber Champagne', { A_Agouti: 'A+/a', ...champagne }],
  ['Wild Amber Cream Champagne', { A_Agouti: 'A+/a', ...champagne, ...oneCream }],
  ['Classic Champagne Roan', { A_Agouti: 'a/a', ...champagne, Rn_Roan: 'Rn/rn' }],
  ['Gold Champagne', { E_Extension: 'e/e', Ch_Champagne: 'Ch/Ch' }],
  ivory,
  'Ivory Dun Champagne',
];
// Two W20 copies have the name of the color too.
const twoW20 = ['Standard Bay', { W_DominantWhite: 'W20/W20' }];
const welaraColors = [
  ...five,
  ...duns,
  'Perlino Roan',
  ...silvers,
  'Grulla',
  'Red Dun',
  'Red Dun Roan',
  ['Bay Dun', dun],
  ['Silver Bay', silver],
  ['Silver Black', { A_Agouti: 'a/a', ...silver }],
  ['Silver Bay Dun', { ...dun, ...silver }],
  ['Dominant White', { W_DominantWhite: 'W3/w' }],
  ['Standard Bay', { W_DominantWhite: 'W20/w' }],
  ['Standard Bay', { W_DominantWhite: 'W20/W20' }],
];
/** For each landing the new colors (a name, or a name with its genes), and the breeds that sell them. */
const colorsByLanding = {
  'part one': [
    [
      five,
      [
        'Anglo-Arabian',
        'British Warmblood',
        'Canadian horse',
        'Hungarian Warmblood',
        'Karabakh (Azer At)',
        'Kisber Felver',
      ],
    ],
    [
      [...five, 'Perlino Roan'],
      [
        'Ardennais',
        'Azerbaijan',
        'Bhirum Pony',
        'Cumberland Island',
        'Dosanko',
        'Dutch Harness',
        'Irish Sport (Hunter)',
        'Karabair',
      ],
    ],
    [
      [...five, ...duns],
      ['Belarusian Harness Horse', 'Henson horse', 'Kathiawari horse', 'Kiso horse'],
    ],
    [
      [...five, ...duns, 'Perlino Roan'],
      [
        'Banker horse',
        'Barb horse',
        'Canadian Sport Horse',
        'Carolina Marsh Tacky',
        'Chinese Mongolian',
        'Florida Cracker Horse',
        'Galiceno',
        'Jeju horse',
      ],
    ],
    // Without the black Agouti gene there is no Smoky Cream.
    [[...always, 'Cremello Dun', 'Perlino Dun', 'Perlino Roan'], ['Bidet horse']],
    [[...five, ...duns, 'Perlino Roan', ...silvers], ['Estonian Native']],
  ],
  'part two': [
    [
      five,
      [
        'Kurdish horse',
        'Mecklenburger',
        'Orlov Trotter',
        'Sindhi horse',
        'Spanish Sport Horse',
        'Swiss Warmblood',
        'Westphalian horse',
        'Wielkopolski',
        'Zangersheide',
        'Zweibrücker',
      ],
    ],
    [
      [...five, 'Perlino Roan'],
      ['New Forest pony', 'Pónei da Terceira'],
    ],
    [
      [...five, ...duns],
      [
        'Marwari horse',
        'Morab',
        'Nooitgedachter',
        'North Swedish Horse',
        'Pintabian',
        'Timor Pony',
        'Tuva horse',
        'Venezuelan Criollo horse',
        'Yushu Horse',
      ],
    ],
    [
      [...five, ...duns, 'Perlino Roan'],
      ['Mezen horse', 'Nokota horse', 'Novokirghiz', 'Pryor Mountain Mustang', 'Qatgani'],
    ],
    [[...five, ...silvers], ['Swedish Warmblood']],
    [[...five, ...duns, 'Perlino Roan', ...silvers], ['Waler']],
  ],
  'rare base colors': [
    [blacks, ['Angevin horse']],
    [chestnuts, ['Nonius']],
    [[...chestnuts, 'Red Dun', 'Red Roan', 'Red Dun Roan'], ['Orlov-Rostopchin']],
    [[...blacks, 'Grulla'], ['Skyros Pony']],
    [Object.keys(plainColorGenes).filter(name => !/Grulla|Red Dun|Red Roan/.test(name)), ['Camarillo White Horse']],
    [[twoSplashGenes], ['Aegidienberger', 'Falabella', 'Icelandic horse', 'Trakehner']],
  ],
  'part three': [
    [
      five,
      [
        'Belgian Riding Pony',
        'Costa Rican Saddle Horse',
        'Cuban Paso',
        'Danish Sport Pony',
        'Dolehest',
        'Frederiksborger',
        'German Riding Pony',
        'Gotland Russ',
        'Marajoara',
        'National Show Horse',
        'North American Sportpony',
        'Pampa horse',
        'Tori horse',
        'Turkoman horse',
      ],
    ],
    [
      [...five, 'Perlino Roan'],
      ['Baixadeiro', 'French Saddle Pony', 'Petiso Argentino', 'Piquira', 'Puruca'],
    ],
    [
      [...five, ...duns],
      ['Boerperd', 'Chilean horse', 'Spanish Jennet', 'Tiger Horse'],
    ],
    [
      [...five, ...duns, 'Perlino Roan'],
      [
        'Canadian Rustic Pony',
        'Choctaw horse',
        'Mongolian Horse',
        'Peruvian Paso',
        'Quarter Pony',
        'Walkaloosa',
        'Žemaitukas',
      ],
    ],
    // Without the red gene there is no Cremello.
    [['Perlino', 'Seal Perlino', 'Wild Perlino', 'Smoky Cream', 'Perlino Roan'], ['Campeiro']],
    // Without the black Agouti gene there is no Smoky Cream.
    [always, ['Lavradeiro']],
    [[...always, 'Cremello Dun', 'Perlino Dun', 'Perlino Roan'], ['Pantaneiro']],
    [
      [...five, ...duns, 'Perlino Roan', ...silvers],
      ['American Shetland Pony', 'Blazer horse'],
    ],
    [[...five, 'Perlino Roan', ...silvers, ivory, 'Silver Ivory Champagne'], ['Kentucky Mountain Saddle']],
    [[...five, ...duns, 'Perlino Roan', ivory, 'Ivory Dun Champagne'], ['Racking']],
    [[...five, ivory], ['Spotted Saddle horse']],
  ],
  'splash in three breeds': [[[twoSplashGenes], ['Adaev', 'Kazakh Horse', 'Kustanai']]],
  'the Welara': [[welaraColors, ['Welara']]],
  'the Percheron': [[[...chestnuts, ['Standard Bay', { W_DominantWhite: 'W20/W20' }]], ['Percheron']]],
  'part four': [
    [[...pearls, ...pearlDuns], ['Warlander']],
    [[...pearls, ...pearlDuns, ...pearlRoans, ...pearlChampagnes], ['Azteca']],
    [pearls, ['Cartujano']],
    [
      [...pearls, ...pearlDuns, ...pearlRoans, ...pearlCreams, ...duns],
      ['Criollo', 'Cuban Criollo', 'Mangalarga'],
    ],
    [[...pearls, ...pearlRoans, ...pearlCreams], ['Mangalarga Marchador']],
    [leopards, ['Datong horse', 'Miquelon horse', 'South German Coldblood', 'Tushetian horse']],
    [[...leopards, twoSplashGenes, ...champagneCoats], ['Spanish Mustang']],
    [[...leopards, ...five, ...duns, 'Perlino Roan'], ['Colonial Spanish horse']],
    [[...leopards, ...five, 'Perlino Roan'], ['Dutch Miniature']],
    [[...leopards, ...five, ...silvers], ['German Classic Pony']],
    [[...leopards, ...five], ['Polish Half-bred']],
  ],
  'part five': [
    [
      [twoW20],
      [
        'Adaev',
        'Andalusian',
        'Connemara pony',
        'Freiberger',
        'Kazakh Horse',
        'Kustanai',
        'Kyrgyz Horse',
        'New Altai',
        'Selle Français',
        'Thoroughbred',
      ],
    ],
    [
      [twoW20, twoSplashGenes],
      ['American Miniature Horse', 'Appaloosa', 'Chincoteague pony'],
    ],
    [
      [twoW20, twoSplashGenes, ...five],
      ['Dutch Warmblood', 'Oldenburger'],
    ],
    [
      [
        twoW20,
        twoSplashGenes,
        ...five,
        ...gypsyPearlAndChampagneCoats,
        ['Gold Champagne', { E_Extension: 'e/e', Ch_Champagne: 'Ch/Ch' }],
      ],
      ['Gypsy horse'],
    ],
    [[twoW20, ...five], ['Knabstrupper']],
    [
      [
        twoW20,
        ...pearls,
        ...pearlDuns,
        ...pearlSilvers,
        ...five,
        ...duns,
        ...silvers,
        ...five.map(name => `${name} Pearl`),
      ],
      ['Lusitano'],
    ],
  ],
  'part six': [
    [
      [twoW20],
      ['Arabian', 'Clydesdale', 'Hanoverian horse', 'Menorquín horse', 'Rocky Mountain', 'Tennessee Walking Horse'],
    ],
    [
      [twoW20, twoSplashGenes],
      [
        'American Indian Horse',
        'American Paint Horse',
        'American Quarter Horse',
        'American Saddlebred',
        'Shetland pony',
      ],
    ],
    [[twoW20, twoSplashGenes, ...leopards], ['American Warmblood']],
    [[twoW20, twoSplashGenes, ...five, 'Perlino Roan', ...silvers], ['Finnhorse']],
    [[twoW20, twoSplash2Genes, ...five], ['Lipizzan']],
    [
      [
        twoW20,
        twoSplashGenes,
        ...leopards,
        ...pearls,
        ...pearlDuns,
        ...pearlRoans,
        ...pearlSilvers,
        ...pearlChampagnes,
      ],
      ['Mustang'],
    ],
    [[twoW20, ...five, ...duns, ...silvers], ['Pony Of The Americas']],
    [
      [
        twoW20,
        twoSplashGenes,
        ...pearls,
        ...pearlDuns,
        ...pearlRoans,
        ...pearlSilvers,
        ...pearlChampagnes,
        ...pearlCreams,
        ...duns,
        ...silvers,
        ivory,
      ],
      ['Quarab'],
    ],
    [[twoW20, ...five, 'Perlino Roan'], ['Standardbred']],
    [[twoW20, ...five, ...duns, 'Perlino Roan'], ['Vyatka horse']],
  ],
  'part seven': [
    [chestnuts, ['Bardigiano', 'Sanfratellano', 'Vlaamperd']],
    [blacks, ['Burguete horse', 'Yorkshire Coach Horse']],
    [
      [...chestnuts, ...blacks],
      ['Auvergne', 'Castillonnais', 'Exmoor pony'],
    ],
  ],
  'part eight': [
    [[...duns, dunSealPerlino], ['Fjord horse']],
    [['Grulla', 'Red Dun', ['Bay Dun', dun], ['Seal Dun', { A_Agouti: 'At/a', ...dun }]], ['Konik']],
  ],
};
const colorGenes = { ...doubleCreamGenes, ...plainColorGenes, ...doublePearlGenes, ...leopardGenes };
const withGenes = color => (Array.isArray(color) ? color : [color, colorGenes[color]]);
const colorsOf = landing =>
  colorsByLanding[landing].flatMap(([colors, breeds]) => breeds.map(breed => [breed, colors.map(withGenes)]));
const soldColors = Object.keys(colorsByLanding).flatMap(colorsOf);

/** Makes every color, says what did not come, and checks who is in the breed's registry: every horse but a colored Camarillo. */
async function notSoldOrRegistered(way, breed, before, colors) {
  const registered = [];
  const missing = await colorsNotSold(way, breed, before, colors, (name, horse) =>
    registered.push([name, isInBreedRegistry(horse)]),
  );
  const isRegistered = name => breed.name !== 'Camarillo White Horse' || name === 'Dominant White';
  expect([breed.name, registered]).toEqual([breed.name, colors.map(([name]) => [name, isRegistered(name)])]);
  return missing;
}

const { ways, setUp, cleanUp } = waysIn('foal');
const breeds = new Map();
// The profiles of all breeds of the game as the database gives them, which is what every way in reads, and the draws worked
// out from them for the breeds of the list.
let profiles;
let tellingDraws;

beforeAll(async () => {
  const names = soldColors.map(([breed]) => breed);
  const roster = [...(await loadBreedSourceRows()).keys()];
  const rows = await prisma.breed.findMany({ where: { name: { in: roster } } });
  rows.forEach(row => breeds.set(row.name, row));
  profiles = Object.fromEntries(rows.map(row => [row.name, row.breedGeneticProfile]));
  tellingDraws = drawsThatTellApart(profiles, names);
  await setUp(breeds.get('Banker horse'));
}, 60000);

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(cleanUp, 60000);

describe('the colors only foals could have are sold (Equoria-dklvd)', () => {
  it('has 28, 28, 9, 38, 3, 1, 1, 16, 18, 19, 8 and 2 breeds in its landings, and the database row of each is its seed file', () => {
    expect(Object.keys(colorsByLanding).map(landing => colorsOf(landing).length)).toEqual([
      28, 28, 9, 38, 3, 1, 1, 16, 18, 19, 8, 2,
    ]);
    // Three breeds are in two landings.
    expect(new Set(soldColors.map(([breed]) => breed)).size).toBe(168);
    // Every color has its genes: a name without them would ask for a plain bay.
    expect(soldColors.flatMap(([, colors]) => colors).filter(([, genes]) => !genes)).toEqual([]);
    for (const [breed] of soldColors) {
      expect([breed, breeds.get(breed)?.breedGeneticProfile]).toEqual([breed, readBreed(breed).profile]);
    }
  });

  // The other two breeds with two splash genes have a coat test of their own.
  it.each([
    ['Aegidienberger', { 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 }],
    ['Falabella', { 'n/n': 0.98, 'SW1/n': 0.019, 'SW1/SW1': 0.001 }],
  ])('sells the %s with two splash genes at its share', (breed, weights) => {
    const { allowedAlleles, alleleWeights } = breeds.get(breed).breedGeneticProfile;
    expect(allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(alleleWeights.SW_SplashWhite).toEqual(weights);
  });

  // These two have no coat test of their own. Every horse the weights can give, through the real namer; the shares are worked
  // out by hand from the weights of Extension, Agouti and Cream.
  it.each([
    [
      'Fjord horse',
      3 * 8 * 3 * 3,
      {
        'Bay Dun': 73.416,
        'Seal Dun': 9.614,
        'Red Dun': 4.6,
        Grulla: 4.37,
        Dunskin: 6.24834,
        'Seal Brown Dunskin': 0.818235,
        Dunalino: 0.3915,
        'Smoky Grulla': 0.371925,
        'Perlino Dun': 0.13566,
        'Seal Perlino': 0.017765,
        'Cremello Dun': 0.0085,
        'Smoky Cream Dun': 0.008075,
      },
    ],
    ['Konik', 3 * 8 * 3, { Grulla: 85.5, 'Bay Dun': 8.968, 'Red Dun': 5, 'Seal Dun': 0.532 }],
  ])('sells the %s in dun colors only, each at its share', (breedName, count, expected) => {
    const profile = breeds.get(breedName).breedGeneticProfile;
    const everyHorse = coreLoci.reduce(
      (horses, locus) =>
        horses.flatMap(([genes, share]) =>
          Object.entries(profile.alleleWeights[locus])
            .filter(([, weight]) => weight > 0)
            .map(([pair, weight]) => [{ ...genes, [locus]: pair }, share * weight]),
        ),
      [[{}, 100]],
    );
    expect(everyHorse).toHaveLength(count);
    const shares = {};
    for (const [genes, share] of everyHorse) {
      const names = [0, 0.25, 0.5, 0.75, 0.999].map(
        draw => calculateBreedPhenotype(genes, profile, () => draw).colorName,
      );
      expect(new Set(names).size).toBe(1);
      shares[names[0]] = (shares[names[0]] ?? 0) + share;
    }
    expect(Object.keys(shares).sort()).toEqual(Object.keys(expected).sort());
    for (const [name, share] of Object.entries(expected)) {
      expect([name, shares[name].toFixed(8)]).toEqual([name, share.toFixed(8)]);
    }
  });

  it('has draws for each breed that no other breed of the game answers with the same genes', () => {
    const roster = Object.keys(profiles);
    expect(roster).toHaveLength(breedRosterCount);
    const answers = (breed, asked) => tellingDraws[asked].map(draws => genesFrom(profiles[breed], draws).join(' '));
    const pairs = Object.keys(tellingDraws).flatMap(asked =>
      roster.filter(other => other !== asked).map(other => [asked, other]),
    );
    expect(pairs).toHaveLength(168 * (breedRosterCount - 1));
    expect(pairs.filter(([asked, other]) => `${answers(asked, asked)}` === `${answers(other, asked)}`)).toEqual([]);
  });

  it.each(Object.keys(colorsByLanding))(
    'the creation service sells every new color of every breed of %s, with the genes of that breed',
    async landing => {
      const way = ways['the creation service'];
      const missing = [];
      for (const [breed, colors] of colorsOf(landing)) {
        // Found for each breed: every special gait of a gaited breed takes two more draws before the genes.
        const before = await drawsBeforeGenes(way, breeds.get(breed));
        const notSold = await notSoldOrRegistered(way, breeds.get(breed), before, colors);
        const wrongGenes = await genesNotOfThisBreed(way, breeds.get(breed), before, tellingDraws[breed]);
        missing.push(...[...notSold, ...wrongGenes].map(row => [breed, ...row]));
      }
      expect(missing).toEqual([]);
    },
    400000,
  );

  it.each(['National Show Horse', 'Spotted Saddle horse', 'Tori horse'])(
    'the creation service sells a %s with two splash genes',
    async breedName => {
      const way = ways['the creation service'];
      const before = await drawsBeforeGenes(way, breeds.get(breedName));
      expect(await colorsNotSold(way, breeds.get(breedName), before, [twoSplashGenes])).toEqual([]);
    },
    60000,
  );

  const waysAndBreeds = Object.keys(ways).flatMap(wayName => [
    [wayName, 'Banker horse', 'every double cream color, and one with two splash genes', [twoSplashGenes]],
    [wayName, 'Waler', 'every double cream color', []],
    [wayName, 'Camarillo White Horse', 'white, and in every plain color', []],
    [wayName, 'Skyros Pony', 'black and Grulla', []],
    [wayName, 'Orlov-Rostopchin', 'every chestnut, and with Dun and Roan', []],
    [wayName, 'Trakehner', 'bay with two splash genes', []],
    [wayName, 'Kustanai', 'bay with two splash genes', []],
    [wayName, 'Welara', 'Dun, Silver, white, with two W20 and every double cream color', []],
    [wayName, 'Percheron', 'every chestnut, and bay with two W20', []],
    [wayName, 'Azteca', 'every double Pearl color, also on Dun, Roan and Champagne', []],
    [wayName, 'Criollo', 'every double Pearl and double cream color', []],
    [wayName, 'Spanish Mustang', 'Fewspot Leopard, Snowcap, every Champagne coat, and bay with two splash genes', []],
    [
      wayName,
      'Gypsy horse',
      'every double cream, Pearl and Champagne color, and bay with two W20 or two splash genes',
      [],
    ],
    [wayName, 'Lusitano', 'every double Pearl and double cream color, and bay with two W20', []],
    [wayName, 'Mustang', 'every double Pearl color, two leopard copies, and bay with two W20 or two splash genes', []],
    [wayName, 'Quarab', 'every double Pearl and double cream color, and bay with two W20 or two splash genes', []],
    [wayName, 'Lipizzan', 'every double cream color, and bay with two W20 or two of its splash gene', []],
    [wayName, 'Bardigiano', 'every chestnut', []],
    [wayName, 'Exmoor pony', 'every chestnut and both blacks', []],
    [wayName, 'Yorkshire Coach Horse', 'both blacks', []],
    [wayName, 'Fjord horse', 'every double cream color, always with Dun', []],
    [wayName, 'Konik', 'its four dun colors', []],
    [wayName, 'Spotted Saddle horse', 'every double cream color, and one with two splash genes', [twoSplashGenes]],
  ]);
  it.each(waysAndBreeds)(
    '%s sells a %s in %s',
    async (wayName, breedName, _colors, others) => {
      const breed = breeds.get(breedName);
      const before = await drawsBeforeGenes(ways[wayName], breed);
      const [, colors] = soldColors.find(([name]) => name === breedName);
      expect(await notSoldOrRegistered(ways[wayName], breed, before, [...colors, ...others])).toEqual([]);
      expect(await genesNotOfThisBreed(ways[wayName], breed, before, tellingDraws[breedName])).toEqual([]);
    },
    240000,
  );
});
