/**
 * The words the horse page adds to a coat's color for a white pattern that can be seen
 * on it (Equoria-mxjkz). Owner ruling Q-DESK-1088 A (2026-12-23): "the horse page adds a
 * white pattern to the color name when it shows on the coat, for example Chestnut Sabino.
 * Carried but unseen patterns stay a vet secret."
 *
 * Every coat is built by the live engine (calculatePhenotype); only the face marking,
 * which breed odds roll, is given.
 */

import { describe, it, expect } from '@jest/globals';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { visibleWhitePattern } from '../services/storedMarkings.mjs';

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
const tobiano = { TO_Tobiano: 'TO/to' };
const frame = { O_FrameOvero: 'O/n' };
const sabino = { SB1_Sabino1: 'SB1/n' };
const splash = { SW_SplashWhite: 'SW1/n' };
const splashTwice = { SW_SplashWhite: 'SW1/SW1' };
const allFour = { ...tobiano, ...frame, ...sabino, ...splash };

function horse(genes, faceMarking = 'none', rng = null) {
  const colorGenotype = { ...plain, ...genes };
  return {
    colorGenotype,
    phenotype: { ...calculatePhenotype(colorGenotype, null, rng), faceMarking },
  };
}

/**
 * The live engine's coat of that name: grey and leopard names are rolled, so 400 tries take 400 evenly spaced rolls
 * (Equoria-yew2m: 97 rolls were enough while a leopard name went by the genotype).
 */
function horseNamed(colorName, genes, faceMarking) {
  for (let i = 0; i < 400; i += 1) {
    const made = horse({ ...genes, unrelated: `${i}` }, faceMarking, () => i / 400);
    if (made.phenotype.colorName === colorName) {
      return made;
    }
  }
  throw new Error(`no coat came out as ${colorName}`);
}

describe('the words', () => {
  it.each([
    ['Tobiano', tobiano, 'none'],
    ['Tobiano', { TO_Tobiano: 'TO/TO' }, 'none'],
    ['Sabino', sabino, 'none'],
    ['Sabino', { SB1_Sabino1: 'SB1/SB1' }, 'none'],
    ['Splash White', splashTwice, 'none'],
    ['Sabino Splash', { ...sabino, ...splashTwice }, 'none'],
    ['Sabino', { ...sabino, ...frame }, 'blaze'],
    ['Sabino', { ...sabino, ...splash }, 'blaze'],
    ['Tovero', { ...tobiano, ...sabino }, 'none'],
    ['Tovero', { ...tobiano, ...splashTwice }, 'none'],
    ['Tovero', { ...tobiano, ...sabino, ...splashTwice }, 'blaze'],
    ['Tovero', { ...tobiano, ...sabino, ...frame }, 'blaze'],
    ['Tobiano', { ...tobiano, ...frame }, 'blaze'],
    ['Tobiano', { ...tobiano, ...splash }, 'blaze'],
    ['Tobiano', { ...tobiano, ...frame, ...splash }, 'blaze'],
  ])('%s: %j with face %s', (words, genes, face) => {
    expect(visibleWhitePattern(horse(genes, face))).toBe(words);
  });

  it('are nothing for a horse without a pattern, blaze or not', () => {
    expect(visibleWhitePattern(horse({}, 'none'))).toBeNull();
    expect(visibleWhitePattern(horse({}, 'blaze'))).toBeNull();
  });
});

describe('a carried pattern that does not show', () => {
  // A blaze is rolled apart from these genes, so naming one beside it would give it away.
  const faces = ['none', 'star', 'strip', 'snip', 'blaze', undefined, null];

  it.each(faces)('frame is never named, face %s', face => {
    expect(visibleWhitePattern(horse(frame, face))).toBeNull();
  });

  it.each(faces)('one splash gene is never named, face %s', face => {
    expect(visibleWhitePattern(horse(splash, face))).toBeNull();
    expect(visibleWhitePattern(horse({ ...frame, ...splash }, face))).toBeNull();
  });

  const bases = [
    ['a plain coat', {}],
    ['a tobiano', tobiano],
    ['a sabino', sabino],
  ];
  const silentGenes = [
    ['frame', frame],
    ['one splash gene', splash],
  ];
  it.each(
    bases.flatMap(([base, genes]) =>
      silentGenes.flatMap(([silent, extra]) => faces.map(face => [base, silent, face, genes, extra])),
    ),
  )('%s reads the same with %s, face %s', (_base, _silent, face, genes, extra) => {
    expect(visibleWhitePattern(horse({ ...genes, ...extra }, face))).toBe(visibleWhitePattern(horse(genes, face)));
  });

  it.each(['SW1/SW1', 'SW1/SW2', 'SW3/SW3'])('two splash genes (%s) always show', pair => {
    expect(visibleWhitePattern(horse({ SW_SplashWhite: pair }, 'none'))).toBe('Splash White');
    expect(visibleWhitePattern(horse(splashTwice, 'star'))).toBe('Splash White');
  });

  it.each(['W20/w', 'W20/W20'])('W20 (%s) is only in the vet report', pair => {
    expect(visibleWhitePattern(horse({ W_DominantWhite: pair }, 'blaze'))).toBeNull();
  });
});

