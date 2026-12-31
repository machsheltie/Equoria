/**
 * Genetics slice 4 (owner rulings q417, q418, q438, q439): the arithmetic and
 * the stored record of the four hidden appearance tendencies. Pure: no
 * database. Every random source is seeded, so every assertion is exact or a
 * bound that a fixed sequence always meets.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { inheritMarkings } from '../services/markingGenerationService.mjs';
import {
  agoutiBandOf,
  appearanceTendencyTraits,
  drawInheritedBlackDistribution,
  drawTendencyAround,
  inverseStandardNormal,
  legacyAgoutiAnchorAllele,
  parentAverage,
  prevalenceToMean,
  seededTendencyRandom,
} from '../services/appearanceTendencyModel.mjs';
import {
  awaitsParentTendencies,
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  buildLateInheritedTendencyRecord,
  buildLegacySeedTendencyRecord,
  quarantinedTendencyRecord,
  readAppearanceTendencyRecord,
  readBreedTendencyMeans,
  withFlaggedTendencies,
} from '../services/appearanceTendencyRecord.mjs';

const means = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 420, status: 'derived' },
  pangare: { value: 359, status: 'unknown' },
  flaxen: { value: 380, status: 'override' },
};
const profiles = await loadBreedSourceProfiles();
const average = list => list.reduce((sum, x) => sum + x, 0) / list.length;
const record = values => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values,
  provenance: { kind: 'breedSeed' },
  problems: [],
});

describe('inverseStandardNormal (Acklam, in-house)', () => {
  it.each([
    [0.5, 0],
    [0.975, 1.959963985],
    [0.95, 1.644853627],
    [0.841344746, 1],
    [0.001, -3.090232306],
    [1e-10, -6.361340902],
    [0.02, -2.053748911],
  ])('Φ⁻¹(%d) = %d', (p, z) => {
    expect(inverseStandardNormal(p)).toBeCloseTo(z, 6);
  });

  it('is symmetric and increasing', () => {
    let previous = -Infinity;
    for (let p = 0.001; p < 1; p += 0.001) {
      const z = inverseStandardNormal(p);
      expect(z).toBeGreaterThan(previous);
      expect(inverseStandardNormal(1 - p)).toBeCloseTo(-z, 8);
      previous = z;
    }
  });

  it('has infinite tails and rejects a non-number', () => {
    expect(inverseStandardNormal(0)).toBe(-Infinity);
    expect(inverseStandardNormal(1)).toBe(Infinity);
    expect(inverseStandardNormal(Number.NaN)).toBeNaN();
    expect(inverseStandardNormal('0.5')).toBeNaN();
  });
});

describe('prevalenceToMean (the conversion rule)', () => {
  it.each([
    [0, 0],
    [1, 1000],
    [0.5, 500],
    [0.95, 664],
    [0.98, 705],
    [0.1, 372],
  ])('p = %d gives %d', (p, mean) => {
    expect(prevalenceToMean(p)).toBe(mean);
  });

  it('gives nothing for a value that is not a probability', () => {
    for (const bad of [-0.1, 1.1, Number.NaN, null, '0.2']) {
      expect(prevalenceToMean(bad)).toBeNull();
    }
  });
});

describe('the birth draw', () => {
  it('redraws instead of clamping: values pile up at neither bound', () => {
    const rng = seededTendencyRandom('bounds', 'test');
    const draws = Array.from({ length: 4000 }, () => drawTendencyAround(20, rng));
    expect(Math.min(...draws)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...draws)).toBeLessThanOrEqual(1000);
    // A clamped normal around 20 would put about 42% of draws on exactly 0.
    expect(draws.filter(x => x === 0).length / draws.length).toBeLessThan(0.02);
  });

  it('keeps a draw inside the bounds it is given', () => {
    const rng = seededTendencyRandom('band', 'test');
    for (let i = 0; i < 1000; i++) {
      const value = drawTendencyAround(200, rng, { low: 0, high: 349 });
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(349);
    }
  });

  it('has standard deviation 100 around its centre', () => {
    const rng = seededTendencyRandom('spread', 'test');
    const draws = Array.from({ length: 4000 }, () => drawTendencyAround(500, rng));
    const mean = average(draws);
    const sd = Math.sqrt(average(draws.map(x => (x - mean) ** 2)));
    expect(Math.abs(mean - 500)).toBeLessThan(6);
    expect(Math.abs(sd - 100)).toBeLessThan(6);
  });

  it('throws when no usable draw arrives (the builders quarantine it)', () => {
    expect(() => drawTendencyAround(200, () => 0.00001, { low: 0, high: 349 })).toThrow('tendencyDrawExhausted');
    expect(() => drawTendencyAround(500, null)).toThrow('tendencyDrawNoRandomSource');
    expect(() => drawTendencyAround(Number.NaN, Math.random)).toThrow('tendencyDrawInvalidInput');
  });
});

describe('seededTendencyRandom (backfill determinism)', () => {
  it('repeats exactly for the same horse, trait and model version', () => {
    const first = seededTendencyRandom(42, 'sooty');
    const second = seededTendencyRandom(42, 'sooty');
    const a = Array.from({ length: 5 }, first);
    expect(Array.from({ length: 5 }, second)).toEqual(a);
    for (const u of a) {
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(1);
    }
  });

  it('differs by horse, by trait and by model version', () => {
    const one = seededTendencyRandom(42, 'sooty')();
    expect(seededTendencyRandom(43, 'sooty')()).not.toBe(one);
    expect(seededTendencyRandom(42, 'flaxen')()).not.toBe(one);
    expect(seededTendencyRandom(42, 'sooty', 2)()).not.toBe(one);
  });
});

describe('legacy Agouti anchors', () => {
  it.each([
    ['A+/a', 'A+'],
    ['A+/At', 'A+'],
    ['A/At', 'A'],
    ['A/a', 'A'],
    ['At/a', 'At'],
    ['At/At', 'At'],
    ['a/a', null],
    ['X/a', null],
    ['A', null],
  ])('%s anchors on %s', (pair, allele) => {
    expect(legacyAgoutiAnchorAllele({ A_Agouti: pair })).toBe(allele);
  });

  it('an unreadable genotype has no anchor', () => {
    for (const bad of [null, 'A/a', [], {}, { A_Agouti: 7 }]) {
      expect(legacyAgoutiAnchorAllele(bad)).toBeNull();
    }
  });
});

describe('breed means', () => {
  it('reads four valid means, an unknown one included', () => {
    expect(readBreedTendencyMeans(means)).toEqual({
      values: { bayBlackDistribution: 500, sooty: 420, pangare: 359, flaxen: 380 },
      problems: [],
    });
  });

  it('refuses missing, out-of-range, non-finite or unlabelled means', () => {
    expect(readBreedTendencyMeans(null).problems).toEqual([{ code: 'noBreedMeans' }]);
    for (const bad of [
      { value: 1001, status: 'derived' },
      { value: Number.NaN, status: 'derived' },
      { value: 5, status: 'guess' },
      5,
    ]) {
      expect(readBreedTendencyMeans({ ...means, sooty: bad }).problems).toEqual([
        { code: 'invalidBreedMean', trait: 'sooty' },
      ]);
    }
    expect(readBreedTendencyMeans({ ...means, modelVersion: 2 }).values).toBeNull();
  });
});

describe('the records', () => {
  // Equoria-8xxnf.36. Old contract (Q-DESK-624, 2026-12-11): 1% of bay founders drew restricted points
  // whatever they showed. New contract (owner 2026-12-22): every bay breed rolls Wild Bay itself, so the
  // hidden value follows the horse that is shown.
  it.each(['A/a', 'A/A', 'A/At'])(
    'a founder with %s has restricted points when it shows Wild Bay, never by chance',
    agouti => {
      for (const [colorName, score] of [
        ['Wild Bay', 200],
        ['Standard Bay', 500],
      ]) {
        const built = buildBreedSeedTendencyRecord({
          // Even in a breed with a high black-distribution mean.
          breedMeans: { ...means, bayBlackDistribution: { value: 692, status: 'override' } },
          colorGenotype: { E_Extension: 'E/E', A_Agouti: agouti },
          phenotype: { colorName },
          rng: () => 0.5,
        });
        expect(built.values).toEqual({ bayBlackDistribution: score, sooty: 420, pangare: 359, flaxen: 380 });
      }
      // The first draw is the value itself: a roll under 1% is a low draw, taken again inside the band.
      const rolls = [0.005, 0.5];
      const chance = buildBreedSeedTendencyRecord({
        breedMeans: means,
        colorGenotype: { E_Extension: 'E/E', A_Agouti: agouti },
        rng: () => rolls.shift() ?? 0.9,
      });
      expect(chance.values.bayBlackDistribution).toBe(500);
    },
  );

  it('keeps a chestnut founder with dominant A in its usual band', () => {
    const rolls = [0.005];
    const built = buildBreedSeedTendencyRecord({
      breedMeans: means,
      colorGenotype: { E_Extension: 'e/e', A_Agouti: 'A/a' },
      rng: () => rolls.shift() ?? 0.5,
    });
    expect(built.values.bayBlackDistribution).toBe(500);
  });

  it('a foundation horse with a centred draw has exactly its breed means', () => {
    const built = buildBreedSeedTendencyRecord({
      breedMeans: means,
      colorGenotype: { A_Agouti: 'a/a' },
      rng: () => 0.5,
    });
    // Equoria-8xxnf.9 adds the pigment block beside the four tendencies, and
    // Equoria-8xxnf.13 the ordinary-white and development blocks, and
    // Equoria-8xxnf.16 the hair block; the rest of the record is exactly what
    // slice 4 wrote.
    const { pigment, ordinaryWhite, development, hair, ...slice4 } = built;
    expect(slice4).toEqual(record({ bayBlackDistribution: 500, sooty: 420, pangare: 359, flaxen: 380 }));
    expect(pigment.status).toBe('current');
    expect(ordinaryWhite.status).toBe('current');
    expect(hair.status).toBe('current');
    expect(development.seed).toMatch(/^[0-9a-f]{32}$/);
    expect(readAppearanceTendencyRecord(built).state).toBe('current');
  });

  it('never throws: bad means, a failing random source and garbage all quarantine', () => {
    const failing = () => {
      throw new Error('rng down');
    };
    expect(buildBreedSeedTendencyRecord({ breedMeans: 'x', colorGenotype: null }).status).toBe('quarantined');
    expect(buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng: failing })).toEqual(
      quarantinedTendencyRecord('breedSeed', [{ code: 'buildFailed', message: 'rng down' }]),
    );
    expect(buildInheritedTendencyRecord({ sireTendencies: 7, damTendencies: [] }).status).toBe('quarantined');
    expect(buildLegacySeedTendencyRecord({ horseId: 1, breedMeans: [], colorGenotype: 'x', phenotype: 3 }).status).toBe(
      'quarantined',
    );
  });

  it('a foal averages its parents and varies each tendency independently', () => {
    const sire = record({ bayBlackDistribution: 200, sooty: 800, pangare: 100, flaxen: 600 });
    const dam = record({ bayBlackDistribution: 400, sooty: 600, pangare: 300, flaxen: 600 });
    const rng = seededTendencyRandom('foals', 'test');
    const foals = Array.from(
      { length: 3000 },
      () => buildInheritedTendencyRecord({ sireTendencies: sire, damTendencies: dam, rng }).values,
    );
    for (const trait of appearanceTendencyTraits) {
      const centre = parentAverage(sire.values[trait], dam.values[trait]);
      expect(Math.abs(average(foals.map(foal => foal[trait])) - centre)).toBeLessThan(7);
    }
    const correlation = (x, y) => {
      const xs = foals.map(foal => foal[x]);
      const ys = foals.map(foal => foal[y]);
      const mx = average(xs);
      const my = average(ys);
      const cov = average(xs.map((v, i) => (v - mx) * (ys[i] - my)));
      return cov / Math.sqrt(average(xs.map(v => (v - mx) ** 2)) * average(ys.map(v => (v - my) ** 2)));
    };
    for (const [x, y] of [
      ['sooty', 'flaxen'],
      ['bayBlackDistribution', 'pangare'],
      ['sooty', 'pangare'],
    ]) {
      expect(Math.abs(correlation(x, y))).toBeLessThan(0.06);
    }
  });

  it('a parent without a current record quarantines the foal, naming that parent', () => {
    const parent = record({ bayBlackDistribution: 1, sooty: 1, pangare: 1, flaxen: 1 });
    expect(buildInheritedTendencyRecord({ sireTendencies: parent, damTendencies: null })).toEqual(
      quarantinedTendencyRecord('inherited', [{ code: 'parentNotCurrent', parent: 'dam', state: 'missing' }]),
    );
  });

  it('the reader names every state and catches a malformed record', () => {
    expect(readAppearanceTendencyRecord(undefined).state).toBe('missing');
    expect(readAppearanceTendencyRecord(quarantinedTendencyRecord('legacySeed', [])).state).toBe('quarantined');
    const good = record({ bayBlackDistribution: 1, sooty: 2, pangare: 3, flaxen: 4 });
    for (const bad of [
      { ...good, recordVersion: 2 },
      { ...good, status: 'converted' },
      { ...good, provenance: { kind: 'guess' } },
      { ...good, values: { ...good.values, sooty: 1001 } },
      { ...good, values: { ...good.values, sooty: 2.5 } },
      { ...good, values: { ...good.values, extra: 1 } },
      { ...good, status: 'quarantined' },
      { ...good, secret: true },
      [],
    ]) {
      expect(readAppearanceTendencyRecord(bad).state).toBe('unreadable');
    }
  });
});

describe('seeding horses that existed before slice 4', () => {
  const seed = (horseId, colorGenotype, modifiers, colorName = 'Bay') =>
    buildLegacySeedTendencyRecord({ horseId, breedMeans: means, colorGenotype, phenotype: { colorName, modifiers } });

  it('is deterministic: the same horse always gets the same record', () => {
    expect(seed(77, { A_Agouti: 'A/a' }, {})).toEqual(seed(77, { A_Agouti: 'A/a' }, {}));
    expect(seed(77, { A_Agouti: 'A/a' }, {}).provenance).toEqual({ kind: 'legacySeed' });
  });

  it('A+ horses sit below A horses, A below At, each inside its band', () => {
    const ids = Array.from({ length: 400 }, (_, i) => i + 1);
    const spread = allele => ids.map(id => seed(id, { A_Agouti: `${allele}/a` }, {}).values.bayBlackDistribution);
    const [low, mid, high] = ['A+', 'A', 'At'].map(spread);
    expect(Math.max(...low)).toBeLessThanOrEqual(349);
    expect(Math.min(...mid)).toBeGreaterThanOrEqual(350);
    expect(Math.max(...mid)).toBeLessThanOrEqual(650);
    expect(Math.min(...high)).toBeGreaterThanOrEqual(651);
    expect(average(low)).toBeLessThan(average(mid));
    expect(average(mid)).toBeLessThan(average(high));
  });

  it('a true flag seeds the upper part and a false one the lower part', () => {
    for (let id = 1; id <= 200; id++) {
      const up = seed(id, null, { isSooty: true, hasPangare: true }).values;
      const down = seed(id, null, { isSooty: false, hasPangare: false }).values;
      expect(up.sooty).toBeGreaterThanOrEqual(420);
      expect(up.pangare).toBeGreaterThanOrEqual(359);
      expect(down.sooty).toBeLessThanOrEqual(420);
      expect(down.pangare).toBeLessThanOrEqual(359);
    }
  });

  it('flaxen false is evidence only on a base chestnut', () => {
    const chestnut = Array.from(
      { length: 200 },
      (_, i) => seed(i, null, { isFlaxen: false }, 'Liver Chestnut').values.flaxen,
    );
    const bay = Array.from({ length: 200 }, (_, i) => seed(i, null, { isFlaxen: false }, 'Bay').values.flaxen);
    expect(Math.max(...chestnut)).toBeLessThanOrEqual(380);
    expect(bay.some(value => value > 380)).toBe(true);
    expect(seed(5, null, { isFlaxen: true }, 'Chestnut').values.flaxen).toBeGreaterThanOrEqual(380);
  });

  it('a/a, an unreadable genotype or no flags use the whole breed distribution', () => {
    const values = Array.from({ length: 300 }, (_, i) => seed(i, i % 2 ? { A_Agouti: 'a/a' } : 'corrupt', null).values);
    for (const trait of ['bayBlackDistribution', 'sooty']) {
      const list = values.map(v => v[trait]);
      expect(Math.abs(average(list) - means[trait].value)).toBeLessThan(15);
      expect(list.some(v => v > means[trait].value) && list.some(v => v < means[trait].value)).toBe(true);
    }
  });
});

// Codex slice 4 review: a record from another model version is not current,
// and a foal born before its parents had records is finished by the backfill.
describe('model version and foals waiting for their parents', () => {
  const parent = values => record(values);
  const sire = parent({ bayBlackDistribution: 200, sooty: 800, pangare: 100, flaxen: 600 });
  const dam = parent({ bayBlackDistribution: 400, sooty: 600, pangare: 300, flaxen: 640 });

  it('only the current model version is readable, so another version never breeds', () => {
    for (const modelVersion of [99, 2, 0, '1', null]) {
      const other = { ...sire, modelVersion };
      expect(readAppearanceTendencyRecord(other).state).toBe('unreadable');
      expect(buildInheritedTendencyRecord({ sireTendencies: other, damTendencies: dam })).toEqual(
        quarantinedTendencyRecord('inherited', [{ code: 'parentNotCurrent', parent: 'sire', state: 'unreadable' }]),
      );
    }
  });

  it('awaitsParentTendencies is true only for a foal quarantined for want of parent records', () => {
    const waiting = buildInheritedTendencyRecord({ sireTendencies: null, damTendencies: null });
    expect(awaitsParentTendencies(waiting)).toBe(true);
    expect(awaitsParentTendencies(buildInheritedTendencyRecord({ sireTendencies: sire, damTendencies: dam }))).toBe(
      false,
    );
    expect(awaitsParentTendencies(quarantinedTendencyRecord('inherited', []))).toBe(false);
    expect(awaitsParentTendencies(quarantinedTendencyRecord('inherited', [{ code: 'buildFailed' }]))).toBe(false);
    expect(
      awaitsParentTendencies(
        quarantinedTendencyRecord('inherited', [...waiting.problems, { code: 'buildFailed', message: 'x' }]),
      ),
    ).toBe(false);
    expect(awaitsParentTendencies(quarantinedTendencyRecord('legacySeed', waiting.problems))).toBe(false);
    expect(awaitsParentTendencies(null)).toBe(false);
    expect(awaitsParentTendencies({ ...waiting, modelVersion: 2 })).toBe(false);
  });

  it('the late record follows the birth rule with draws hashed from the foal id', () => {
    const late = buildLateInheritedTendencyRecord({ horseId: 4242, sireTendencies: sire, damTendencies: dam });
    expect(late.status).toBe('current');
    expect(late.provenance).toEqual({ kind: 'inherited' });
    for (const trait of appearanceTendencyTraits) {
      const centre = parentAverage(sire.values[trait], dam.values[trait]);
      expect(late.values[trait]).toBe(drawTendencyAround(centre, seededTendencyRandom(4242, trait)));
    }
    expect(buildLateInheritedTendencyRecord({ horseId: 4242, sireTendencies: sire, damTendencies: dam })).toEqual(late);
    expect(
      buildLateInheritedTendencyRecord({ horseId: 4243, sireTendencies: sire, damTendencies: dam }).values,
    ).not.toEqual(late.values);
  });

  it('a parent still without a record leaves the foal waiting', () => {
    const still = buildLateInheritedTendencyRecord({ horseId: 7, sireTendencies: sire, damTendencies: undefined });
    expect(still).toEqual(
      quarantinedTendencyRecord('inherited', [{ code: 'parentNotCurrent', parent: 'dam', state: 'missing' }]),
    );
    expect(awaitsParentTendencies(still)).toBe(true);
  });
});

// Equoria-8xxnf.37 (owner Q-DESK-1098): Wild Bay foals of two ordinary bays are rare, seal brown ones as
// common as in the live game, and no foal leaves the bands its breed has.
describe('a foal’s black distribution', () => {
  const everyBand = profiles.get('Thoroughbred').allowedAlleles.A_Agouti;
  const parentWith = value => record({ bayBlackDistribution: value, sooty: 400, pangare: 300, flaxen: 300 });

  // 20,000 foals: the sampling errors are under 0.08 and 0.14 points, and the expected shares are over six of
  // them inside both limits. The third share needs far fewer.
  it.each(['Thoroughbred', 'Morgan', 'American Saddlebred'])('%s: how often each kind of bay is born', breed => {
    const { appearanceTendencyMeans, allowedAlleles } = profiles.get(breed);
    const rng = seededRng(3701);
    const parents = colorName =>
      Array.from({ length: 400 }, () =>
        buildBreedSeedTendencyRecord({
          breedMeans: appearanceTendencyMeans,
          colorGenotype: { E_Extension: 'E/E', A_Agouti: 'A/A' },
          phenotype: { colorName },
          rng,
        }),
      ).map(({ values }) => record(values));
    const pick = list => list[Math.floor(rng() * list.length)];
    const shares = (sires, dams, count) => {
      const seen = { 'A+': 0, A: 0, At: 0 };
      for (let i = 0; i < count; i++) {
        const { values } = buildInheritedTendencyRecord({
          sireTendencies: pick(sires),
          damTendencies: pick(dams),
          allowedAgoutiPairs: allowedAlleles.A_Agouti,
          rng,
        });
        seen[agoutiBandOf(values.bayBlackDistribution)] += 100 / count;
      }
      return seen;
    };
    const ordinary = parents('Standard Bay');
    const fromOrdinary = shares(ordinary, ordinary, 20000);
    expect(fromOrdinary['A+']).toBeGreaterThan(0.6);
    expect(fromOrdinary['A+']).toBeLessThan(1.6);
    expect(fromOrdinary.At).toBeGreaterThan(2.5);
    expect(fromOrdinary.At).toBeLessThan(5);
    expect(shares(parents('Wild Bay'), ordinary, 2000)['A+']).toBeGreaterThan(35);
  });

  it('keeps a rare value only when its roll says so, and always when a parent has one', () => {
    const wildDraw = 0.02;
    const draw = (sireValue, rolls, allowedAgoutiPairs = everyBand) =>
      drawInheritedBlackDistribution({
        sireValue,
        damValue: 500,
        allowedAgoutiPairs,
        rng: () => rolls.shift() ?? 0.5,
      });
    expect(agoutiBandOf(draw(500, [wildDraw, 0.01]))).toBe('A+');
    expect(draw(500, [wildDraw, 0.99])).toBe(500);
    expect(agoutiBandOf(draw(300, [wildDraw, 0.99]))).toBe('A+');
    expect(agoutiBandOf(draw(500, [1 - wildDraw, 0.01]))).toBe('At');
    expect(draw(500, [1 - wildDraw, 0.99])).toBe(500);
    expect(agoutiBandOf(draw(700, [1 - wildDraw, 0.99]))).toBe('At');
    // A breed without the band never keeps it, whatever the roll or the parent.
    expect(agoutiBandOf(draw(300, [wildDraw, 0.01], ['a/a', 'A/a', 'A/A', 'At/a']))).toBe('A');
    // A breed without ordinary bays has nowhere else to go, so nothing is held back.
    expect(agoutiBandOf(draw(500, [1 - wildDraw, 0.99], ['a/a', 'At/a']))).toBe('At');
  });

  it.each([null, undefined, '', '200', false, [], [200], Number.NaN])('%p is not a score, so it has no band', value => {
    expect(agoutiBandOf(value)).toBeNull();
  });

  it.each([
    [0, 'A+'],
    [349, 'A+'],
    [350, 'A'],
    [650, 'A'],
    [651, 'At'],
    [1000, 'At'],
    [-1, null],
    [1001, null],
  ])('a score of %i is in band %s', (value, band) => {
    expect(agoutiBandOf(value)).toBe(band);
  });

  it('a foal born late gets its bands and its shares by the same rule', () => {
    const sire = parentWith(500);
    const dam = parentWith(500);
    const seen = { 'A+': 0, A: 0, At: 0 };
    for (let horseId = 1; horseId <= 2000; horseId++) {
      const late = buildLateInheritedTendencyRecord({
        horseId,
        sireTendencies: sire,
        damTendencies: dam,
        allowedAgoutiPairs: ['a/a', 'A/a', 'A/A', 'At/a'],
      });
      expect(late.values.bayBlackDistribution).toBe(
        drawInheritedBlackDistribution({
          sireValue: 500,
          damValue: 500,
          allowedAgoutiPairs: ['a/a', 'A/a', 'A/A', 'At/a'],
          rng: seededTendencyRandom(horseId, 'bayBlackDistribution'),
        }),
      );
      seen[agoutiBandOf(late.values.bayBlackDistribution)] += 1;
    }
    expect(seen['A+']).toBe(0);
    expect(seen.At).toBeGreaterThan(0);
    expect(seen.At).toBeLessThan(120);
  });

  it('a foal whose every band draw fails still has a value in the right band', () => {
    // One usable first draw, then a source that never fits any band again.
    const stuckAfter = (first, tail) => () => first.shift() ?? tail;
    const [tooLow, tooHigh] = [1e-12, 1 - 1e-12];
    const draw = (parents, allowedAgoutiPairs, rng) =>
      drawInheritedBlackDistribution({ sireValue: parents, damValue: parents, allowedAgoutiPairs, rng });
    expect(draw(500, everyBand, stuckAfter([0.999, 0.99], tooHigh))).toBe(500);
    expect(draw(300, ['a/a', 'A/a'], stuckAfter([0.5], tooHigh))).toBe(500);
    expect(draw(100, ['a/a', 'At/a'], stuckAfter([0.5], tooLow))).toBe(800);
    // A band the parents' average cannot reach is drawn around the band itself, not piled on one value.
    const far = Array.from({ length: 40 }, (_, i) => draw(0, ['a/a', 'At/a'], seededTendencyRandom(i, 'far')));
    expect(far.every(value => value >= 651)).toBe(true);
    expect(new Set(far).size).toBeGreaterThan(20);
  });
});

describe('a foal’s hidden sooty, pangare and flaxen follow the coat it shows', () => {
  const parent = { bayBlackDistribution: 500, sooty: 400, pangare: 450, flaxen: 420 };
  const parents = { sireTendencies: record(parent), damTendencies: record(parent) };
  const shows = (isSooty, hasPangare, isFlaxen, colorName = 'Standard Chestnut') => ({
    colorName,
    modifiers: { isSooty, hasPangare, isFlaxen },
  });
  const foals = (count, seed) => {
    const rng = seededRng(seed);
    return Array.from({ length: count }, () => buildInheritedTendencyRecord({ ...parents, rng }));
  };

  it('puts each on the side of 500 its flag says and changes nothing else', () => {
    const rng = seededRng(3702);
    for (const foal of foals(200, 3703)) {
      const before = JSON.parse(JSON.stringify(foal));
      const up = withFlaggedTendencies(foal, { ...parents, phenotype: shows(true, true, true), rng });
      const down = withFlaggedTendencies(foal, { ...parents, phenotype: shows(false, false, false), rng });
      for (const trait of ['sooty', 'pangare', 'flaxen']) {
        expect(up.values[trait]).toBeGreaterThanOrEqual(500);
        expect(down.values[trait]).toBeLessThan(500);
        // A value that already agrees is kept.
        expect([up.values[trait], down.values[trait]]).toContain(foal.values[trait]);
      }
      const { bayBlackDistribution } = foal.values;
      expect(up).toEqual({ ...foal, values: { ...up.values, bayBlackDistribution } });
      expect(foal).toEqual(before);
      expect(readAppearanceTendencyRecord(up).state).toBe('current');
    }
  });

  it('flaxen says nothing on a bay, and missing flags say nothing at all', () => {
    const rng = seededRng(3704);
    for (const foal of foals(50, 3705)) {
      const bay = withFlaggedTendencies(foal, { ...parents, phenotype: shows(true, true, false, 'Standard Bay'), rng });
      expect(bay.values.flaxen).toBe(foal.values.flaxen);
      for (const phenotype of [null, {}, { colorName: 'Standard Chestnut' }]) {
        expect(withFlaggedTendencies(foal, { ...parents, phenotype, rng })).toEqual(foal);
      }
    }
  });

  it('leaves a trait alone when its breed average does not stand for the share that shows it', () => {
    const rng = seededRng(3706);
    for (const foal of foals(50, 3707)) {
      const phenotype = shows(true, true, true);
      const kept = withFlaggedTendencies(foal, { ...parents, phenotype, breedMeans: means, rng });
      expect(kept.values.sooty).toBeGreaterThanOrEqual(500);
      expect(kept.values.pangare).toBe(foal.values.pangare);
      expect(kept.values.flaxen).toBe(foal.values.flaxen);
    }
  });

  it('never throws and never loses a record: a failing draw or an unusable parent keeps it as it was', () => {
    const [foal] = foals(1, 3708);
    const phenotype = shows(!(foal.values.sooty >= 500), true, true);
    const failing = () => {
      throw new Error('rng down');
    };
    expect(withFlaggedTendencies(foal, { ...parents, phenotype, rng: failing })).toEqual(foal);
    expect(withFlaggedTendencies(foal, { ...parents, damTendencies: null, phenotype })).toEqual(foal);
    const quarantined = quarantinedTendencyRecord('inherited', []);
    expect(withFlaggedTendencies(quarantined, { ...parents, phenotype })).toEqual(quarantined);
    // A side the parents' average cannot reach gives its nearest edge, so the record still fits the coat.
    const high = record({ ...parent, sooty: 1000 });
    const far = withFlaggedTendencies(record({ ...parent, sooty: 950 }), {
      sireTendencies: high,
      damTendencies: high,
      phenotype: shows(false, false, false),
      rng: () => 0.4,
    });
    expect(readAppearanceTendencyRecord(far).state).toBe('current');
    expect(far.values.sooty).toBe(499);
  });
});

// The live flag rule (inheritMarkings) and the hidden values together, five generations of random pairs.
describe('five generations do not move a breed’s hidden averages', () => {
  const flags = { sooty: 'isSooty', pangare: 'hasPangare', flaxen: 'isFlaxen' };
  const colorName = 'Standard Chestnut';
  const meansOf = herd =>
    Object.fromEntries(
      Object.keys(flags).map(trait => [trait, average(herd.map(horse => horse.record.values[trait]))]),
    );

  function generations(breed, size, seed) {
    const profile = profiles.get(breed);
    const breedMeans = profile.appearanceTendencyMeans;
    const rng = seededRng(seed);
    let herd = Array.from({ length: size }, () => {
      const { modifiers } = inheritMarkings({}, {}, profile, colorName, rng);
      const phenotype = { colorName, modifiers };
      const { values } = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: null, phenotype, rng });
      return { phenotype, record: record(values) };
    });
    const start = meansOf(herd);
    for (let generation = 0; generation < 5; generation++) {
      const parents = herd;
      herd = Array.from({ length: size }, () => {
        const sire = parents[Math.floor(rng() * size)];
        const dam = parents[Math.floor(rng() * size)];
        const { modifiers } = inheritMarkings(sire.phenotype, dam.phenotype, profile, colorName, rng);
        const phenotype = { colorName, modifiers };
        const from = { sireTendencies: sire.record, damTendencies: dam.record, rng };
        const { values } = withFlaggedTendencies(buildInheritedTendencyRecord(from), {
          ...from,
          phenotype,
          breedMeans,
        });
        return { phenotype, record: record(values) };
      });
    }
    return { start, end: meansOf(herd), herd };
  }

  // 6,000 horses a generation: the averages move by 27 at most in a very large herd, and the sampling error
  // after five generations is under 4, so 40 is more than three of them away.
  it.each(['Morgan', 'Thoroughbred', 'Arabian'])('%s stays within 40 of the start', breed => {
    const { start, end, herd } = generations(breed, 6000, 3709);
    for (const [trait, flag] of Object.entries(flags)) {
      expect(`${trait} ${Math.abs(end[trait] - start[trait]) < 40}`).toBe(`${trait} true`);
      expect(herd.every(h => h.record.values[trait] >= 500 === h.phenotype.modifiers[flag])).toBe(true);
    }
  });

  // An average at the very end of the scale cannot hold: every draw lands on its inner side, so the herd starts
  // about 80 inside the end and moves further in. It must stay well on its own side of 500.
  it('a breed where all or none show a trait stays clearly on its side', () => {
    const none = generations('Abaga', 1500, 3710);
    const all = generations('Exmoor pony', 1500, 3711);
    expect(none.start.sooty).toBeGreaterThan(60);
    expect(none.start.sooty).toBeLessThan(100);
    expect(none.end.sooty).toBeLessThan(250);
    expect(all.start.pangare).toBeGreaterThan(900);
    expect(all.end.pangare).toBeGreaterThan(750);
  });
});
// throwaway: run by name for Equoria-lvdh1
