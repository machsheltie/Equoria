/**
 * appearancePhenotypeShades.test.mjs
 *
 * Genetics switch-over piece 1 (Equoria-8xxnf.35): the hidden naming gives the
 * names and shades the game gives. Grey and appaloosa names and shades follow
 * calculatePhenotype, other names take their shade from the breed's table, and an
 * inherited family shade stays inside what the breed gives. Pure; no database.
 *
 * Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 under Stacey's directive of that day (enforce the
 * approved matrix in naming); both authorise the changed checks below. Old contract: names without a roll came from two
 * PATN1 lists, and the game did not read a PATN1 pair written wild type first. New: they fit the copies of LP, written
 * out by hand here, and both namings read every spelling.
 *
 * Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises the changed names in leopardSpellings.mjs): Near
 * Leopard and Peacock Leopard read the breed's Leopard shades unless the breed has a list of their own.
 */

import { describe, it, expect } from '@jest/globals';
import { buildAppearanceGenomeRecord, legacyGenotypeFingerprint } from '../services/appearanceGenomeRecord.mjs';
import { appearanceTendencyRecordVersion } from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';
import { calculatePhenotype, greyColorNames } from '../services/phenotypeCalculationService.mjs';
import { familyShadeNames } from '../services/coatColorNaming.mjs';
import { coatsBeforeTheChange } from './leopardCoatsBeforeTheChange.mjs';
import {
  baseCoats,
  copiesIn,
  thirteenNames,
  madeUpShades as thirteenNameShades,
  markOf,
  masks,
  namesByLpCopies,
  otherShades,
  spellings,
  withLeopardGenes,
} from './leopardSpellings.mjs';
import { readBreed } from './coatStreamSuite.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';

function tendencyRecord(values) {
  return {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'current',
    values: {
      bayBlackDistribution: 500,
      sooty: 200,
      pangare: 200,
      flaxen: 200,
      ...values,
    },
    provenance: { kind: 'breedSeed' },
    problems: [],
  };
}

function molecularRecordFor(colorGenotype, sex = 'Mare') {
  return {
    storedGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
    source: { colorGenotype, sex },
  };
}

const wildType = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Z_Silver: 'n/n',
  Ch_Champagne: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  EDXW: 'n/n',
  MFSD12_Mushroom: 'N/N',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};

