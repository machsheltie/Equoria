/**
 * Whether there is white to see on a horse, which is what Whitener brightens (Equoria-crjaj.1,
 * owner ruling Q-DESK-1135 A: "a visible white coat pattern included; a pattern the horse only
 * carries stays secret").
 *
 * The coats are built by the live engine; the names are every name it can give.
 */

import { describe, it, expect } from '@jest/globals';
import { coatColorNames } from '../services/coatColorNames.mjs';
import { leopardPatternNames } from '../services/leopardPattern.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { showsWhite, visibleWhitePattern } from '../services/storedMarkings.mjs';

const plain = {
  E_Extension: 'e/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
const called = colorName => ({
  phenotype: { colorName, faceMarking: 'none' },
  colorGenotype: plain,
});

const whitePatternNames = [
  'Blanket',
  'Dominant White Sabino',
  'Fewspot Leopard',
  'Heavy Snowflake Leopard',
  'Leopard',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Near Leopard',
  'Peacock Leopard',
  'Snowcap',
];
/** White, or partly white, and refused until the owner says otherwise. */
const refusedNames = [
  'Compound Dominant White',
  'Dominant White',
  'Fleabitten Grey',
  'Heavy Frost Roan Varnish',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Varnish Roan',
  'White Grey',
];

describe('a color name that is a white pattern', () => {
  it.each(whitePatternNames)('%s shows white', name => {
    expect(coatColorNames).toContain(name);
    expect(showsWhite(called(name))).toBe(true);
  });

  it.each(refusedNames)('%s does not count', name => {
    expect(coatColorNames).toContain(name);
    expect(showsWhite(called(name))).toBe(false);
  });

  it('is one of these ten, of every name the engine gives', () => {
    expect(coatColorNames.filter(name => showsWhite(called(name))).sort()).toEqual(whitePatternNames);
    // A new leopard name must be put on one side or the other.
    expect(leopardPatternNames.filter(n => ![...whitePatternNames, ...refusedNames].includes(n))).toEqual([]);
  });
});

describe('two horses whose page looks the same get the same answer', () => {
  const choices = {
    LP_LeopardComplex: ['lp/lp', 'LP/lp', 'LP/LP'],
    PATN1_Pattern1: ['patn1/patn1', 'PATN1/patn1'],
    G_Gray: ['g/g', 'G/g'],
    W_DominantWhite: ['w/w', 'W20/w', 'W3/w', 'W22/w'],
    Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
    Prl_Pearl: ['n/n', 'prl/n', 'prl/prl'],
    TO_Tobiano: ['to/to', 'TO/to'],
    O_FrameOvero: ['n/n', 'O/n'],
    SB1_Sabino1: ['n/n', 'SB1/n'],
    SW_SplashWhite: ['n/n', 'SW1/n', 'SW1/SW1'],
    BR1_Brindle1: ['n/n', 'BR1/n'],
  };
  let genotypes = [plain];
  for (const [locus, pairs] of Object.entries(choices)) {
    genotypes = genotypes.flatMap(genes => pairs.map(pair => ({ ...genes, [locus]: pair })));
  }

  it('whatever genes they carry', () => {
    const answers = new Map();
    for (const colorGenotype of genotypes) {
      for (const roll of [0.05, 0.4, 0.75, 0.98]) {
        for (const faceMarking of ['none', 'star']) {
          const phenotype = { ...calculatePhenotype(colorGenotype, null, () => roll), faceMarking };
          const horse = { phenotype, colorGenotype };
          const page = [phenotype.colorName, phenotype.shade, visibleWhitePattern(horse), faceMarking].join('|');
          answers.set(page, (answers.get(page) ?? new Set()).add(showsWhite(horse)));
        }
      }
    }
    expect([...answers].filter(([, given]) => given.size > 1)).toEqual([]);
    const blanket = [...answers.keys()].filter(page => page.startsWith('Blanket|'));
    expect(blanket.length).toBeGreaterThan(0);
  });
});
