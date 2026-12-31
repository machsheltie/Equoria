/**
 * Equoria-8xxnf.20: the finished coat of newborns in 22 breeds that between them hold
 * every coat gene the game has, the breeds without an ordinary bay, and the strictest
 * marking limits. For founders and their foals: genes, name, hidden black score and
 * hidden shade say the same; every name is one the game has; and today's game can read
 * and breed every result, so the switch can be undone.
 *
 * Owner rulings: Q-DESK-1052 A (every shade stays reachable), Q-DESK-1084 (no Sealskin),
 * 2026-12-22 (no Classic Bay), Q-DESK-1098 (rare Wild Bay foals), Q-DESK-1097 A,
 * Q-DESK-1252 A (leopard spotting is inherited with family likeness; it authorises changing
 * the appaloosa check: old contract, the genes alone pick the name; new contract, the name
 * is drawn once from those the horse's genes allow, leaning toward its family).
 *
 * Real code, the real breed files, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { foalBirthAppearance, foundBirthAppearance } from '../services/birthAppearance.mjs';
import { buildAppearanceGenomeRecord, projectLegacyColorGenotype } from '../services/appearanceGenomeRecord.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';
import { agoutiBandOf } from '../services/appearanceTendencyModel.mjs';
import { splitAlleles } from '../services/allelePairRules.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { camarilloRegistrationStatus } from '../services/camarilloRegistration.mjs';
import { coatColorNames } from '../services/coatColorNames.mjs';
import { dilutedColorName, familyShadeNames, getBaseColor } from '../services/coatColorNaming.mjs';
import { coreLoci, generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { inheritMarkings } from '../services/markingGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  foalInput,
  foalsOf,
  founderInput,
  founderPair,
  olderHorse,
  profiles,
  rowOf,
} from './birthAppearanceTestUtils.mjs';

const breeds = [
  'Abaga',
  'American Bashkir Curly',
  'American Cream Draft',
  'American Miniature Horse',
  'American Paint Horse',
  'American Quarter Horse',
  'American Saddlebred',
  'Andalusian',
  'Appaloosa',
  'Bardigiano',
  'Camarillo White Horse',
  'Esperia Pony',
  'Falabella',
  'Fjord horse',
  'Gypsy horse',
  'Haflinger',
  'Kladruber',
  'Lusitano',
  'Morgan',
  'Suffolk Punch',
  'Thoroughbred',
  'Trait du Maine',
];
const foundersPerBreed = 24;
const foalsPerPair = 4;
const familyNames = new Set(Object.values(familyShadeNames).flatMap(Object.values).flat());
const knownNames = new Set(coatColorNames);
const scatteredPatterns = [
  'Varnish Roan',
  'Light Snowflake Leopard',
  'Moderate Snowflake Leopard',
  'Heavy Snowflake Leopard',
  'Light Frost Roan Varnish',
  'Moderate Frost Roan Varnish',
  'Heavy Frost Roan Varnish',
];
/**
 * The leopard names a horse can have by its copies of LP (Q-DESK-1252). Equoria-2kyao, owner ruling Q-DESK-1284 A
 * (2026-12-30; it authorises this change). Old contract: nine names for one copy. New: Near and Peacock Leopard too.
 */
const patternsByLpCopies = {
  1: [...scatteredPatterns, 'Blanket', 'Leopard', 'Near Leopard', 'Peacock Leopard'],
  2: [...scatteredPatterns, 'Snowcap', 'Fewspot Leopard'],
};