describe("Hidden names match the game's words (Equoria-8xxnf.35)", () => {
  const sealSpread = { bayBlackDistribution: 800 };

  /** The hidden name of one horse. */
  function hiddenName(genotype, tendencies = {}, options = {}) {
    const { storedGenome, source } = molecularRecordFor(genotype);
    const result = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord(tendencies), options);
    expect(result.status).toBe('resolved');
    return result.phenotype;
  }

  /** A roll that replays `values` in order and counts how many were taken. */
  function stream(values) {
    const rng = () => values[rng.taken++ % values.length];
    rng.taken = 0;
    return rng;
  }

  /** Many different genotypes, each with `fixed` on top. */
  function manyGenotypes(fixed, count) {
    let list = [{ ...wildType }];
    for (const [locus, pairs] of Object.entries({
      E_Extension: ['E/E', 'E/e', 'e/e'],
      A_Agouti: ['A/A', 'A/a', 'a/a'],
      Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
      D_Dun: ['nd2/nd2', 'D/nd2'],
      Z_Silver: ['n/n', 'Z/n'],
      Ch_Champagne: ['n/n', 'Ch/n'],
      Rn_Roan: ['rn/rn', 'Rn/rn'],
    })) {
      list = list.flatMap(genotype => pairs.map(pair => ({ ...genotype, [locus]: pair })));
    }
    expect(list.length).toBeGreaterThanOrEqual(count);
    return list.slice(0, count).map(genotype => ({ ...genotype, ...fixed }));
  }

  /** 200 greys, or enough leopard horses to meet every name (their white genes change the draw, never the coat name). */
  const leopardOrGrey = loci =>
    loci.G_Gray
      ? manyGenotypes(loci, 200)
      : ['to/to', 'TO/to'].flatMap(TO_Tobiano =>
          ['n/n', 'SB1/n'].flatMap(SB1_Sabino1 =>
            ['n/n', 'O/n'].flatMap(O_FrameOvero =>
              manyGenotypes({ ...loci, TO_Tobiano, SB1_Sabino1, O_FrameOvero }, 432),
            ),
          ),
        );

  /** Made-up shade words for each name: none of them is a word the game uses. */
  const madeUpShades = names =>
    Object.fromEntries([...new Set(names)].map(name => [name, { [`first ${name}`]: 0.5, [`second ${name}`]: 0.5 }]));

  const shadedColors = [
    ['Red Roan', { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }, {}],
    ['Grulla', { A_Agouti: 'a/a', D_Dun: 'D/nd2' }, {}],
    ['Seal Buckskin', { Cr_Cream: 'Cr/n' }, sealSpread],
    ['Seal Perlino', { Cr_Cream: 'Cr/Cr' }, sealSpread],
    ['Sable Champagne', { Ch_Champagne: 'Ch/n' }, sealSpread],
    ['Sable Cream Champagne', { Ch_Champagne: 'Ch/n', Cr_Cream: 'Cr/n' }, sealSpread],
    ['Ivory Champagne', { Ch_Champagne: 'Ch/n', Cr_Cream: 'Cr/Cr' }, {}],
    ['Silver Bay', { Z_Silver: 'Z/n' }, {}],
    ['Bay Pearl', { Prl_Pearl: 'prl/prl' }, {}],
    ['Brindle', { BR1_Brindle1: 'BR1/n' }, {}],
    ['Dominant White', { W_DominantWhite: 'W3/w' }, {}],
  ];

  it.each(shadedColors)('%s keeps the shade its breed gives it', (name, loci, tendencies) => {
    const genotype = { ...wildType, ...loci };
    const shadeBias = { [name]: { light: 1 } };
    for (const options of [{ shadeBias }, { shadeBias, shadeRng: () => 0.5 }]) {
      const phenotype = hiddenName(genotype, tendencies, options);
      expect(phenotype.baseColorName).toBe(name);
      expect(phenotype.shade).toBe('light');
    }
    // No breed table, and a zero weight: the plain shade.
    expect(hiddenName(genotype, tendencies).shade).toBe('standard');
    expect(hiddenName(genotype, tendencies, { shadeBias: { [name]: { light: 0, dark: 1 } } }).shade).toBe('dark');
  });

  it('rolls one shade for a new horse, and none when its breed has no table for the color', () => {
    const shadeBias = { 'Red Roan': { light: 0.3, standard: 0.4, dark: 0.3 } };
    const redRoan = { ...wildType, E_Extension: 'e/e', Rn_Roan: 'Rn/rn' };
    for (const [roll, shade] of [
      [0.1, 'light'],
      [0.5, 'standard'],
      [0.9, 'dark'],
    ]) {
      const shadeRng = stream([roll]);
      expect(hiddenName(redRoan, {}, { shadeBias, shadeRng }).shade).toBe(shade);
      expect(shadeRng.taken).toBe(1);
    }
    const unused = stream([0.9]);
    expect(hiddenName(redRoan, {}, { shadeRng: unused }).shade).toBe('standard');
    expect(unused.taken).toBe(0);
  });

  it('a new grey horse reaches every grey name, by the same rolls as the game', () => {
    const grey = { ...wildType, G_Gray: 'G/g' };
    const shadeBias = madeUpShades(greyColorNames);
    const reached = new Set();
    for (let slot = 0; slot < greyColorNames.length; slot += 1) {
      for (const shadeRoll of [0.1, 0.9]) {
        const rolls = [(slot + 0.5) / greyColorNames.length, shadeRoll];
        const hiddenRng = stream(rolls);
        const gameRng = stream(rolls);
        const hidden = hiddenName(grey, {}, { shadeBias, shadeRng: hiddenRng });
        const game = calculatePhenotype(grey, shadeBias, gameRng);
        expect([hidden.baseColorName, hidden.shade]).toEqual([game.colorName, game.shade]);
        expect(hiddenRng.taken).toBe(gameRng.taken);
        expect(hidden.baseColorName).toBe(greyColorNames[slot]);
        reached.add(hidden.baseColorName);
      }
    }
    expect(reached).toEqual(new Set(greyColorNames));
  });

  it.each([
    ['grey', { G_Gray: 'G/g' }, greyColorNames],
    ['grey appaloosa', { G_Gray: 'G/g', LP_LeopardComplex: 'LP/lp' }, greyColorNames],
    ['appaloosa with PATN1', { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' }, namesByLpCopies[1]],
    ['appaloosa without PATN1', { LP_LeopardComplex: 'LP/lp' }, namesByLpCopies[1]],
    [
      'appaloosa with its PATN1 pair written wild type first',
      { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'patn1/PATN1' },
      namesByLpCopies[1],
    ],
    ['appaloosa with two LP', { LP_LeopardComplex: 'LP/LP' }, namesByLpCopies[2]],
  ])('many horses that are %s have the name and shade the game gives them', (_label, loci, names) => {
    const shadeBias = madeUpShades(names);
    const seen = new Set();
    // The rarest name is 1 leopard horse in 240, so 3456 of them.
    for (const genotype of leopardOrGrey(loci)) {
      // The horse's own seed never moves the name.
      const hidden = hiddenName(genotype, {}, { shadeBias, individualSeed: 'anySeed' });
      const game = calculatePhenotype(genotype, shadeBias);
      expect([hidden.baseColorName, hidden.shade]).toEqual([game.colorName, game.shade]);
      expect(Object.keys(shadeBias[hidden.baseColorName])).toContain(hidden.shade);
      seen.add(hidden.baseColorName);
    }
    expect(seen).toEqual(new Set(names));
  });

  it('a horse whose pair the game reads as not grey still gets one of its own names and one roll', () => {
    const everyName = madeUpShades([...greyColorNames, ...thirteenNames]);
    for (const [loci, names] of [
      [{ G_Gray: 'g/G' }, greyColorNames],
      [{ G_Gray: 'g/G', LP_LeopardComplex: 'LP/lp' }, greyColorNames],
    ]) {
      const genotype = { ...wildType, ...loci };
      expect(names).not.toContain(calculatePhenotype(genotype).colorName);
      const shadeRng = stream([0.3]);
      const shadeBias = { ...everyName, Bay: { standard: 1 } };
      const rolled = hiddenName(genotype, {}, { shadeBias, shadeRng });
      const unrolled = hiddenName(genotype, {}, { shadeBias });
      expect(names).toContain(rolled.baseColorName);
      expect(Object.keys(shadeBias[rolled.baseColorName])).toContain(rolled.shade);
      expect([unrolled.baseColorName, unrolled.shade]).toEqual([rolled.baseColorName, rolled.shade]);
      expect(shadeRng.taken).toBe(loci.LP_LeopardComplex ? 2 : 1);
    }
  });

  it('a new horse takes as many rolls as the game does, except that a family shade is inherited', () => {
    const rolls = [0.72, 0.15, 0.4];
    const everyName = madeUpShades([...greyColorNames, ...thirteenNames, 'Brindle', 'Dominant White', 'Red Roan']);
    for (const [loci, taken] of [
      [{ G_Gray: 'G/g' }, 2],
      [{ G_Gray: 'G/g', BR1_Brindle1: 'BR1/n' }, 2],
      [{ G_Gray: 'G/g', W_DominantWhite: 'W3/w' }, 1],
      // Q-DESK-1252 (Equoria-2shnm). Old contract: 1, the shade. New: a leopard horse draws its pattern too.
      [{ LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' }, 2],
      [{ LP_LeopardComplex: 'LP/lp' }, 2],
      // The pattern is drawn before brindle hides it.
      [{ LP_LeopardComplex: 'LP/lp', BR1_Brindle1: 'BR1/n' }, 2],
      [{ BR1_Brindle1: 'BR1/n' }, 1],
      [{ E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }, 1],
    ]) {
      const genotype = { ...wildType, ...loci };
      const hiddenRng = stream(rolls);
      const gameRng = stream(rolls);
      const hidden = hiddenName(genotype, {}, { shadeBias: everyName, shadeRng: hiddenRng });
      const game = calculatePhenotype(genotype, everyName, gameRng);
      expect([hidden.baseColorName, hidden.shade]).toEqual([game.colorName, game.shade]);
      expect([hiddenRng.taken, gameRng.taken]).toEqual([taken, taken]);
    }
    const family = stream(rolls);
    const bay = hiddenName(wildType, {}, { shadeBias: { Bay: { light: 0.5, standard: 0.5 } }, shadeRng: family });
    expect([bay.baseColorName, bay.shade, family.taken]).toEqual(['Standard Bay', 'standard', 0]);
  });

  it('a breed that never gives an inherited family shade shows the nearest one it does give', () => {
    const bayOf = (pheomelaninDepth, weights, extra = {}) =>
      hiddenName(wildType, extra, {
        shadeBias: { Bay: weights },
        shadeAxes: { pheomelaninDepth, saturation: 500, eumelaninDepth: 800 },
      });

    // Honey-range values in a breed without honey, or with honey weighted zero.
    for (const weights of [
      { light: 0.5, standard: 0.5 },
      { honey: 0, light: 0.5, standard: 0.5 },
    ]) {
      const bay = bayOf(100, weights);
      expect(bay.baseColorName).toBe('Golden Bay');
      expect(bay.underlyingColorName).toBe('Golden Bay');
      expect(bay.continuousShadeKey).toBe('light');
      expect(bay.bayAppearanceProfile.compositeName).toBe('Golden Bay');
      expect(bay.bayAppearanceProfile.bodyTone).toBe('honeyGold');
      expect(bay.shade).toBe('standard');
    }
    // A shade the breed gives stays.
    expect(bayOf(100, { honey: 0.1, light: 0.9 }).baseColorName).toBe('Honey Bay');
    // Equally near (copper is between blood and dark): the one nearer standard.
    expect(bayOf(700, { blood: 0.5, dark: 0.5 }).baseColorName).toBe('Blood Bay');
    // Wild comes from black spread only: never moved to, never moved away from.
    expect(bayOf(100, { wild: 1 }).baseColorName).toBe('Honey Bay');
    expect(bayOf(100, { wild: 0.5, dark: 0.5 }).baseColorName).toBe('Mahogany Bay');
    const wild = bayOf(100, { dark: 1 }, { bayBlackDistribution: 200 });
    expect([wild.baseColorName, wild.continuousShadeKey]).toEqual(['Wild Bay', 'wild']);
  });

  it('the nearest-shade rule holds in all six families', () => {
    const red = { ...wildType, E_Extension: 'e/e' };
    const cases = [
      ['Chestnut', red, {}, 650, 800, { golden: 0.5, dark: 0.5 }, 'Dark Chestnut', 'dark'],
      ['Chestnut', red, {}, 950, 800, { dark: 1 }, 'Liver Chestnut', 'dark'],
      ['Palomino', { ...red, Cr_Cream: 'Cr/n' }, {}, 100, 800, { pale: 1 }, 'Light Palomino', 'light'],
      ['Palomino', { ...red, Cr_Cream: 'Cr/n' }, {}, 950, 800, { classic: 0.5, copper: 0.5 }, 'Dark Palomino', 'dark'],
      ['Palomino', { ...red, Cr_Cream: 'Cr/n' }, {}, 500, 800, { classic: 1 }, 'Classic Palomino', 'standard'],
      ['Buckskin', { ...wildType, Cr_Cream: 'Cr/n' }, {}, 900, 800, { burnished: 1 }, 'Classic Buckskin', 'standard'],
      ['Seal Brown', wildType, sealSpread, 500, 800, { light: 0, dark: 1 }, 'Dark Seal Brown', 'dark'],
      ['Black', { ...wildType, A_Agouti: 'a/a' }, {}, 500, 100, { standard: 1 }, 'Nonfading Black', 'standard'],
    ];
    for (const [family, genotype, tendencies, pheomelaninDepth, eumelaninDepth, weights, name, key] of cases) {
      const phenotype = hiddenName(genotype, tendencies, {
        shadeBias: { [family]: weights },
        shadeAxes: { pheomelaninDepth, saturation: 500, eumelaninDepth },
      });
      expect([phenotype.baseColorName, phenotype.continuousShadeKey, phenotype.shade]).toEqual([name, key, 'standard']);
      if (family === 'Seal Brown') {
        expect(phenotype.bayAppearanceProfile.compositeName).toBe(name);
      }
    }
  });

  // Ladder, palest to darkest: shade key, name, and pigment values that give it. Written out, so a
  // changed ladder or tie rule turns these red (Equoria-8xxnf.36, from the piece 1 review).
  const red = { ...wildType, E_Extension: 'e/e' };
  const at = (pheomelaninDepth, saturation = 500, eumelaninDepth = 500) => ({
    pheomelaninDepth,
    saturation,
    eumelaninDepth,
  });
  const shadeOf = (family, genotype, tendencies, shadeAxes, keys) =>
    hiddenName(genotype, tendencies, {
      shadeBias: { [family]: Object.fromEntries(keys.map(key => [key, 1])) },
      shadeAxes,
    }).baseColorName;

  it.each([
    [
      'Bay',
      wildType,
      {},
      [
        ['honey', 'Honey Bay', at(100)],
        ['light', 'Golden Bay', at(300)],
        ['standard', 'Standard Bay', at(500)],
        ['blood', 'Blood Bay', at(500, 800)],
        ['copper', 'Copper Bay', at(700)],
        ['dark', 'Mahogany Bay', at(900)],
      ],
    ],
    [
      'Chestnut',
      red,
      {},
      [
        ['light', 'Light Chestnut', at(100)],
        ['golden', 'Golden Chestnut', at(300)],
        ['standard', 'Standard Chestnut', at(500)],
        ['medium', 'Red Chestnut', at(650)],
        ['dark', 'Dark Chestnut', at(800)],
      ],
    ],
    [
      'Palomino',
      { ...red, Cr_Cream: 'Cr/n' },
      {},
      [
        ['isabella', 'Isabella Palomino', at(100)],
        ['light', 'Light Palomino', at(300)],
        ['standard', 'Classic Palomino', at(500)],
        ['golden', 'Golden Palomino', at(650)],
        ['dark', 'Dark Palomino', at(800)],
        ['chocolate', 'Chocolate Palomino', at(950)],
      ],
    ],
    [
      'Buckskin',
      { ...wildType, Cr_Cream: 'Cr/n' },
      {},
      [
        ['cream', 'Buttermilk Buckskin', at(100)],
        ['standard', 'Classic Buckskin', at(300)],
        ['golden', 'Golden Buckskin', at(600)],
        ['copper', 'Copper Buckskin', at(900)],
      ],
    ],
    [
      'Seal Brown',
      wildType,
      sealSpread,
      [
        ['light', 'Light Seal Brown', at(300)],
        ['standard', 'Standard Seal Brown', at(500)],
        ['chocolate', 'Chocolate Seal Brown', at(500, 200)],
        ['dark', 'Dark Seal Brown', at(900)],
        ['mahogany', 'Mahogany Seal Brown', at(900, 800)],
        ['black', 'Black Seal Brown', at(900, 500, 800)],
      ],
    ],
  ])('%s: the ladder runs in this order, and the nearer of two shades wins', (family, genotype, tendencies, ladder) => {
    const last = ladder.length - 1;
    for (const [key, name, axes] of ladder) {
      expect(shadeOf(family, genotype, tendencies, axes, [key])).toBe(name);
    }
    for (let i = 1; i < last; i += 1) {
      const pair = [ladder[i][0], ladder[i + 1][0]];
      // From the palest shade the first of two neighbours is nearer, whichever the breed lists first.
      expect(shadeOf(family, genotype, tendencies, ladder[0][2], pair)).toBe(ladder[i][1]);
      expect(shadeOf(family, genotype, tendencies, ladder[0][2], [...pair].reverse())).toBe(ladder[i][1]);
      // From the darkest the second of two neighbours is nearer.
      const darker = [ladder[i - 1][0], ladder[i][0]];
      expect(shadeOf(family, genotype, tendencies, ladder[last][2], darker)).toBe(ladder[i][1]);
    }
  });

  it.each([
    // The shade between them is missing: the one nearer the plain shade wins, even when it is the darker one.
    ['Bay', wildType, {}, at(300), ['honey', 'standard'], 'Standard Bay'],
    ['Bay', wildType, {}, at(500, 800), ['standard', 'copper'], 'Standard Bay'],
    ['Chestnut', red, {}, at(300), ['light', 'standard'], 'Standard Chestnut'],
    ['Chestnut', red, {}, at(650), ['standard', 'dark'], 'Standard Chestnut'],
    ['Palomino', { ...red, Cr_Cream: 'Cr/n' }, {}, at(300), ['isabella', 'standard'], 'Classic Palomino'],
    ['Palomino', { ...red, Cr_Cream: 'Cr/n' }, {}, at(800), ['golden', 'chocolate'], 'Golden Palomino'],
    ['Buckskin', { ...wildType, Cr_Cream: 'Cr/n' }, {}, at(600), ['standard', 'copper'], 'Classic Buckskin'],
    ['Seal Brown', wildType, sealSpread, at(500, 200), ['standard', 'dark'], 'Standard Seal Brown'],
    ['Seal Brown', wildType, sealSpread, at(900, 800), ['dark', 'black'], 'Dark Seal Brown'],
    // The plain shade itself is missing and both neighbours are as near: the paler one wins.
    ['Bay', wildType, {}, at(500), ['light', 'blood'], 'Golden Bay'],
    ['Chestnut', red, {}, at(500), ['golden', 'medium'], 'Golden Chestnut'],
    ['Palomino', { ...red, Cr_Cream: 'Cr/n' }, {}, at(500), ['light', 'golden'], 'Light Palomino'],
    ['Buckskin', { ...wildType, Cr_Cream: 'Cr/n' }, {}, at(300), ['cream', 'golden'], 'Buttermilk Buckskin'],
    ['Seal Brown', wildType, sealSpread, at(500), ['light', 'chocolate'], 'Light Seal Brown'],
  ])(
    '%s: two shades equally near are settled the same way each time',
    (family, genotype, tendencies, axes, keys, name) => {
      expect(shadeOf(family, genotype, tendencies, axes, keys)).toBe(name);
      expect(shadeOf(family, genotype, tendencies, axes, [...keys].reverse())).toBe(name);
    },
  );

  it('a family shade weighted zero never appears', () => {
    for (const key of ['honey', 'light', 'standard', 'blood', 'copper', 'dark']) {
      const weights = { honey: 1, light: 1, standard: 1, blood: 1, copper: 1, dark: 1, [key]: 0 };
      for (let pheomelaninDepth = 0; pheomelaninDepth <= 1000; pheomelaninDepth += 50) {
        for (const saturation of [500, 800]) {
          const bay = hiddenName(
            wildType,
            {},
            {
              shadeBias: { Bay: weights },
              shadeAxes: { pheomelaninDepth, saturation, eumelaninDepth: 800 },
            },
          );
          expect(bay.baseColorName).not.toBe(familyShadeNames.Bay[key]);
          expect(bay.bayAppearanceProfile.compositeName).toBe(bay.baseColorName);
        }
      }
    }
  });

  it('a breed table or roll of the wrong kind is ignored', () => {
    const redRoan = { ...wildType, E_Extension: 'e/e', Rn_Roan: 'Rn/rn' };
    for (const shadeBias of [null, 'light', 7, [], { 'Red Roan': 'light' }]) {
      expect(hiddenName(redRoan, {}, { shadeBias, shadeRng: 'no' }).shade).toBe('standard');
    }
    for (const Bay of [null, 'light', [], {}, { honey: 'lots' }, { honey: -1 }]) {
      const bay = hiddenName(wildType, {}, { shadeBias: { Bay }, shadeAxes: { pheomelaninDepth: 100 } });
      expect(bay.baseColorName).toBe('Honey Bay');
    }
  });

  it('keeps the stored name free of modifiers, and near-body-wide black is Seal Brown or Seal Buckskin', () => {
    const sooty = hiddenName(wildType, { sooty: 900 });
    expect(sooty.baseColorName).toBe('Standard Bay');
    expect(sooty.modifiers.isSooty).toBe(true);

    const nearBlack = { bayBlackDistribution: 950 };
    expect(Object.values(familyShadeNames['Seal Brown'])).toContain(hiddenName(wildType, nearBlack).baseColorName);
    expect(hiddenName({ ...wildType, Cr_Cream: 'Cr/n' }, nearBlack).baseColorName).toBe('Seal Buckskin');
  });
});

describe('both namings give a leopard horse one name, shade and draw (Equoria-yew2m)', () => {
  const recordOf = genotype => molecularRecordFor(genotype);
  const hiddenPhenotype = (genotype, options) => {
    const { storedGenome, source } = recordOf(genotype);
    const result = resolveMolecularPhenotypeName(storedGenome, source, tendencyRecord({}), options);
    expect(result.status).toBe('resolved');
    return result.phenotype;
  };
  const rollsOf = values => {
    const rng = () => values[rng.taken++ % values.length];
    rng.taken = 0;
    return rng;
  };
  const shown = ({ baseColorName, shade, patterns }) => ({ baseColorName, shade, patterns });
  const tables = {
    ...thirteenNameShades,
    'the Appaloosa’s own table': readBreed('Appaloosa').profile.shadeBias,
  };

  it.each(Object.entries(tables))('every spelling of a leopard coat, rolled or not (%s)', (_label, shadeBias) => {
    const shadesMet = new Map();
    for (const [lp, pattern1, usualLp, usualPattern1] of spellings(copies => copies > 0)) {
      for (const coat of baseCoats) {
        const genotype = Object.freeze(withLeopardGenes(coat, lp, pattern1));
        const usual = withLeopardGenes(coat, usualLp, usualPattern1);
        const [text, fingerprint] = [JSON.stringify(genotype), legacyGenotypeFingerprint(genotype)];
        const read = shown(hiddenPhenotype(genotype, { shadeBias }));
        const game = calculatePhenotype(genotype, shadeBias);
        expect(namesByLpCopies[copiesIn(lp)]).toContain(read.baseColorName);
        expect([read.baseColorName, read.shade]).toEqual([game.colorName, game.shade]);
        shadesMet.set(read.baseColorName, (shadesMet.get(read.baseColorName) ?? new Set()).add(read.shade));
        const [rng, usualRng, gameRng] = [0, 1, 2].map(() => rollsOf([0.97, 0.5]));
        const rolled = shown(hiddenPhenotype(genotype, { shadeBias, shadeRng: rng }));
        const gameRolled = calculatePhenotype(genotype, shadeBias, gameRng);
        expect([rolled.baseColorName, rolled.shade]).toEqual([gameRolled.colorName, gameRolled.shade]);
        if (lp !== usualLp || pattern1 !== usualPattern1) {
          expect(read).toEqual(shown(hiddenPhenotype(usual, { shadeBias })));
          expect(rolled).toEqual(shown(hiddenPhenotype(usual, { shadeBias, shadeRng: usualRng })));
          expect(rng.taken).toBe(usualRng.taken);
        }
        expect(rng.taken).toBe(gameRng.taken);
        expect([JSON.stringify(genotype), legacyGenotypeFingerprint(genotype)]).toEqual([text, fingerprint]);
      }
    }
    for (const name of ['Blanket', 'Leopard', 'Snowcap', 'Fewspot Leopard']) {
      expect([name, shadesMet.get(name).size >= 2]).toEqual([name, true]);
    }
  });

  // With PATN1 and no lean, the rolls that give each name (the last 80 in 100, divided 70, 25 and 5).
  const nameRolls = { Leopard: 0.5, 'Near Leopard': 0.85, 'Peacock Leopard': 0.98 };
  const pattern1Genes = { ...wildType, LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' };
  const newNames = ['Near Leopard', 'Peacock Leopard'];
  /** The name, shade and rolls taken in both namings, which must agree. */
  const bothGive = (name, shadeRoll, shadeBias) => {
    const [gameRng, hiddenRng] = [0, 1].map(() => rollsOf([nameRolls[name], shadeRoll]));
    const game = calculatePhenotype(pattern1Genes, shadeBias, gameRng);
    const hidden = hiddenPhenotype(pattern1Genes, { shadeBias, shadeRng: hiddenRng });
    expect([hidden.baseColorName, hidden.shade, hiddenRng.taken]).toEqual([game.colorName, game.shade, gameRng.taken]);
    expect(game.colorName).toBe(name);
    return [game.shade, gameRng.taken];
  };

  it.each(newNames)('%s has the breed’s Leopard shades, by the same rolls (Equoria-2kyao)', name => {
    const { shadeBias } = readBreed('Appaloosa').profile;
    const met = new Set();
    for (let i = 0; i < 200; i++) {
      const given = bothGive(name, (i + 0.5) / 200, shadeBias);
      expect(given).toEqual(bothGive('Leopard', (i + 0.5) / 200, shadeBias));
      expect(given[1]).toBe(2);
      met.add(given[0]);
    }
    expect([...met].sort()).toEqual(['bold spotted', 'freckled', 'light spotted']);
  });

  it.each(newNames)('%s reads a list of its own first, and is plain without any (Equoria-2kyao)', name => {
    const Leopard = { freckled: 1 };
    expect(bothGive(name, 0.5, { Leopard, [name]: { ringed: 1 } })).toEqual(['ringed', 2]);
    expect(bothGive(name, 0.5, { Leopard })).toEqual(['freckled', 2]);
    expect(bothGive(name, 0.5, { Blanket: { ringed: 1 } })).toEqual(['standard', 1]);
  });

  it('in every breed with the leopard gene both names have each Leopard shade of the breed (Equoria-2kyao)', async () => {
    const carriers = [...(await loadBreedSourceProfiles())].filter(([, { allowedAlleles }]) =>
      allowedAlleles.LP_LeopardComplex?.some(pair => pair.split('/').includes('LP')),
    );
    expect(carriers.length).toBeGreaterThan(20);
    const shadesOf = (name, shadeBias) => {
      const met = Array.from({ length: 100 }, (_, i) => {
        const read = calculatePhenotype(pattern1Genes, shadeBias, rollsOf([nameRolls[name], (i + 0.5) / 100]));
        return `${read.colorName}: ${read.shade}`;
      });
      return [...new Set(met)].sort();
    };
    for (const [breed, { shadeBias }] of carriers) {
      const listed = Object.keys(shadeBias.Leopard ?? {}).sort();
      expect([breed, listed.length > 1]).toEqual([breed, true]);
      for (const name of ['Leopard', ...newNames]) {
        expect([breed, name, shadesOf(name, shadeBias)]).toEqual([
          breed,
          name,
          listed.map(shade => `${name}: ${shade}`),
        ]);
      }
    }
  });

  it.each(Object.keys(coatsBeforeTheChange))('%s coats: flags of every spelling, and the coat it had before', kind => {
    const others = masks[kind] ?? {};
    for (const [lp, pattern1, usualLp, usualPattern1] of spellings(
      copies => (kind === 'ordinary') === (copies === 0),
    )) {
      const coats = baseCoats.map(coat => {
        const read = hiddenPhenotype(withLeopardGenes(coat, lp, pattern1, others), { shadeBias: otherShades });
        const usual = hiddenPhenotype(withLeopardGenes(coat, usualLp, usualPattern1, others), {
          shadeBias: otherShades,
        });
        expect(read.patterns).toEqual(usual.patterns);
        const [rng, usualRng] = [rollsOf([0.55, 0.1]), rollsOf([0.55, 0.1])];
        const options = shadeRng => ({ shadeBias: otherShades, shadeRng });
        const rolled = hiddenPhenotype(withLeopardGenes(coat, lp, pattern1, others), options(rng));
        const usualRolled = hiddenPhenotype(withLeopardGenes(coat, usualLp, usualPattern1, others), options(usualRng));
        expect(shown(rolled)).toEqual(shown(usualRolled));
        expect(rng.taken).toBe(usualRng.taken);
        return [read.baseColorName, read.shade];
      });
      const [, before] = coatsBeforeTheChange[kind][`${lp} ${pattern1}`];
      expect([lp, pattern1, markOf(coats)]).toEqual([lp, pattern1, before]);
    }
  });

  it('a family’s lean gives both the same name from the same rolls', () => {
    const genotype = { ...wildType, LP_LeopardComplex: 'LP/LP' };
    const names = new Set();
    for (const familyWhite of [-1, 0, 1]) {
      for (let roll = 0.005; roll < 1; roll += 0.01) {
        const hidden = hiddenPhenotype(genotype, { shadeRng: () => roll, familyWhite });
        expect(hidden.baseColorName).toBe(calculatePhenotype(genotype, null, () => roll, familyWhite).colorName);
        names.add(`${familyWhite} ${roll.toFixed(3)} ${hidden.baseColorName}`);
      }
    }
    expect(names).toContain('0 0.945 Snowcap');
    expect(names).toContain('1 0.945 Fewspot Leopard');
  });

  const leopard = { LP_LeopardComplex: 'LP/lp' };
  const reversed = { LP_LeopardComplex: 'lp/LP' };
  const [grey, brindle, white] = [masks.grey, masks.brindle, masks.white];
  const anyLeopardName = new RegExp(`^(${namesByLpCopies[1].join('|')})$`);
  const flags = { appaloosa: true, hidden: true, grey: false, brindle: false, white: false, roan: false };
  // The plan's table R4, row by row: genes, name, flags (the game's appaloosa flag, then the hidden naming's), rolls.
  it.each([
    ['leopard alone', {}, anyLeopardName, {}, 2],
    ['grey', grey, /Grey$/, { grey: true }, 2],
    ['brindle', brindle, /^Brindle$/, { brindle: true }, 2],
    ['grey and brindle', { ...grey, ...brindle }, /^Brindle$/, { grey: true, brindle: true }, 2],
    ['white', white, /^Dominant White$/, { appaloosa: false, white: true }, 1],
    ['white and brindle', { ...white, ...brindle }, /^Dominant White$/, { appaloosa: false, white: true }, 1],
    ['W20 alone', { W_DominantWhite: 'W20/w' }, anyLeopardName, {}, 2],
    ['tobiano', { TO_Tobiano: 'TO/to' }, anyLeopardName, {}, 2],
    ['sabino', { SB1_Sabino1: 'SB1/n' }, anyLeopardName, {}, 2],
    ['splash', { SW_SplashWhite: 'SW1/n' }, anyLeopardName, {}, 2],
    ['frame', { O_FrameOvero: 'O/n' }, anyLeopardName, {}, 2],
    ['classic roan', { Rn_Roan: 'Rn/rn' }, anyLeopardName, {}, 2],
  ])('leopard genes under %s', (_label, others, name, changed, rolls) => {
    const expected = { ...flags, ...changed };
    const shadeBias = Object.fromEntries(
      [...thirteenNames, ...greyColorNames, 'Brindle', 'Dominant White'].map(color => [color, { light: 1, dark: 1 }]),
    );
    for (const spelling of [leopard, reversed]) {
      const genotype = { ...wildType, ...others, ...spelling };
      const [hiddenRng, gameRng] = [rollsOf([0.5, 0.9]), rollsOf([0.5, 0.9])];
      const hidden = hiddenPhenotype(genotype, { shadeBias, shadeRng: hiddenRng });
      const game = calculatePhenotype(genotype, shadeBias, gameRng);
      expect(game.colorName).toMatch(name);
      expect([hidden.baseColorName, hidden.shade]).toEqual([game.colorName, game.shade]);
      expect([gameRng.taken, hiddenRng.taken]).toEqual([rolls, rolls]);
      expect({
        appaloosa: game.isAppaloosa,
        hidden: hidden.patterns.isAppaloosa,
        grey: game.isGrey,
        brindle: game.isBrindle,
        white: game.isWhite,
        roan: game.isRoan,
      }).toEqual(expected);
      expect([hidden.patterns.isGrey, hidden.patterns.isWhite, hidden.patterns.isBrindle]).toEqual([
        expected.grey,
        expected.white,
        expected.brindle,
      ]);
      expect(hidden.patterns.isRoan).toBe(expected.roan);
    }
  });

  // T2, malformed: written out by hand, everything that is not exactly two alleles.
  const malformed = allele => [
    [allele],
    [`${allele}/`],
    [`/${allele}`],
    [`${allele}/${allele}/${allele.toLowerCase()}`],
    [`${allele} /${allele}`],
    [''],
    [2],
    [null],
    [[allele, allele]],
  ];
  const classicRoan = { Rn_Roan: 'Rn/rn' };

  it.each(malformed('LP'))('a malformed LP gene counts as none in both: %j', pair => {
    for (const coat of baseCoats) {
      for (const others of [{}, classicRoan]) {
        const genotype = Object.freeze(withLeopardGenes(coat, pair, 'PATN1/patn1', others));
        const none = withLeopardGenes(coat, 'lp/lp', 'PATN1/patn1', others);
        const text = JSON.stringify(genotype);
        for (const rolled of [false, true]) {
          const [hiddenRng, noneRng, gameRng] = [0, 1, 2].map(() => (rolled ? rollsOf([0.97, 0.5]) : null));
          const hidden = hiddenPhenotype(genotype, { shadeRng: hiddenRng });
          const hiddenNone = hiddenPhenotype(none, { shadeRng: noneRng });
          const game = calculatePhenotype(genotype, null, gameRng);
          // With no leopard to hide it, a roan shows.
          const roan = others === classicRoan;
          expect([game.isAppaloosa, game.isRoan]).toEqual([false, roan]);
          expect([hidden.patterns.isAppaloosa, hidden.patterns.isRoan]).toEqual([false, roan]);
          expect(hidden.patterns).toEqual(hiddenNone.patterns);
          expect(hidden.baseColorName).toBe(hiddenNone.baseColorName);
          expect(thirteenNames).not.toContain(hidden.baseColorName);
          expect(thirteenNames).not.toContain(game.colorName);
          expect(hiddenRng?.taken).toBe(noneRng?.taken);
        }
        expect(JSON.stringify(genotype)).toBe(text);
      }
    }
  });

  it.each(malformed('PATN1'))('a malformed PATN1 gene is not there in both: %j', pair => {
    for (const coat of baseCoats) {
      for (const [lp, name] of [
        ['LP/lp', 'Blanket'],
        ['LP/LP', 'Snowcap'],
      ]) {
        const genotype = Object.freeze(withLeopardGenes(coat, lp, pair, classicRoan));
        // The middle roll: with PATN1 it gives a Leopard or a Fewspot Leopard.
        const hidden = hiddenPhenotype(genotype, { shadeRng: () => 0.5 });
        const game = calculatePhenotype(genotype, null, () => 0.5);
        expect([hidden.baseColorName, game.colorName]).toEqual([name, name]);
        expect([hidden.patterns.isAppaloosa, hidden.patterns.isRoan]).toEqual([true, false]);
        expect([game.isAppaloosa, game.isRoan]).toEqual([true, false]);
        const [read, gameRead] = [hiddenPhenotype(genotype), calculatePhenotype(genotype)];
        expect([read.baseColorName, read.shade]).toEqual([gameRead.colorName, gameRead.shade]);
      }
    }
  });
});
