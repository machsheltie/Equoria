/**
 * How a new leopard-spotted horse gets its pattern (Equoria-2shnm, owner ruling Q-DESK-1252):
 * only patterns that fit what its parents (or its breed) passed on, leaning toward its family's
 * amount of white, with differing siblings and room for a surprise. Old contract: the name came
 * from a hash of all the horse's genes, so horses with the same genes always looked the same.
 *
 * Drives the real color engine with seeded rolls, so every run checks the same sample. The bounds
 * are four standard deviations of a share of `rolls` horses.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const rolls = 20000;
const bound = percent => 4 * Math.sqrt((percent * (100 - percent)) / rolls);

const scattered = [
  'Varnish Roan',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
const wildType = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  G_Gray: 'g/g',
  W_DominantWhite: 'w/w',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
};
const horseGenes = (lp, pattern1 = 'patn1/patn1', others = {}) => ({
  ...wildType,
  LP_LeopardComplex: lp,
  PATN1_Pattern1: pattern1,
  ...others,
});
/** A parent row as the database gives it. */
const parent = (colorName, lp, pattern1, phenotype = {}) =>
  Object.freeze({
    colorGenotype: Object.freeze(horseGenes(lp, pattern1)),
    phenotype: Object.freeze({ colorName, ...phenotype }),
  });

function namesOf(genotype, parents, seed = 20281452) {
  const rng = seededRng(seed);
  const names = new Map();
  for (let i = 0; i < rolls; i++) {
    const { colorName } = calculateBreedPhenotype(genotype, null, rng, parents);
    names.set(colorName, (names.get(colorName) ?? 0) + 1);
  }
  return names;
}
const share = (names, wanted) => (wanted.reduce((sum, name) => sum + (names.get(name) ?? 0), 0) / rolls) * 100;

/** genes, blanket-sized white, much white, and the shares of little, some and much white */
const rows = [
  ['one copy', horseGenes('LP/lp'), 'Blanket', 'Leopard', [35, 60, 5]],
  ['one copy with PATN1', horseGenes('LP/lp', 'PATN1/patn1'), 'Blanket', 'Leopard', [5, 15, 80]],
  ['one copy with two PATN1', horseGenes('LP/lp', 'PATN1/PATN1'), 'Blanket', 'Leopard', [5, 15, 80]],
  ['two copies', horseGenes('LP/LP'), 'Snowcap', 'Fewspot Leopard', [25, 70, 5]],
  ['two copies with PATN1', horseGenes('LP/LP', 'PATN1/patn1'), 'Snowcap', 'Fewspot Leopard', [5, 15, 80]],
  ['two copies with two PATN1', horseGenes('LP/LP', 'PATN1/PATN1'), 'Snowcap', 'Fewspot Leopard', [5, 15, 80]],
];

describe('a new leopard horse gets a pattern that fits its genes', () => {
  it.each(rows)('%s: every fitting name, no other, at the usual shares', (_label, genotype, some, much, usual) => {
    const names = namesOf(genotype);
    expect([...names.keys()].sort()).toEqual([...scattered, some, much].sort());
    const [littleShare, someShare, muchShare] = usual;
    for (const [wanted, percent] of [
      [scattered, littleShare],
      [['Varnish Roan'], littleShare / 2],
      ...scattered.slice(1).map(name => [[name], littleShare / 12]),
      [[some], someShare],
      [[much], muchShare],
    ]) {
      expect([wanted, Math.abs(share(names, wanted) - percent) < bound(percent)]).toEqual([wanted, true]);
    }
  });

  it('a horse without the leopard gene never gets one, whatever its parents show or carry', () => {
    const family = { sire: parent('Fewspot Leopard', 'LP/lp'), dam: parent('Leopard', 'LP/lp') };
    const names = namesOf(horseGenes('lp/lp', 'PATN1/PATN1'), family);
    expect([...names.keys()]).toEqual(['Standard Bay']);
  });

  it('horses with the same genes can differ, and the same rolls give the same horse', () => {
    const genotype = horseGenes('LP/lp', 'PATN1/patn1');
    const born = roll => calculateBreedPhenotype(genotype, null, () => roll).colorName;
    expect(new Set([0.01, 0.1, 0.5].map(born)).size).toBe(3);
    expect(born(0.5)).toBe(born(0.5));
  });

  it('no other gene moves the pattern', () => {
    for (const roll of [0, 0.03, 0.2, 0.5, 0.97, 0.999999]) {
      const born = others =>
        calculateBreedPhenotype(horseGenes('LP/LP', undefined, others), null, () => roll).colorName;
      expect(born({ E_Extension: 'e/e' })).toBe(born({}));
      expect(born({ Cr_Cream: 'Cr/n', TO_Tobiano: 'TO/to' })).toBe(born({}));
    }
  });

  it('a white, grey or brindle coat still hides the pattern', () => {
    const born = others => calculateBreedPhenotype(horseGenes('LP/lp', undefined, others), null, () => 0.5);
    expect(born({ W_DominantWhite: 'W5/w' }).colorName).toMatch(/^Dominant White/);
    expect(born({ G_Gray: 'G/g' }).colorName).toMatch(/Grey$/);
    expect(born({ BR1_Brindle1: 'BR1/n' }).colorName).toBe('Brindle');
  });
});