/** Founders of a breed, half of them mares, and the foals of each pair. */
function familiesOf(breedName, seed) {
  const births = [];
  for (let pairNumber = 0; pairNumber < foundersPerBreed / 2; pairNumber++) {
    const [sire, dam] = ['Stallion', 'Mare'].map((sex, i) => {
      const birthSeed = seed + pairNumber * 2 + i;
      const birth = foundBirthAppearance(founderInput(breedName, sex, birthSeed));
      const row = rowOf(birth, { id: birthSeed, sex, breedName });
      births.push({ kind: 'founder', birth, row });
      return row;
    });
    for (let i = 0; i < foalsPerPair; i++) {
      const input = foalInput(breedName, { sire, dam }, seed + 0x1000 + pairNumber * foalsPerPair + i);
      const birth = foalBirthAppearance(input);
      births.push({
        kind: 'foal',
        parents: { sire, dam },
        birth,
        row: rowOf(birth, { id: 1, sex: input.sex, breedName }),
      });
    }
  }
  return births;
}

const seen = { families: new Set(), appaloosas: 0, marked: 0, foals: 0 };

describe.each(breeds)('%s', breedName => {
  const profile = profiles.get(breedName);
  const births = familiesOf(breedName, 0x1000 + breeds.indexOf(breedName) * 0x100);

  it('every newborn is new, with a name the game has', () => {
    for (const { birth } of births) {
      expect(birth).toMatchObject({ source: 'new', fallbackReason: null });
      const { colorName } = birth.phenotype;
      expect(knownNames).toContain(colorName);
      expect(colorName).not.toMatch(/Classic Bay|Sealskin/);
    }
  });

  it('the genes stored in the old spelling are the ones in the hidden genome', () => {
    for (const { birth } of births) {
      const { colorGenotype, problems } = projectLegacyColorGenotype(birth.appearanceGenome.genome);
      expect(problems).toEqual([]);
      expect(birth.colorGenotype).toEqual(colorGenotype);
    }
  });

  it('a shaded color is the one the hidden values read as', () => {
    for (const { birth, row } of births) {
      const { colorName, shade } = birth.phenotype;
      if (!familyNames.has(colorName)) {
        continue;
      }
      seen.families.add(colorName);
      const read = resolveMolecularPhenotypeName(birth.appearanceGenome, row, birth.appearanceTendencies, {
        shadeBias: profile.shadeBias,
      });
      expect(read).toMatchObject({
        status: 'resolved',
        phenotype: { baseColorName: colorName, pigmentAxesSource: 'storedPigment' },
      });
      expect(shade).toBe('standard');
    }
  });

  it('an appaloosa has a pattern its genes allow, and a foal the lean today’s game gives its family', () => {
    const writtenToday = new Set([...coreLoci, ...Object.keys(profile.allowedAlleles)]);
    for (const { birth, parents } of births) {
      const genes = Object.fromEntries(
        Object.entries(birth.colorGenotype).filter(([locus]) => writtenToday.has(locus)),
      );
      // The lean takes no roll, so today's game must give exactly the same one.
      const today = calculateBreedPhenotype(genes, profile, seededRng(1), parents);
      // Equoria-yew2m (R2 of the approved LP dosage plan): the lean is in the versioned record. A coat with a pattern
      // always has the record, so a horse without one leans neither way.
      expect(birth.phenotype.leopardFamily?.familyWhite ?? 0).toBe(today.leopardFamily?.familyWhite ?? 0);
      const { colorName, isAppaloosa, isGrey } = birth.phenotype;
      expect([isAppaloosa, isGrey]).toEqual([today.isAppaloosa, today.isGrey]);
      if (!isAppaloosa || isGrey) {
        continue; // a grey's name is rolled
      }
      const lpCopies = splitAlleles(birth.colorGenotype.LP_LeopardComplex).filter(allele => allele === 'LP').length;
      expect(patternsByLpCopies[lpCopies]).toContain(colorName);
      seen.appaloosas += 1;
    }
  });

  it('a seal brown or wild bay foal says so in its genes, its name and its black score', () => {
    for (const { kind, birth } of births) {
      const base = getBaseColor(birth.colorGenotype);
      if (kind !== 'foal' || base === 'chestnut' || base === 'black') {
        continue;
      }
      seen.foals += 1;
      const band = { wildBay: 'A+', bay: 'A', sealBrown: 'At' }[base];
      const { colorName } = birth.phenotype;
      expect(agoutiBandOf(birth.appearanceTendencies.values.bayBlackDistribution)).toBe(band);
      if (colorName === 'Wild Bay') {
        expect(base).toBe('wildBay');
      }
      if (/Seal/.test(colorName)) {
        expect(base).toBe('sealBrown');
      }
      // Undiluted and with nothing covering it, the coat is named for its base.
      const { isGrey, isAppaloosa, isWhite, isRoan } = birth.phenotype;
      const plainName = dilutedColorName(birth.colorGenotype, isRoan);
      if (!isGrey && !isAppaloosa && !isWhite && ['Wild Bay', 'Seal Brown'].includes(plainName)) {
        expect(colorName.endsWith(plainName)).toBe(true);
      }
      seen.marked += base === 'bay' ? 0 : 1;
    }
  });

  it('today’s game reads and breeds every result (the way back)', () => {
    const rng = seededRng(0x2000);
    const { sire, dam } = {
      sire: births.find(({ row }) => row.sex === 'Stallion').row,
      dam: births.find(({ row }) => row.sex === 'Mare').row,
    };
    for (const { birth, row } of births) {
      const { colorGenotype, phenotype } = birth;
      expect(buildAppearanceGenomeRecord(colorGenotype, row.sex).status).toBe('converted');
      const read = calculateBreedPhenotype(colorGenotype, profile, rng);
      expect(knownNames).toContain(read.colorName);
      if (getBaseColor(colorGenotype) === 'sealBrown' && /Seal Brown$/.test(phenotype.colorName)) {
        expect(read.colorName).toMatch(/Seal Brown$/);
      }
      const other = /^(Stallion|Colt)$/.test(row.sex) ? dam : sire;
      const foal = inheritColorGenotype(colorGenotype, other.colorGenotype, profile, rng);
      expect(knownNames).toContain(calculateBreedPhenotype(foal, profile, rng).colorName);
      const markings = inheritMarkings(phenotype, other.phenotype, profile, 'Bay', rng, foal, {
        sire: colorGenotype,
        dam: other.colorGenotype,
      });
      expect(Object.keys(markings).sort()).toEqual(['advancedMarkings', 'faceMarking', 'legMarkings', 'modifiers']);
    }
  });
});

