/**
 * founderHiddenCoatFit.test.mjs
 *
 * Genetics switch-over piece 2 (Equoria-8xxnf.36): a new horse's hidden values fit
 * the coat it is given. Its hidden shade reads back as its own color name, its
 * hidden black distribution is a Wild Bay one only when it is a Wild Bay, and its
 * sooty, pangare and flaxen values agree with what it shows, without moving any
 * breed's approved average.
 *
 * Real breed files and the live game's own rolls, on seeded sources; no database.
 */

import { describe, it, expect, jest } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { buildBreedSeedTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { realizedPigmentScoresOf } from '../services/appearancePigmentRecord.mjs';
import { resolveMolecularPhenotypeName } from '../services/appearancePhenotypeNaming.mjs';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const wantedBreeds = new Set([
  'Thoroughbred',
  'American Saddlebred',
  'Morgan',
  'American Paint Horse',
  'Icelandic horse',
  'Fjord horse',
  'Arabian',
  'Adaev',
  'Noriker horse',
  'Shagya Arabian',
  'Nonius',
  'Kladruber',
]);
const profiles = {};
for (const file of readdirSync(dataDir)) {
  const body = readFileSync(join(dataDir, file), 'utf8');
  const name = body.match(/^\('((?:[^']|'')+)', /m)[1].replace(/''/g, "'");
  if (wantedBreeds.has(name)) {
    profiles[name] = JSON.parse(body.match(/\$json\$([\s\S]*)\$json\$/)[1]);
  }
}

