/**
 * American Cream Draft coat colors (Equoria-2nchm, Equoria-wboyb). Targets are game estimates, never shown to players.
 *
 * Owner rulings, which authorise changing this test (Equoria-wboyb, 2026-12-25):
 *   Q-DESK-680 A (2026-12-14): a breed stands for its home-country main studbook. The association's full register asks for
 *   a cream coat on pink skin with a white mane and tail. In game names that is Gold Champagne and, very rarely, Gold
 *   Cream Champagne (Q-DESK-693, unchanged).
 *   Q-DESK-1090 A and 1091 A: Sabino 1 and Rabicano, which no registered horse was found to have, do not start either.
 *
 * Old contract: new horses also rolled chestnut, bay, seal brown and black, the dark-maned champagnes, the same coats with
 * one cream, Sabino 1 and Rabicano. New contract: every new horse is chestnut-based with at least one Champagne copy and
 * has neither pattern. Only the starting odds moved: allowedAlleles is as it was, so foals inherit every gene their
 * parents carry, and the shade tables of the other colors stay for those foals.
 *
 * Owner ruling 2026-12-30 (chat-1230-cream-draft, Equoria-ivxf3; it authorises changing this test): the breed "only comes
 * in the two colors I created colors for. The rest are incorrect for the breed". Old contract: foals of owned horses could
 * have every other color, because allowedAlleles kept E, no Champagne and one more Cream. New contract: no foal of the breed
 * can have them either (americanCreamDraftFoalColors.test.mjs), and the last sentence of the paragraph above no longer holds.
 * New horses are as they were.
 *
 * Every share below is a hard-coded percent, never read from the seed, and is checked at 4.2 sampling deviations of its
 * own share (caps 0.15 points for a name or shade, 0.3 for a family). A coat that must not roll must be absent from the
 * whole stream. Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat
 * loci in a test) is among them. The engine's own shade is proved equal to the direct roll by a lockstep of 30,000 real
 * horses per Champagne family. The Amber and Classic families cannot start any more; their streams stand for owned horses.
 * Seeds (arbitrary, fixed before any run): whole breed 20261401, forced 20261402-20261404, markings 20261405, foals
 * 20261406-20261408.
 *
 * Earlier rulings still in force: single cream carriers are very rare and no double cream starts (Q-DESK-693 with
 * Q-DESK-681); every carrier rolls every shade of a color (Equoria-j6cg4); Sealskin is Seal Buckskin (Equoria-jrqpy).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { generateMarkings, inheritMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Cream Draft.txt');
const wholeRolls = 500000;
const forcedRolls = 2000000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const wholeSeed = 20261401;
// The three Champagne families, each on its own forced-loci stream (shade share within the family, in percent).
const forcedStreams = [
  {
    family: 'Gold Champagne',
    seed: 20261402,
    loci: { E_Extension: 'e/e', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2' },
    shares: { light: 27.2727, standard: 45.4545, dark: 27.2727 },
  },
  {
    family: 'Amber Champagne',
    seed: 20261403,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/A', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2' },
    shares: { light: 30, standard: 70 },
  },
  {
    family: 'Classic Champagne',
    seed: 20261404,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2' },
    shares: { light: 30, standard: 40, dark: 30 },
  },
];
// Percent of the whole breed, hard-coded.
const nameTargets = [
  { names: ['Gold Champagne'], percent: 99.5, cap: familyCap },
  { names: ['Gold Cream Champagne'], percent: 0.5, cap: shadeCap },
];
// Percent of each allowed coat that is each shade, on the whole-breed stream: every shade can still start.
const startingShades = {
  'Gold Champagne': { light: 27.2727, standard: 45.4545, dark: 27.2727 },
  'Gold Cream Champagne': { light: 30, standard: 40, dark: 30 },
};
// Coats an owned horse with older genes can have but the full register does not take: none may start.
const olderHorseNames = [
  ...['Classic Champagne', 'Amber Champagne', 'Wild Amber Champagne'],
  ...['Classic Cream Champagne', 'Amber Cream Champagne', 'Wild Amber Cream Champagne'],
  ...['Standard', 'Red', 'Light', 'Golden', 'Dark', 'Liver'].map(shade => `${shade} Chestnut`),
  ...['Standard', 'Golden', 'Mahogany', 'Blood', 'Copper', 'Honey', 'Wild'].map(shade => `${shade} Bay`),
  ...['Fading Black', 'Nonfading Black', 'Smoky Black'],
  ...sealNames,
  ...['Classic', 'Golden', 'Light', 'Dark', 'Chocolate', 'Isabella'].map(shade => `${shade} Palomino`),
  ...['Classic', 'Golden', 'Buttermilk', 'Copper', 'Wild'].map(shade => `${shade} Buckskin`),
];
const genotypeShareTargets = [
  { label: 'Cream carriers (n/Cr)', percent: 0.5 },
  { label: 'No Cream (n/n)', percent: 99.5 },
  { label: 'One Champagne copy (Ch/n)', percent: 59.8 },
  { label: 'Two Champagne copies (Ch/Ch)', percent: 40.2 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade). An owned horse can
// be one of the first three; the breed never had a gene for the rest (Seal Dun and Seal Brown Roan among them: no Dun or Roan gene).
// None starts. The namer lockstep test keeps this complete.
const sealModifierNames = [
  'Sable Champagne',
  'Sable Cream Champagne',
  'Seal Buckskin',
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
// Two-Cream names on any base: Cr/Cr is not allowed, so none of them can roll.
const doubleCreamNames = ['Cremello', 'Perlino', 'Smoky Cream', 'Ivory Champagne'];

describe('American Cream Draft coat colors (Equoria-2nchm, Equoria-wboyb)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {
    creamCarrier: 0,
    noCream: 0,
    champagneNone: 0,
    champagneOne: 0,
    champagneTwo: 0,
    redBase: 0,
    sabino: 0,
  };
  const shadeCounts = new Map();
  const startingShadeCounts = new Map();
  let rabicanoHorses = 0;
  const forced = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Cream Draft.txt'));
    const shadeRng = seededRng(wholeSeed);
    const markingRng = seededRng(20261405);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.Cr_Cream === 'n/Cr' ? 'creamCarrier' : 'noCream']++;
      genotypeCounts[
        { 'n/n': 'champagneNone', 'Ch/n': 'champagneOne', 'Ch/Ch': 'champagneTwo' }[genotype.Ch_Champagne]
      ]++;
      if (genotype.E_Extension === 'e/e') {
        genotypeCounts.redBase++;
      }
      if (genotype.SB1_Sabino1.includes('SB1')) {
        genotypeCounts.sabino++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'hasTobiano',
        'isBrindle',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      const shadeKey = `${phenotype.colorName} ${phenotype.shade}`;
      startingShadeCounts.set(shadeKey, (startingShadeCounts.get(shadeKey) ?? 0) + 1);
      if (
        generateMarkings(profile, phenotype.colorName, markingRng, genotype, 'Mare', breedName).modifiers.isRabicano
      ) {
        rabicanoHorses++;
      }
    }
    for (const { family, seed, loci } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
      // the direct roll. Equal shades prove the direct stream is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        const shade = selectShade(family, profile.shadeBias, 0, twinRng);
        colorNames.add(phenotype.colorName);
        if (phenotype.shade !== shade) {
          mismatches++;
        }
      }
      forced.set(family, { colorNames: [...colorNames], tallies, mismatches });
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly American Cream Draft, and only listed genotypes roll', () => {
    expect(breedName).toBe('American Cream Draft');
    expect(offList).toBe(0);
  });

  it('allows one Cream copy and no Cream pair, at about 0.5 percent single Cream carriers (Q-DESK-693)', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
    const sum = Object.values(profile.alleleWeights.Cr_Cream).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    // The old default was 0.02 (Gold Cream Champagne 1.6192%); the ruling lowers it, never raises it.
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBeLessThan(0.02);
  });

  it('starts only chestnut-based Champagne horses without Sabino 1 or Rabicano (Q-DESK-680 A, 1090 A, 1091 A)', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 1 });
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'Ch/n': 0.598, 'Ch/Ch': 0.402 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.booleanModifiersPrevalence.rabicano).toBe(0);
  });

  // Old contract (Equoria-wboyb): every gene owned horses carry was allowed, so no foal was changed. New contract
  // (Equoria-ivxf3, owner ruling 2026-12-30): no E, always Champagne, never two Creams. Sabino 1 is no color: it stays.
  it('allows a foal only the genes of the two colors, and Sabino 1', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['Ch/n', 'Ch/Ch']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.disallowedCombinations).toEqual({ Cr_Cream: ['Cr/Cr'], Ch_Champagne: ['n/n'] });
  });

  it('keeps the hidden agouti and dun starting odds as they were', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.2376,
      'A/A': 0.095,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.06,
      'A+/A': 0.001,
      'A+/a': 0.0024,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 });
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias['Gold Champagne']).toEqual({ light: 0.25, standard: 0.5, dark: 0.25 });
    expect(profile.shadeBias['Amber Champagne']).toEqual({ light: 0.3, standard: 0.7 });
    expect(profile.shadeBias['Classic Champagne']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Amber Champagne',
        'Bay',
        'Black',
        'Chestnut',
        'Classic Champagne',
        'Gold Champagne',
        'Seal Brown',
        'Amber Cream Champagne',
        'Buckskin',
        'Classic Cream Champagne',
        'Cremello',
        'Gold Cream Champagne',
        'Ivory Champagne',
        'Palomino',
        'Perlino',
        'Sable Champagne',
        'Sable Cream Champagne',
        'Seal Buckskin',
        'Seal Perlino',
        'Smoky Cream',
        'Wild Amber Champagne',
        'Wild Amber Cream Champagne',
        'Wild Buckskin',
        'Wild Perlino',
      ].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Cream carriers (n/Cr)': genotypeCounts.creamCarrier,
      'No Cream (n/n)': genotypeCounts.noCream,
      'One Champagne copy (Ch/n)': genotypeCounts.champagneOne,
      'Two Champagne copies (Ch/Ch)': genotypeCounts.champagneTwo,
    })[label] / wholeRolls;

  it('starts no horse without Champagne, with a black-based coat, with Sabino 1 or with Rabicano', () => {
    expect(genotypeCounts.champagneNone).toBe(0);
    expect(genotypeCounts.redBase).toBe(wholeRolls);
    expect(genotypeCounts.sabino).toBe(0);
    expect(rabicanoHorses).toBe(0);
  });

  it('rolls single Cream carriers and one and two Champagne copies at their shares', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap) / 100;
      expect([label, Math.abs(genotypeShare(label) - percent / 100) < limit]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('starts only Gold Champagne and Gold Cream Champagne horses', () => {
    expect([...shadeCounts.keys()].sort()).toEqual(['Gold Champagne', 'Gold Cream Champagne']);
  });

  it.each(olderHorseNames)('never starts a %s horse (the full register does not take it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('rolls both coat names within their own tolerances of the hard-coded shares', () => {
    for (const { names, percent, cap } of nameTargets) {
      near(names, percent, cap);
    }
  });

  it('rolls every shade of both coats at its share', () => {
    const shadesSeen = Object.entries(startingShades).flatMap(([name, shades]) =>
      Object.keys(shades).map(shade => `${name} ${shade}`),
    );
    expect([...startingShadeCounts.keys()].sort()).toEqual(shadesSeen.sort());
    for (const [name, shades] of Object.entries(startingShades)) {
      const horses = shadeCounts.get(name);
      for (const [shade, percent] of Object.entries(shades)) {
        const share = (startingShadeCounts.get(`${name} ${shade}`) / horses) * 100;
        expect([name, shade, Math.abs(share - percent) < sigmas * sampleDeviation(percent, horses)]).toEqual([
          name,
          shade,
          true,
        ]);
      }
    }
  });

  it('rolls no horse that reads white, Appaloosa, Tobiano, Frame, Sabino, Splash or Brindle', () => {
    expect([...flags]).toEqual([]);
  });

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'names every %s horse of the real generator and namer as the direct shade roll does, and rolls its shades within 0.15 points on a forced-loci stream',
    (family, stream) => {
      const result = forced.get(family);
      expect(result.colorNames).toEqual([family]);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(stream.shares).sort());
      for (const [key, percent] of Object.entries(stream.shares)) {
        const share = ((result.tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([key, Math.abs(share - percent) < limit]).toEqual([key, true]);
      }
    },
  );

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (name, shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...nameTargets.map(({ names, percent, cap }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, cap),
      ]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(doubleCreamNames)('never rolls the two-Cream coat %s (Cr/Cr is not allowed)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it.each(sealModifierNames)('never starts the seal brown modifier %s', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        named.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...sealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
    expect(sealModifierNames).toHaveLength(33);
  });

  it('keeps the white markings and the ordinary shading as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.15, star: 0.22, strip: 0.16, blaze: 0.3, snip: 0.17 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.55);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.1, flaxen: 0.2, pangare: 0.1, rabicano: 0 });
  });

  // Foals of horses players already own: the starting odds never reach them.
  const inheritedNames = (sire, dam, seed) => {
    const rng = seededRng(seed);
    const names = new Set();
    for (let i = 0; i < 20000; i++) {
      const genotype = inheritColorGenotype(sire, dam, profile, rng);
      names.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
    }
    return names;
  };
  const parent = loci => ({
    ...generateGenotype(profile, seededRng(20261408)),
    D_Dun: 'nd2/nd2',
    Cr_Cream: 'n/n',
    ...loci,
  });

  // Old contract (Equoria-wboyb): such parents also had Amber and Classic Champagne, bay, black and chestnut foals. New
  // contract (Equoria-ivxf3, owner ruling 2026-12-30): only the breed's own color.
  it('gives black-based parents with one Champagne copy only Gold Champagne foals', () => {
    const names = inheritedNames(
      parent({ E_Extension: 'E/e', A_Agouti: 'A/a', Ch_Champagne: 'Ch/n' }),
      parent({ E_Extension: 'e/e', A_Agouti: 'a/a', Ch_Champagne: 'Ch/n' }),
      20261406,
    );
    expect([...names]).toEqual(['Gold Champagne']);
  });

  it('lets a Sabino 1 parent have a Sabino 1 foal, and a Rabicano parent a Rabicano foal', () => {
    const rng = seededRng(20261407);
    const sire = parent({ SB1_Sabino1: 'SB1/n' });
    const dam = parent({ SB1_Sabino1: 'n/n' });
    const plain = generateMarkings(profile, 'Gold Champagne', rng, dam, 'Mare', breedName);
    const ticked = { ...plain, modifiers: { ...plain.modifiers, isRabicano: true } };
    let sabino = 0;
    let rabicano = 0;
    for (let i = 0; i < 2000; i++) {
      const genotype = inheritColorGenotype(sire, dam, profile, rng);
      sabino += genotype.SB1_Sabino1.includes('SB1') ? 1 : 0;
      const markings = inheritMarkings(
        ticked,
        plain,
        profile,
        'Gold Champagne',
        rng,
        genotype,
        { sire, dam },
        breedName,
      );
      rabicano += markings.modifiers.isRabicano ? 1 : 0;
    }
    expect(sabino).toBeGreaterThan(800);
    expect(rabicano).toBeGreaterThan(600);
  });
});
// throwaway: run by name for Equoria-lvdh1