describe('a coat too pale to show a pattern names none, whatever it carries', () => {
  const grey = { G_Gray: 'G/g' };
  const leopard = { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' };
  const fewspot = { LP_LeopardComplex: 'LP/LP' };

  it.each(['W5/w', 'W3/w', 'W5/W22'])('a white horse (%s)', pair => {
    const made = horse({ ...allFour, W_DominantWhite: pair }, 'blaze');
    expect(made.phenotype.isWhite).toBe(true);
    expect(visibleWhitePattern(made)).toBeNull();
    // Even if its record held the flags.
    const flagged = { hasTobiano: true, hasFrameOvero: true, hasSabino: true, hasSplash: true };
    expect(visibleWhitePattern({ ...made, phenotype: { ...made.phenotype, ...flagged } })).toBeNull();
  });

  it.each([
    ['White Grey', grey],
    ['Fleabitten Grey', grey],
    ['Leopard', leopard],
    ['Near Leopard', leopard],
    ['Peacock Leopard', leopard],
    ['Light Snowflake Leopard', leopard],
    ['Moderate Snowflake Leopard', leopard],
    ['Heavy Snowflake Leopard', leopard],
    ['Fewspot Leopard', fewspot],
  ])('%s', (name, genes) => {
    expect(visibleWhitePattern(horseNamed(name, { ...allFour, ...genes }, 'blaze'))).toBeNull();
  });

  it.each([
    ['two creams', { Cr_Cream: 'Cr/Cr' }],
    ['cream and pearl', { Cr_Cream: 'Cr/n', Prl_Pearl: 'prl/n' }],
  ])('%s', (_label, genes) => {
    expect(visibleWhitePattern(horse({ ...allFour, ...genes }, 'blaze'))).toBeNull();
  });

  it.each([
    ['Dapple Grey', grey],
    ['Light Dapple Grey', grey],
    ['Steel Grey', grey],
    ['Rose Grey', grey],
    ['Blanket', leopard],
    ['Light Frost Roan Varnish', leopard],
    ['Moderate Frost Roan Varnish', leopard],
    ['Heavy Frost Roan Varnish', leopard],
    ['Snowcap', fewspot],
    ['Varnish Roan', fewspot],
    ['Brindle', { BR1_Brindle1: 'BR1/n' }],
  ])('%s has color enough, and is named', (name, genes) => {
    expect(visibleWhitePattern(horseNamed(name, { ...sabino, ...genes }, 'none'))).toBe('Sabino');
  });

  it.each([
    ['one cream', { Cr_Cream: 'Cr/n' }],
    ['two pearls', { Prl_Pearl: 'prl/prl' }],
    ['roan', { Rn_Roan: 'Rn/rn' }],
  ])('%s has color enough, and is named', (_label, genes) => {
    expect(visibleWhitePattern(horse({ ...sabino, ...genes }))).toBe('Sabino');
  });
});

describe('an unknown coat stays silent', () => {
  const { phenotype, colorGenotype } = horse(allFour, 'blaze');

  it.each([
    ['no coat', { phenotype: null, colorGenotype }],
    ['no genes', { phenotype, colorGenotype: null }],
    ['empty genes', { phenotype, colorGenotype: {} }],
    ['an empty coat', { phenotype: {}, colorGenotype }],
    ['a coat that is a list', { phenotype: [phenotype], colorGenotype }],
    ['genes that are a list', { phenotype, colorGenotype: [colorGenotype] }],
    ['a coat that is text', { phenotype: 'Bay', colorGenotype }],
    ['genes that are text', { phenotype, colorGenotype: 'TO/to' }],
    ['a row with neither', {}],
    ['no row', null],
    ['nothing', undefined],
  ])('%s', (_label, row) => {
    expect(visibleWhitePattern(row)).toBeNull();
  });

  it('takes odd genes without failing', () => {
    const odd = { ...colorGenotype, SW_SplashWhite: 7, Cr_Cream: ['Cr'], Prl_Pearl: {} };
    expect(visibleWhitePattern({ phenotype: { ...phenotype, faceMarking: 'star' }, colorGenotype: odd })).toBe(
      'Tovero',
    );
  });
});
