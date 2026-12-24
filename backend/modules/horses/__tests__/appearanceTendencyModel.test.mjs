/**
 * Genetics slice 4 (owner rulings q417, q418, q438, q439): the arithmetic and
 * the stored record of the four hidden appearance tendencies. Pure: no
 * database. Every random source is seeded, so every assertion is exact or a
 * bound that a fixed sequence always meets.
 */

import { describe, it, expect } from '@jest/globals';
import {
  appearanceTendencyTraits,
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
} from '../services/appearanceTendencyRecord.mjs';

const means = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 420, status: 'derived' },
  pangare: { value: 359, status: 'unknown' },
  flaxen: { value: 380, status: 'override' },
};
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
