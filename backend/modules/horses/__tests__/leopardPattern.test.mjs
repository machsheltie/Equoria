/**
 * How a new leopard-spotted horse gets its pattern (Equoria-2shnm, owner ruling Q-DESK-1252):
 * only patterns that fit what its parents (or its breed) passed on, leaning toward its family's
 * amount of white, with differing siblings and room for a surprise. Old contract: the name came
 * from a hash of all the horse's genes, so horses with the same genes always looked the same.
 *
 * Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 under Stacey's directive of that day (enforce the
 * approved matrix in naming); both authorise the changed checks below. Old contract: names read back without a roll came
 * from two PATN1 lists, a parent without a family record gave a lean, a neutral family stored nothing, and two copies
 * without PATN1 gave 25, 70 and 5 in 100. New: every name fits the copies of LP, only a recorded parent gives a lean, a
 * neutral leopard horse stores 0, and the shares follow PATN1 alone (35, 60 and 5 without it).
 *
 * Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30: Near Leopard and Peacock Leopard for new horses only, where their
 * genes allow it), with the build card Codex approved that day; both authorise the changed checks below. Old contract:
 * eleven names, and all of the last share of one copy is Leopard. New: thirteen; Leopard, Near Leopard and Peacock Leopard
 * divide that share, together they still have all of it, and a repair of a horse that is here already never gives a new one.
 *
 * Drives the real color engine with seeded rolls, so every run checks the same sample. The bounds
 * are four standard deviations of a share of `rolls` horses.
 */
import { describe, it, expect } from '@jest/globals';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { legacyGenotypeFingerprint } from '../services/appearanceGenomeRecord.mjs';
import * as leopardPattern from '../services/leopardPattern.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { coatsBeforeTheChange } from './leopardCoatsBeforeTheChange.mjs';
import {
  baseCoats,
  copiesIn,
  leopardGroup,
  thirteenNames,
  madeUpShades,
  markOf,
  masks,
  namesByLpCopies,
  otherShades,
  scatteredNames as scattered,
  spellings,
  withLeopardGenes,
} from './leopardSpellings.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const { drawLeopardName, familyWhiteOf, keepsStoredCoat, leopardGenes, leopardNameShares, leopardPatternNames } =
  leopardPattern;
const rolls = 20000;
const bound = percent => 4 * Math.sqrt((percent * (100 - percent)) / rolls);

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
/** The family record of a horse drawn by the new rule. */
const family = familyWhite => ({ leopardFamily: { version: 1, familyWhite } });
/** A parent row as the database gives it; an old parent has no family record. */
const oldParent = (colorName, lp, pattern1, phenotype = {}) =>
  Object.freeze({
    colorGenotype: Object.freeze(horseGenes(lp, pattern1)),
    phenotype: Object.freeze({ colorName, ...phenotype }),
  });
const parent = (colorName, lp, pattern1) => oldParent(colorName, lp, pattern1, family(0));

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
const [oneCopyMuch, twoCopyMuch] = [leopardGroup, ['Fewspot Leopard']];
const rows = [
  ['one copy', horseGenes('LP/lp'), 'Blanket', oneCopyMuch, [35, 60, 5]],
  ['one copy with PATN1', horseGenes('LP/lp', 'PATN1/patn1'), 'Blanket', oneCopyMuch, [5, 15, 80]],
  ['one copy with two PATN1', horseGenes('LP/lp', 'PATN1/PATN1'), 'Blanket', oneCopyMuch, [5, 15, 80]],
  ['two copies', horseGenes('LP/LP'), 'Snowcap', twoCopyMuch, [35, 60, 5]],
  ['two copies with PATN1', horseGenes('LP/LP', 'PATN1/patn1'), 'Snowcap', twoCopyMuch, [5, 15, 80]],
  ['two copies with two PATN1', horseGenes('LP/LP', 'PATN1/PATN1'), 'Snowcap', twoCopyMuch, [5, 15, 80]],
];