/** Every name the six color families give, and the Wild Bay a bay's shade can give. */
const familyNames = new Set([
  ...['Standard Bay', 'Mahogany Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
  ...['Standard Chestnut', 'Red Chestnut', 'Dark Chestnut', 'Liver Chestnut', 'Light Chestnut', 'Golden Chestnut'],
  ...['Nonfading Black', 'Fading Black'],
  ...['Classic Palomino', 'Golden Palomino', 'Light Palomino', 'Dark Palomino', 'Chocolate Palomino'],
  'Isabella Palomino',
  ...['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'],
  ...['Standard Seal Brown', 'Dark Seal Brown', 'Light Seal Brown', 'Black Seal Brown', 'Mahogany Seal Brown'],
  'Chocolate Seal Brown',
]);

const average = list => list.reduce((sum, x) => sum + x, 0) / list.length;

/** The hidden record of a horse of this breed that shows this coat. */
const hiddenRecord = (profile, colorGenotype, phenotype, rng) =>
  buildBreedSeedTendencyRecord({
    breedMeans: profile.appearanceTendencyMeans,
    colorGenotype,
    rabicanoPrevalence: profile.booleanModifiersPrevalence?.rabicano,
    pigmentPriorScores: profile.pigmentPriorScores,
    markingBias: profile.markingBias,
    phenotype,
    hairPriorScores: profile.hairPriorScores,
    rng,
  });

/** One new horse as the game makes it: genes, name, markings, then the hidden record. */
function founder(breed, liveRng, hiddenRng) {
  const profile = profiles[breed];
  const colorGenotype = generateGenotype(profile, liveRng);
  const base = calculateBreedPhenotype(colorGenotype, profile, liveRng);
  const markings = generateMarkings(profile, base.colorName, liveRng, colorGenotype, 'Mare', breed);
  // Fitting the face and leg words is slow and is tested elsewhere, so they are left out here.
  const { faceMarking: _face, legMarkings: _legs, ...phenotype } = { ...base, ...markings };
  return { colorGenotype, phenotype, record: hiddenRecord(profile, colorGenotype, phenotype, hiddenRng) };
}

function founders(breed, count, seed) {
  const liveRng = seededRng(seed);
  const hiddenRng = seededRng(seed + 1000);
  return Array.from({ length: count }, () => founder(breed, liveRng, hiddenRng));
}

const hiddenNameOf = ({ colorGenotype, record }, shadeBias) =>
  resolveMolecularPhenotypeName(
    buildAppearanceGenomeRecord(colorGenotype, 'Mare'),
    { colorGenotype, sex: 'Mare' },
    record,
    { shadeBias },
  ).phenotype?.baseColorName;

it('reads every breed this file needs', () => {
  expect(Object.keys(profiles).sort()).toEqual([...wantedBreeds].sort());
});

describe('the hidden shade reads back as the color the horse shows', () => {
  it.each([
    ['Thoroughbred', 4000],
    ['American Saddlebred', 4000],
    ['Morgan', 4000],
    ['American Paint Horse', 3000],
    ['Icelandic horse', 2500],
    // Every Fjord is a dun, and a dun is not one of the six families: only its record is checked.
    ['Fjord horse', 0],
  ])('%s: of 5,000 horses every one of the six families keeps its name, with no exception', (breed, atLeast) => {
    const wrong = [];
    let checked = 0;
    let unfitted = 0;
    for (const horse of founders(breed, 5000, 36)) {
      expect(horse.record.status).toBe('current');
      expect(horse.record.pigment.status).toBe('current');
      const { colorName } = horse.phenotype;
      if (!familyNames.has(colorName)) {
        continue;
      }
      checked += 1;
      const hidden = hiddenNameOf(horse, profiles[breed].shadeBias);
      if (hidden !== colorName) {
        wrong.push(`${colorName} reads ${hidden}`);
      }
      // A name that states a shade is always fitted; the free draw never stands in for it.
      if (colorName !== 'Wild Bay' && !Object.values(horse.record.pigment.provenance.axes).includes('legacyInferred')) {
        unfitted += 1;
      }
    }
    expect(wrong).toEqual([]);
    expect(unfitted).toBe(0);
    expect(checked).toBeGreaterThanOrEqual(atLeast);
  });
});

describe('hidden Wild Bay follows the horse, not a roll of its own', () => {
  const bay = { ...generateGenotype(null, () => 0.5), E_Extension: 'E/E', A_Agouti: 'A/a' };

  it.each(['American Saddlebred', 'Morgan', 'Adaev'])(
    '%s: a Wild Bay by shade alone sits below 350, an ordinary bay never does',
    breed => {
      const profile = profiles[breed];
      const wild = calculatePhenotype(bay, { Bay: { wild: 1 } });
      const ordinary = calculatePhenotype(bay, { Bay: { blood: 1 } });
      expect([wild.colorName, ordinary.colorName]).toEqual(['Wild Bay', 'Blood Bay']);
      const rng = seededRng(624);
      const spread = phenotype =>
        Array.from({ length: 2000 }, () => hiddenRecord(profile, bay, phenotype, rng).values.bayBlackDistribution);
      expect(Math.max(...spread(wild))).toBeLessThanOrEqual(349);
      const ordinarySpread = spread(ordinary);
      expect(Math.min(...ordinarySpread)).toBeGreaterThanOrEqual(350);
      expect(Math.max(...ordinarySpread)).toBeLessThanOrEqual(650);
    },
  );

  it('a Wild Bay by gene sits below 350 as well, and a roll no longer makes one', () => {
    const profile = profiles.Morgan;
    const wildGene = { ...bay, A_Agouti: 'A+/a' };
    const record = hiddenRecord(profile, wildGene, calculatePhenotype(wildGene), seededRng(5));
    expect(record.values.bayBlackDistribution).toBeLessThanOrEqual(349);
    // Every first roll that used to turn an ordinary bay into a hidden Wild Bay.
    for (const firstRoll of [0.0001, 0.005, 0.0099]) {
      const rolls = [firstRoll];
      const rest = seededRng(7);
      const value = hiddenRecord(profile, bay, calculatePhenotype(bay), () => rolls.shift() ?? rest()).values
        .bayBlackDistribution;
      expect(value).toBeGreaterThanOrEqual(350);
      expect(value).toBeLessThanOrEqual(650);
    }
  });
});

describe('the approved averages stay where they are', () => {
  it.each(['Morgan', 'Thoroughbred', 'Arabian'])(
    '%s: sooty horses hold 500 or more, the others less, and the average stays within 10',
    breed => {
      const profile = profiles[breed];
      const values = [];
      const misplaced = [];
      for (const { phenotype, record } of founders(breed, 20000, 91)) {
        const { sooty } = record.values;
        values.push(sooty);
        if (phenotype.modifiers.isSooty !== sooty >= 500) {
          misplaced.push(sooty);
        }
      }
      expect(misplaced).toEqual([]);
      expect(Math.abs(average(values) - profile.appearanceTendencyMeans.sooty.value)).toBeLessThan(10);
    },
  );

  const chestnut = { E_Extension: 'e/e', A_Agouti: 'A/a' };
  const black = { E_Extension: 'E/E', A_Agouti: 'a/a' };

  /** The score of one axis over many horses that all show the same coat. */
  const axisAverage = (profile, genotype, phenotype, axis, source) => {
    const rng = seededRng(23);
    return average(
      Array.from({ length: 4000 }, () => {
        const { pigment } = hiddenRecord(profile, genotype, phenotype, rng);
        expect(pigment.provenance.axes[axis]).toBe(source);
        return realizedPigmentScoresOf(pigment)[axis];
      }),
    );
  };

  // 600, 700 and 300 are the reviewed sourced scores of Equoria-8xxnf.23; a breed
  // without a source sits at 500. Red depth and black depth are inherited together
  // in part, so the Nonius and Noriker (red depth 700) show a red chestnut (600 to
  // 749), which does not pull their black depth away from its average.
  it.each([
    ['Kladruber', chestnut, 'Standard Chestnut', 'sunFadeLiability', 600],
    ['Nonius', chestnut, 'Red Chestnut', 'eumelaninDepth', 700],
    ['Noriker horse', chestnut, 'Red Chestnut', 'eumelaninDepth', 700],
    ['Shagya Arabian', black, 'Dapple Grey', 'pheomelaninDepth', 300],
  ])('%s keeps its sourced average on an axis its shade does not state', (breed, genotype, colorName, axis, score) => {
    const phenotype = { colorName, shade: 'standard' };
    const sourced = axisAverage(profiles[breed], genotype, phenotype, axis, 'breedEvidence');
    const unsourced = axisAverage(profiles.Morgan, genotype, phenotype, axis, 'populationDefault');
    expect(Math.abs(sourced - score)).toBeLessThan(10);
    // A Morgan (red depth 500) that shows a red chestnut is itself pulled about 10 darker.
    expect(Math.abs(unsourced - 500)).toBeLessThan(15);
  });
});

describe('sooty, pangare and flaxen follow what the horse shows', () => {
  const entry = (value, status = 'derived') => ({ value, status });
  // Made-up averages: 400 is one spread below 500, so about 15.9% of horses show the trait.
  const breedMeans = {
    modelVersion: 1,
    bayBlackDistribution: entry(500),
    sooty: entry(400),
    pangare: entry(400),
    flaxen: entry(400),
  };
  const showing = (colorName, isShown) => ({
    colorName,
    shade: 'standard',
    modifiers: { isSooty: isShown, hasPangare: isShown, isFlaxen: isShown, isRabicano: false },
  });
  const drawMany = (phenotype, means = breedMeans, count = 3000) => {
    const rng = seededRng(418);
    return Array.from(
      { length: count },
      () => buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: {}, phenotype, rng }).values,
    );
  };

  it('a trait the horse shows is 500 to 1000, one it does not show is 0 to 499', () => {
    for (const trait of ['sooty', 'pangare', 'flaxen']) {
      const shown = drawMany(showing('Standard Chestnut', true)).map(values => values[trait]);
      const hidden = drawMany(showing('Standard Chestnut', false)).map(values => values[trait]);
      expect(Math.min(...shown)).toBe(500);
      expect(Math.max(...hidden)).toBe(499);
      // Together, in the share the average stands for, they give the average back.
      expect(Math.abs(0.1587 * average(shown) + 0.8413 * average(hidden) - 400)).toBeLessThan(4);
    }
  });

  it('no flaxen on a bay says nothing about its flaxen value', () => {
    const flaxen = drawMany(showing('Standard Bay', false)).map(values => values.flaxen);
    expect(Math.abs(average(flaxen) - 400)).toBeLessThan(8);
    expect(flaxen.filter(value => value >= 500).length / flaxen.length).toBeGreaterThan(0.13);
  });

  it.each(['override', 'unknown'])(
    'an average that is %s stands for no share of horses, so the draw is free',
    status => {
      const means = { ...breedMeans, sooty: entry(400, status), pangare: entry(700, status) };
      const values = drawMany(showing('Standard Chestnut', true), means);
      expect(Math.abs(average(values.map(v => v.sooty)) - 400)).toBeLessThan(8);
      expect(Math.abs(average(values.map(v => v.pangare)) - 700)).toBeLessThan(8);
      expect(values.some(v => v.sooty < 400)).toBe(true);
      expect(values.every(v => v.flaxen >= 500)).toBe(true);
    },
  );

  it('a value the average cannot reach takes the free draw and never quarantines the horse', () => {
    const means = { ...breedMeans, sooty: entry(0) };
    const [values] = drawMany(showing('Standard Chestnut', true), means, 1);
    expect(values.sooty).toBeLessThan(500);
    expect(values.pangare).toBeGreaterThanOrEqual(500);
  });

  it('a random source that fails once quarantines the record, never quietly a free draw', () => {
    let calls = 0;
    const rng = () => {
      calls += 1;
      if (calls === 2) {
        throw new Error('rng down');
      }
      return 0.5;
    };
    const phenotype = showing('Standard Chestnut', false);
    const record = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, phenotype, rng });
    expect([record.status, record.values]).toEqual(['quarantined', null]);
    expect(record.problems).toEqual([{ code: 'buildFailed', message: 'rng down' }]);
  });

  it('a horse with no coat given keeps the free draw', () => {
    const sooty = drawMany(null).map(values => values.sooty);
    expect(Math.abs(average(sooty) - 400)).toBeLessThan(8);
    expect(Math.max(...sooty)).toBeGreaterThan(600);
  });
});