it('the breeds above held enough shades, appaloosas, and seal brown or wild bay foals', () => {
  expect(seen.families.size).toBeGreaterThan(20);
  expect(seen.appaloosas).toBeGreaterThan(40);
  expect(seen.marked).toBeGreaterThan(40);
  expect(seen.foals).toBeGreaterThan(seen.marked);
});

it('full siblings with the same genes can have different leopard patterns (Q-DESK-1252)', () => {
  const breedName = 'Appaloosa';
  const namesByGenes = new Map();
  for (const seed of [0x5000, 0x5100, 0x5200]) {
    for (const birth of foalsOf(breedName, founderPair(breedName, seed), 80, seed + 0x10)) {
      expect(birth.source).toBe('new');
      if (birth.phenotype.isAppaloosa && !birth.phenotype.isGrey) {
        const genes = `${seed} ${JSON.stringify(Object.entries(birth.colorGenotype).sort())}`;
        namesByGenes.set(genes, (namesByGenes.get(genes) ?? new Set()).add(birth.phenotype.colorName));
      }
    }
  }
  expect(Math.max(...[...namesByGenes.values()].map(names => names.size))).toBeGreaterThan(1);
});

describe('founder colors keep today’s odds', () => {
  const whitePatternLoci = [
    'W_DominantWhite',
    'TO_Tobiano',
    'SB1_Sabino1',
    'SW_SplashWhite',
    'O_FrameOvero',
    'Rn_Roan',
  ];
  /**
   * Horses with two white-pattern genes are left out of both sides: the new genetics
   * still draws some of those pairs again and the live game does not. Equoria-8xxnf.47
   * settles which pairs may be born; this test must not pin either answer.
   */
  const hasTwoWhites = genotype =>
    whitePatternLoci.reduce((copies, locus) => {
      const wild = splitAlleles(genericDefaults[locus]);
      return copies + splitAlleles(genotype[locus] ?? genericDefaults[locus]).filter(a => !wild.includes(a)).length;
    }, 0) >= 2;

  const count = 1500;
  const namesOf = births =>
    births
      .filter(({ colorGenotype }) => !hasTwoWhites(colorGenotype))
      .reduce(
        (tally, { phenotype: { colorName } }) => tally.set(colorName, (tally.get(colorName) ?? 0) + 1),
        new Map(),
      );

  /** Two-sample chi-squared, rare names together, as standard deviations above its mean. */
  function apart(a, b) {
    const [totalA, totalB] = [a, b].map(tally => [...tally.values()].reduce((x, y) => x + y, 0));
    const cells = [];
    const rare = [0, 0];
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      const pair = [a.get(name) ?? 0, b.get(name) ?? 0];
      if (pair[0] + pair[1] >= 20) {
        cells.push(pair);
      } else {
        rare[0] += pair[0];
        rare[1] += pair[1];
      }
    }
    if (rare[0] + rare[1] > 0) {
      cells.push(rare);
    }
    const statistic = cells.reduce((sum, [x, y]) => {
      const share = (x + y) / (totalA + totalB);
      return sum + (x - share * totalA) ** 2 / (share * totalA) + (y - share * totalB) ** 2 / (share * totalB);
    }, 0);
    const freedom = cells.length - 1;
    return (statistic - freedom) / Math.sqrt(2 * freedom);
  }

  it.each(['Thoroughbred', 'American Paint Horse', 'Appaloosa', 'Gypsy horse'])('%s', breedName => {
    const profile = profiles.get(breedName);
    const [rng, hiddenRng, liveRng] = [0x3000, 0x3001, 0x3002].map(seededRng);
    const now = Array.from({ length: count }, (_, i) =>
      foundBirthAppearance(founderInput(breedName, i % 2 === 0 ? 'Stallion' : 'Mare', 0, { rng, hiddenRng })),
    );
    now.forEach(({ source }) => expect(source).toBe('new'));
    const today = Array.from({ length: count * 4 }, () => {
      const colorGenotype = generateGenotype(profile, liveRng);
      return { colorGenotype, phenotype: calculateBreedPhenotype(colorGenotype, profile, liveRng) };
    });
    const live = namesOf(today);
    expect(live.size).toBeGreaterThan(10);
    // Seeded: a correct build stays below this on nearly every other seed too.
    expect(apart(namesOf(now), live)).toBeLessThan(3.5);
  });
});

it('a Camarillo with W4 can be registered, one without cannot', () => {
  const breedName = 'Camarillo White Horse';
  const statuses = new Set();
  // Both parents are given one W4, because a founder can be without it (owner ruling Q-DESK-1310 C, 2026-12-30, Equoria-dklvd.3;
  // authorizes this change; old contract: every founder has it). A foal of two carriers may not have it.
  const founders = founderPair(breedName, 0x4000);
  const pair = {
    sire: olderHorse(founders.sire, { W_DominantWhite: 'W4/w' }),
    dam: olderHorse(founders.dam, { W_DominantWhite: 'W4/w' }),
  };
  const foals = foalsOf(breedName, pair, 60, 0x4001);
  foals.forEach(({ source }) => expect(source).toBe('new'));
  for (const { colorGenotype } of [pair.sire, pair.dam, ...foals]) {
    const status = camarilloRegistrationStatus({ breedName, colorGenotype });
    expect(status).toBe(splitAlleles(colorGenotype.W_DominantWhite).includes('W4') ? 'eligible' : 'ineligible');
    statuses.add(status);
  }
  expect([...statuses].sort()).toEqual(['eligible', 'ineligible']);
});
// Named for one wide run, never to land (Equoria-dklvd.2).