describe('a new leopard horse gets a pattern that fits its genes', () => {
  it.each(rows)('%s: every fitting name, no other, at the usual shares', (_label, genotype, some, much, usual) => {
    const names = namesOf(genotype);
    expect([...names.keys()].sort()).toEqual([...scattered, some, ...much].sort());
    const [littleShare, someShare, muchShare] = usual;
    for (const [wanted, percent] of [
      [scattered, littleShare],
      [['Varnish Roan'], littleShare / 2],
      ...scattered.slice(1).map(name => [[name], littleShare / 12]),
      [[some], someShare],
      [much, muchShare],
      ...(much === leopardGroup
        ? [
            [['Leopard'], muchShare * 0.7],
            [['Near Leopard'], muchShare * 0.25],
            [['Peacock Leopard'], muchShare * 0.05],
          ]
        : []),
    ]) {
      expect([wanted, Math.abs(share(names, wanted) - percent) < bound(percent)]).toEqual([wanted, true]);
    }
  });

  it('a horse without the leopard gene never gets one, whatever its parents show or carry', () => {
    const parents = { sire: parent('Fewspot Leopard', 'LP/lp'), dam: parent('Leopard', 'LP/lp') };
    const names = namesOf(horseGenes('lp/lp', 'PATN1/PATN1'), parents);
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
    expect(share(fromMuch, much) - usualMuch).toBeGreaterThan(bound(usualMuch));
    expect(share(fromMuch, scattered)).toBeLessThan(little - bound(little));
    expect(share(fromLittle, much)).toBeLessThan(usualMuch - bound(usualMuch));
    expect(share(fromLittle, scattered) - little).toBeGreaterThan(bound(little));
    // A little only: ten in a hundred at most, and the usual limits still hold.
    for (const names of [fromMuch, fromLittle]) {
      expect([...names.keys()].sort()).toEqual([...scattered, some, ...much].sort());
      expect(Math.abs(share(names, much) - usualMuch)).toBeLessThan(10 + bound(usualMuch));
    }
  });

  it('white that the genes already explain is not counted again', () => {
    const lean = (name, lp, pattern1) => {
      const parents = { sire: parent(name, lp, pattern1), dam: parent(name, lp, pattern1) };
      return calculateBreedPhenotype(horseGenes('LP/lp'), null, () => 0.5, parents).leopardFamily.familyWhite;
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
    const lean = calculateBreedPhenotype(horseGenes('LP/lp'), null, () => 0.5, grandfoals).leopardFamily.familyWhite;
    expect(lean).toBeCloseTo(solidFoal.leopardFamily.familyWhite / 2, 10);
    expect(lean).toBeGreaterThan(0);
  });

  it('a family that says nothing, or no parents, leans neither way, and only a leopard horse stores that', () => {
    const genotype = horseGenes('LP/lp');
    const plainParent = oldParent('Standard Bay', 'lp/lp');
    const alone = calculateBreedPhenotype(genotype, null, () => 0.5);
    expect(alone.leopardFamily).toEqual({ version: 1, familyWhite: 0 });
    for (const parents of [null, {}, { sire: null, dam: plainParent }, { sire: plainParent, dam: plainParent }]) {
      expect(calculateBreedPhenotype(genotype, null, () => 0.5, parents)).toEqual(alone);
    }
    // No spots, or spots hidden under another coat: nothing to tell its foals.
    for (const others of [{ LP_LeopardComplex: 'lp/lp' }, ...Object.values(masks)]) {
      const coat = calculateBreedPhenotype({ ...genotype, ...others }, null, () => 0.5);
      expect(coat).not.toHaveProperty('leopardFamily');
    }
    // A name worked out without a roll is never a family's draw.
    expect(calculateBreedPhenotype(genotype, null, null, muchWhite)).not.toHaveProperty('leopardFamily');
    expect(calculatePhenotype(genotype, null, () => 0.5)).not.toHaveProperty('leopardFamily');
  });

  it('two neutral Snowcaps without PATN1 lean 0.3', () => {
    const snowcap = parent('Snowcap', 'LP/LP');
    expect(familyWhiteOf({ sire: snowcap, dam: snowcap })).toBeCloseTo(0.3, 10);
    expect(familyWhiteOf({ sire: snowcap, dam: null })).toBeCloseTo(0.15, 10);
  });

  it.each([
    ['solid', { LP_LeopardComplex: 'lp/lp' }],
    ['solid, carrying PATN1 unseen', { LP_LeopardComplex: 'lp/lp', PATN1_Pattern1: 'PATN1/PATN1' }],
    ['grey', masks.grey],
    ['brindle', masks.brindle],
    ['white', masks.white],
  ])('a %s generation keeps the family’s lean and passes it on whole', (_label, others) => {
    const hidden = { ...horseGenes('LP/LP'), ...others };
    const first = calculateBreedPhenotype(hidden, null, () => 0.5, muchWhite);
    expect(thirteenNames).not.toContain(first.colorName);
    const lean = familyWhiteOf(muchWhite);
    expect(lean).toBeGreaterThan(0.5);
    expect(first.leopardFamily).toEqual({ version: 1, familyWhite: lean });
    const row = { colorGenotype: hidden, phenotype: first };
    expect(familyWhiteOf({ sire: row, dam: row })).toBe(lean);
    const second = calculateBreedPhenotype(hidden, null, () => 0.5, { sire: row, dam: row });
    expect(second.leopardFamily).toEqual({ version: 1, familyWhite: lean });
  });
});

describe('horses that are here already', () => {
  // Equoria-yew2m. Old contract: these genes read back the name the old lists gave. New: a name that fits them.
  it.each([
    ['LP/lp', 'patn1/patn1', 1],
    ['LP/LP', 'patn1/patn1', 2],
    ['LP/lp', 'PATN1/patn1', 1],
    ['LP/LP', 'PATN1/PATN1', 2],
  ])('%s %s reads back a name that fits, the same one each time', (lp, pattern1, copies) => {
    const { colorName } = calculatePhenotype(horseGenes(lp, pattern1));
    expect(namesByLpCopies[copies]).toContain(colorName);
    expect(calculatePhenotype(horseGenes(lp, pattern1)).colorName).toBe(colorName);
  });

  it('an old horse gives its foals no lean, whether its name fits its genes or not', () => {
    for (const name of thirteenNames) {
      for (const lp of ['LP/lp', 'LP/LP', 'lp/LP']) {
        for (const pattern1 of ['patn1/patn1', 'PATN1/patn1']) {
          const old = oldParent(name, lp, pattern1);
          expect([name, lp, familyWhiteOf({ sire: old, dam: old })]).toEqual([name, lp, 0]);
        }
      }
    }
    // The branch’s own first form of the record never reached a stored horse and is not read.
    const loose = oldParent('Leopard', 'LP/lp', 'patn1/patn1', { familyWhite: 1 });
    expect(familyWhiteOf({ sire: loose, dam: loose })).toBe(0);
  });

  it.each([
    null,
    0.5,
    [1, 0.5],
    {},
    { familyWhite: 0.5 },
    { version: 2, familyWhite: 0.5 },
    { version: '1', familyWhite: 0.5 },
    { version: 1 },
    { version: 1, familyWhite: '0.5' },
    { version: 1, familyWhite: null },
    { version: 1, familyWhite: NaN },
    { version: 1, familyWhite: Infinity },
  ])('a damaged record or one of another version counts as none: %j', leopardFamily => {
    const horse = oldParent('Leopard', 'LP/lp', 'patn1/patn1', { leopardFamily });
    expect(familyWhiteOf({ sire: horse, dam: horse })).toBe(0);
  });

  it('a recorded horse whose name does not fit its genes passes on only its parents’ lean', () => {
    const wrong = oldParent('Snowcap', 'LP/lp', 'patn1/patn1', family(0.4));
    expect(familyWhiteOf({ sire: wrong, dam: wrong })).toBe(0.4);
    const right = oldParent('Blanket', 'LP/lp', 'patn1/patn1', family(0.4));
    expect(familyWhiteOf({ sire: right, dam: right })).toBeCloseTo(0.5, 10); // half of 0.4, and 0.3 of its own
  });

  it('a horse with a name its genes no longer give passes on its genes, not its name', () => {
    const oldSnowcap = oldParent('Snowcap', 'LP/lp');
    const plainMare = oldParent('Standard Bay', 'lp/lp');
    const rng = seededRng(20281453);
    const names = new Set();
    for (let i = 0; i < 4000; i++) {
      const genotype = inheritColorGenotype(oldSnowcap.colorGenotype, plainMare.colorGenotype, null, rng);
      const parents = { sire: oldSnowcap, dam: plainMare };
      names.add(calculateBreedPhenotype(genotype, null, rng, parents).colorName);
    }
    expect(names).toEqual(
      new Set(['Standard Bay', 'Nonfading Black', 'Standard Chestnut', 'Blanket', ...leopardGroup, ...scattered]),
    );
  });
});

describe('one reader of the leopard genes', () => {
  it.each([
    ['LP/lp', 1],
    ['lp/LP', 1],
    ['LP/LP', 2],
    ['lp/lp', 0],
    ['LP', 0],
    ['LP/', 0],
    ['/LP', 0],
    ['LP/LP/lp', 0],
    ['LP /LP', 0],
    ['', 0],
    [7, 0],
    [['LP', 'LP'], 0],
    [null, 0],
    [undefined, 0],
  ])('%j is %i copies of LP', (pair, copies) => {
    expect(leopardGenes({ LP_LeopardComplex: pair }).lpCopies).toBe(copies);
    expect(keepsStoredCoat({ colorName: 'Standard Bay' }, { LP_LeopardComplex: pair })).toBe(copies > 0);
  });

  it.each([
    ['PATN1/patn1', true],
    ['patn1/PATN1', true],
    ['PATN1/PATN1', true],
    ['patn1/patn1', false],
    ['PATN1', false],
    ['PATN1/', false],
    ['PATN1/PATN1/patn1', false],
    [undefined, false],
  ])('%j gives PATN1: %s', (pair, present) => {
    expect(leopardGenes({ LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: pair }).hasPattern1).toBe(present);
  });

  it('a stored leopard name keeps its coat with any genes', () => {
    for (const colorName of thirteenNames) {
      for (const genotype of [horseGenes('lp/lp'), {}, null]) {
        expect(keepsStoredCoat({ colorName }, genotype)).toBe(true);
      }
    }
    expect(keepsStoredCoat({ colorName: 'Standard Bay' }, horseGenes('lp/lp'))).toBe(false);
    expect(keepsStoredCoat(null, null)).toBe(false);
  });

  it('there are thirteen names', () => {
    expect([...leopardPatternNames].sort()).toEqual([...thirteenNames].sort());
  });
});

describe('the whole range of a roll', () => {
  const usual = { true: [5, 15, 80], false: [35, 60, 5] };

  it.each([1, 2])('%i copies: every name has its own range, and no roll gives another copy’s name', lpCopies => {
    const [some, much] = lpCopies === 1 ? ['Blanket', leopardGroup] : ['Snowcap', ['Fewspot Leopard']];
    for (const hasPattern1 of [false, true]) {
      const genes = { lpCopies, hasPattern1 };
      for (const lean of [-1, 0, 1]) {
        const shares = leopardNameShares(genes, lean);
        expect(shares.map(([name]) => name).sort()).toEqual([...namesByLpCopies[lpCopies]].sort());
        let start = 0;
        for (const [name, share] of shares) {
          const edge = 1e-6;
          expect(drawLeopardName(genes, lean, () => (start + edge) / 100)).toBe(name);
          expect(drawLeopardName(genes, lean, () => (start + share - edge) / 100)).toBe(name);
          start += share;
        }
        expect(start).toBeCloseTo(100, 9);
        for (const roll of [0, 0.999999, 1 - 2 ** -53]) {
          expect(namesByLpCopies[lpCopies]).toContain(drawLeopardName(genes, lean, () => roll));
        }
        const of = names => shares.filter(([name]) => names.includes(name)).reduce((sum, [, share]) => sum + share, 0);
        const moved = [of(scattered), of([some]), of(much)].map((share, i) => share - usual[hasPattern1][i]);
        expect(Math.max(...moved.map(Math.abs))).toBeLessThanOrEqual(10 + 1e-9);
        if (lean === 0) {
          moved.forEach(change => expect(change).toBeCloseTo(0, 9));
        }
      }
    }
  });
});

describe('Near Leopard and Peacock Leopard divide the share Leopard had alone (Equoria-2kyao, Q-DESK-1284 A)', () => {
  // Shares of little, some and much white before the two names, by the family's lean: written out, not read from the game.
  const before = {
    false: { '-1': [45, 52.5, 2.5], 0: [35, 60, 5], 1: [25, 60, 15] },
    true: { '-1': [12.5, 17.5, 70], 0: [5, 15, 80], 1: [2.5, 10, 87.5] },
  };
  const cases = [1, 2].flatMap(lpCopies =>
    [false, true].flatMap(hasPattern1 => [-1, 0, 1].map(lean => [lpCopies, hasPattern1, lean])),
  );
  /** The name a roll gave before, and how far (0 to 1) into the most white it fell. */
  function nameBefore([lpCopies, hasPattern1, lean], roll) {
    const [little, some, much] = before[hasPattern1][lean];
    const place = roll * 100;
    if (place < little) {
      const twelfth = Math.floor((place / little) * 12);
      return [scattered[Math.max(0, twelfth - 5)], null];
    }
    if (place < little + some) {
      return [lpCopies === 1 ? 'Blanket' : 'Snowcap', null];
    }
    return [lpCopies === 1 ? 'Leopard' : 'Fewspot Leopard', (place - little - some) / much];
  }
  const dividedName = into => (into < 0.7 ? 'Leopard' : into < 0.95 ? 'Near Leopard' : 'Peacock Leopard');
  const rollList = Array.from({ length: 4000 }, (_, i) => (i + 0.37) / 4000);

  it.each(cases)('%i copies, PATN1 %s, lean %i: the shares', (lpCopies, hasPattern1, lean) => {
    const shares = Object.fromEntries(leopardNameShares({ lpCopies, hasPattern1 }, lean));
    const [little, some, much] = before[hasPattern1][lean];
    const wanted = {
      ...Object.fromEntries(scattered.map((name, i) => [name, little / (i === 0 ? 2 : 12)])),
      ...(lpCopies === 1
        ? { Blanket: some, Leopard: much * 0.7, 'Near Leopard': much * 0.25, 'Peacock Leopard': much * 0.05 }
        : { Snowcap: some, 'Fewspot Leopard': much }),
    };
    expect(Object.keys(shares).sort()).toEqual(Object.keys(wanted).sort());
    for (const [name, percent] of Object.entries(wanted)) {
      expect([name, shares[name]]).toEqual([name, expect.closeTo(percent, 9)]);
    }
  });

  it.each(cases)('%i copies, PATN1 %s, lean %i: every roll that gave another name still does', (...row) => {
    const [lpCopies, hasPattern1, lean] = row;
    const met = new Set();
    for (const roll of rollList) {
      const [name, into] = nameBefore(row, roll);
      const wanted = lpCopies === 1 && into !== null ? dividedName(into) : name;
      const drawn = drawLeopardName({ lpCopies, hasPattern1 }, lean, () => roll);
      expect([roll, drawn]).toEqual([roll, wanted]);
      met.add(drawn);
    }
    expect([...met].sort()).toEqual([...namesByLpCopies[lpCopies]].sort());
  });

  it.each(cases)('%i copies, PATN1 %s, lean %i: a repair gives the name it gave before, by every roll', (...row) => {
    const [lpCopies, hasPattern1, lean] = row;
    for (const roll of [...rollList, 1 - 2 ** -53]) {
      const drawn = drawLeopardName({ lpCopies, hasPattern1 }, lean, () => roll, { existingHorse: true });
      expect([roll, drawn]).toEqual([roll, nameBefore(row, roll)[0]]);
    }
  });

  /**
   * What calculateBreedPhenotype gave before the two names, written down from commit a235d11bb: the mark of 4,000 coats
   * [name, shade, rolls left of two] of an Appaloosa, by spelling. Never write these down again from newer code.
   */
  const repairsBefore = {
    'LP/LP PATN1/PATN1': '3bc91223c6eefa28',
    'LP/LP PATN1/patn1': '3bc91223c6eefa28',
    'LP/LP patn1/PATN1': '3bc91223c6eefa28',
    'LP/LP patn1/patn1': 'b0a1655735b45f9a',
    'LP/lp PATN1/PATN1': '7b9ea84cc9a0e611',
    'LP/lp PATN1/patn1': '7b9ea84cc9a0e611',
    'LP/lp patn1/PATN1': '7b9ea84cc9a0e611',
    'LP/lp patn1/patn1': 'bd24bdd3adabc6e0',
    'lp/LP PATN1/PATN1': '7b9ea84cc9a0e611',
    'lp/LP PATN1/patn1': '7b9ea84cc9a0e611',
    'lp/LP patn1/PATN1': '7b9ea84cc9a0e611',
    'lp/LP patn1/patn1': 'bd24bdd3adabc6e0',
  };

  it('a repaired coat has the name, the shade and the number of rolls it had before', () => {
    const { profile } = readBreed('Appaloosa');
    const marks = {};
    for (const [lp, pattern1] of spellings(copies => copies > 0)) {
      const coats = Array.from({ length: 4000 }, (_, i) => {
        const left = [(i + 0.37) / 4000, (((i * 7) % 4000) + 0.5) / 4000];
        const genotype = withLeopardGenes(baseCoats[i % 216], lp, pattern1);
        const { colorName, shade } = calculateBreedPhenotype(genotype, profile, () => left.shift(), null, {
          existingHorse: true,
        });
        return [colorName, shade, left.length];
      });
      marks[`${lp} ${pattern1}`] = markOf(coats);
    }
    expect(marks).toEqual(repairsBefore);
  });
});

describe('every spelling of the leopard genes gives the same horse', () => {
  const rollsOf = values => {
    const rng = () => values[rng.taken++ % values.length];
    rng.taken = 0;
    return rng;
  };
  const flagsOf = ({ colorName: _name, shade: _shade, ...flags }) => flags;
  const tables = { ...madeUpShades, 'the Appaloosa’s own table': readBreed('Appaloosa').profile.shadeBias };
  const rollSets = [
    [0.02, 0.9],
    [0.55, 0.1],
    [0.97, 0.5],
  ];

  /** Both spellings of every coat, with a proof that reading a horse rewrites nothing. */
  function eachPair(wanted, others, check) {
    for (const [lp, pattern1, usualLp, usualPattern1] of spellings(wanted)) {
      for (const coat of baseCoats) {
        const genotype = Object.freeze(withLeopardGenes(coat, lp, pattern1, others));
        const [text, fingerprint] = [JSON.stringify(genotype), legacyGenotypeFingerprint(genotype)];
        check(genotype, withLeopardGenes(coat, usualLp, usualPattern1, others), copiesIn(lp));
        expect([JSON.stringify(genotype), legacyGenotypeFingerprint(genotype)]).toEqual([text, fingerprint]);
      }
    }
  }
  const sameWhenRolled = (genotype, usual, shadeBias) => {
    for (const values of rollSets) {
      const [rng, usualRng] = [rollsOf(values), rollsOf(values)];
      expect(calculatePhenotype(genotype, shadeBias, rng)).toEqual(calculatePhenotype(usual, shadeBias, usualRng));
      expect(rng.taken).toBe(usualRng.taken);
    }
  };

  it.each(Object.entries(tables))('a leopard coat: name, shade and flags, rolled or not (%s)', (_label, shadeBias) => {
    const shadesMet = new Map();
    eachPair(
      copies => copies > 0,
      {},
      (genotype, usual, copies) => {
        sameWhenRolled(genotype, usual, shadeBias);
        const read = calculatePhenotype(genotype, shadeBias);
        expect(read).toEqual(calculatePhenotype(usual, shadeBias));
        expect(read.isAppaloosa).toBe(true);
        expect(namesByLpCopies[copies]).toContain(read.colorName);
        shadesMet.set(read.colorName, (shadesMet.get(read.colorName) ?? new Set()).add(read.shade));
      },
    );
    // With one shade for a name the check above would say nothing about shades.
    for (const name of ['Blanket', 'Leopard', 'Snowcap', 'Fewspot Leopard']) {
      expect([name, shadesMet.get(name).size >= 2]).toEqual([name, true]);
    }
  });

  it.each([['white'], ['brindle'], ['grey']])('a pattern hidden by a %s coat', kind => {
    eachPair(
      copies => copies > 0,
      masks[kind],
      (genotype, usual) => {
        sameWhenRolled(genotype, usual, otherShades);
        const [read, usualRead] = [calculatePhenotype(genotype, otherShades), calculatePhenotype(usual, otherShades)];
        expect(flagsOf(read)).toEqual(flagsOf(usualRead));
        if (kind !== 'grey') {
          expect(read.colorName).toBe(usualRead.colorName);
        }
      },
    );
  });

  it('a horse without LP', () => {
    eachPair(
      copies => copies === 0,
      {},
      (genotype, usual) => {
        sameWhenRolled(genotype, usual, otherShades);
        expect(flagsOf(calculatePhenotype(genotype, otherShades))).toEqual(
          flagsOf(calculatePhenotype(usual, otherShades)),
        );
        // Without a shade table the name is the color family's plain one.
        expect(calculatePhenotype(genotype).colorName).toBe(calculatePhenotype(usual).colorName);
      },
    );
  });

  it('names and shades of coats that show no leopard pattern are what they were before the change', () => {
    for (const [kind, marks] of Object.entries(coatsBeforeTheChange)) {
      for (const [spelling, [before]] of Object.entries(marks)) {
        const [lp, pattern1] = spelling.split(' ');
        const coats = baseCoats.map(coat => {
          const read = calculatePhenotype(withLeopardGenes(coat, lp, pattern1, masks[kind] ?? {}), otherShades);
          return [read.colorName, read.shade];
        });
        expect([kind, spelling, markOf(coats)]).toEqual([kind, spelling, before]);
      }
    }
  });

  it('a malformed LP gene counts as none, and a malformed PATN1 as not there', () => {
    for (const coat of baseCoats) {
      for (const pair of ['LP', 'LP/', 'LP/LP/lp']) {
        const none = calculatePhenotype(withLeopardGenes(coat, pair, 'PATN1/patn1'));
        expect(none.isAppaloosa).toBe(false);
        expect(thirteenNames).not.toContain(none.colorName);
      }
    }
    const names = namesOf(horseGenes('LP/lp', 'PATN1'));
    expect(Math.abs(share(names, leopardGroup) - 5)).toBeLessThan(bound(5));
  });
});