describe('coats whose name states no shade', () => {
  it.each(['Red Roan', 'Bay Dun', 'Grulla', 'Dapple Grey', 'Leopard', 'A Name Nobody Knows'])(
    'a %s still gets a current record',
    colorName => {
      const phenotype = { colorName, shade: 'light', modifiers: { isSooty: false, isRabicano: true } };
      const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a' };
      const record = hiddenRecord(profiles.Morgan, genotype, phenotype, seededRng(8));
      expect(record.status).toBe('current');
      expect(record.pigment.status).toBe('current');
      expect(record.pigment.provenance.axes.pheomelaninDepth).toBe('populationDefault');
      expect(realizedPigmentScoresOf(record.pigment).rabicanoLiability).toBeGreaterThanOrEqual(500);
    },
  );
});

describe('nothing a player sees moves', () => {
  it('300 horses roll the same genes, names and markings with and without the hidden record', () => {
    const live = withHidden => {
      const spy = jest.spyOn(Math, 'random').mockImplementation(seededRng(2026));
      try {
        return Array.from({ length: 300 }, (_, i) => {
          const breed = [...wantedBreeds][i % wantedBreeds.size];
          const profile = profiles[breed];
          const colorGenotype = generateGenotype(profile);
          const base = calculateBreedPhenotype(colorGenotype, profile);
          const phenotype = {
            ...base,
            ...generateMarkings(profile, base.colorName, Math.random, colorGenotype, 'Mare', breed),
          };
          if (withHidden) {
            // Its own random source, as in the game.
            expect(hiddenRecord(profile, colorGenotype, phenotype, undefined).status).toBe('current');
          }
          return JSON.stringify([colorGenotype, phenotype]);
        });
      } finally {
        spy.mockRestore();
      }
    };
    const before = live(false);
    expect(live(true)).toEqual(before);
    expect(new Set(before).size).toBeGreaterThan(200);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