describe('a foal leans toward its family’s amount of white', () => {
  const muchWhite = { sire: parent('Leopard', 'LP/lp'), dam: parent('Fewspot Leopard', 'LP/LP') };
  const littleWhite = {
    sire: parent('Varnish Roan', 'LP/lp', 'PATN1/patn1'),
    dam: parent('Light Frost Roan Varnish', 'LP/LP', 'PATN1/patn1'),
  };

  it.each(rows)('%s: more white from a white family, less from a dark one, and every surprise stays', (...row) => {
    const [, genotype, some, much, [little, , usualMuch]] = row;
    const [fromMuch, fromLittle] = [namesOf(genotype, muchWhite), namesOf(genotype, littleWhite)];
    expect(share(fromMuch, [much]) - usualMuch).toBeGreaterThan(bound(usualMuch));
    expect(share(fromMuch, scattered)).toBeLessThan(little - bound(little));
    expect(share(fromLittle, [much])).toBeLessThan(usualMuch - bound(usualMuch));
    expect(share(fromLittle, scattered) - little).toBeGreaterThan(bound(little));
    // A little only: ten in a hundred at most, and the usual limits still hold.
    for (const names of [fromMuch, fromLittle]) {
      expect([...names.keys()].sort()).toEqual([...scattered, some, much].sort());
      expect(Math.abs(share(names, [much]) - usualMuch)).toBeLessThan(10 + bound(usualMuch));
    }
  });

  it('white that the genes already explain is not counted again', () => {
    const lean = (name, lp, pattern1) => {
      const family = { sire: parent(name, lp, pattern1), dam: parent(name, lp, pattern1) };
      return calculateBreedPhenotype(horseGenes('LP/lp'), null, () => 0.5, family).familyWhite;
    };
    expect(lean('Leopard', 'LP/lp', 'PATN1/patn1')).toBeGreaterThan(0);
    expect(lean('Leopard', 'LP/lp', 'PATN1/patn1')).toBeLessThan(lean('Leopard', 'LP/lp', 'patn1/patn1') / 2);
    expect(lean('Blanket', 'LP/lp', 'PATN1/patn1')).toBeLessThan(0);
    expect(lean('Blanket', 'LP/lp', 'patn1/patn1')).toBeGreaterThan(0);
  });

  it('the lean passes through a foal that shows no spots to its own foals', () => {
    const plain = horseGenes('lp/lp');
    const solidFoal = calculateBreedPhenotype(plain, null, () => 0.5, muchWhite);
    expect(solidFoal.colorName).toBe('Standard Bay');
    const mate = { colorGenotype: horseGenes('LP/LP'), phenotype: { colorName: 'Dapple Grey' } };
    const grandfoals = { sire: { colorGenotype: plain, phenotype: solidFoal }, dam: mate };
    const lean = calculateBreedPhenotype(horseGenes('LP/lp'), null, () => 0.5, grandfoals).familyWhite;
    expect(lean).toBeCloseTo(solidFoal.familyWhite / 2, 10);
    expect(lean).toBeGreaterThan(0);
  });

  it('a family that says nothing, or no parents, changes nothing and stores nothing', () => {
    const genotype = horseGenes('LP/lp');
    const plainParent = parent('Standard Bay', 'lp/lp');
    const alone = calculateBreedPhenotype(genotype, null, () => 0.5);
    expect(Object.keys(alone)).not.toContain('familyWhite');
    for (const parents of [null, {}, { sire: null, dam: plainParent }, { sire: plainParent, dam: plainParent }]) {
      expect(calculateBreedPhenotype(genotype, null, () => 0.5, parents)).toEqual(alone);
    }
  });
});

describe('horses that are here already', () => {
  // The names the game gave these genes before the ruling, read back without a roll.
  it.each([
    ['LP/lp', 'patn1/patn1', 'Fewspot Leopard'],
    ['LP/LP', 'patn1/patn1', 'Fewspot Leopard'],
    ['LP/lp', 'PATN1/patn1', 'Moderate Frost Roan Varnish'],
    ['LP/LP', 'PATN1/PATN1', 'Heavy Snowflake Leopard'],
  ])('%s %s reads back as before', (lp, pattern1, name) => {
    expect(calculatePhenotype(horseGenes(lp, pattern1)).colorName).toBe(name);
  });

  it('a horse with a name its genes no longer give passes on its genes, not its name', () => {
    const oldSnowcap = parent('Snowcap', 'LP/lp');
    const plainMare = parent('Standard Bay', 'lp/lp');
    const rng = seededRng(20281453);
    const names = new Set();
    for (let i = 0; i < 4000; i++) {
      const genotype = inheritColorGenotype(oldSnowcap.colorGenotype, plainMare.colorGenotype, null, rng);
      const parents = { sire: oldSnowcap, dam: plainMare };
      names.add(calculateBreedPhenotype(genotype, null, rng, parents).colorName);
    }
    expect(names).toEqual(
      new Set(['Standard Bay', 'Nonfading Black', 'Standard Chestnut', 'Blanket', 'Leopard', ...scattered]),
    );
  });
});
