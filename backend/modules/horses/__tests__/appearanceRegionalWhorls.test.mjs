import { buildBreedSeedTendencyRecord, readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { describe, expect, it } from '@jest/globals';
import {
  founderRegionalWhorls,
  inheritRegionalWhorls,
  observeRegionalWhorls,
  seededRegionalWhorlRandom,
} from '../services/appearanceRegionalWhorls.mjs';

const founder = id => founderRegionalWhorls('Andalusian', id);
const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const variance = values => {
  const mean = average(values);
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
};

// PRE Table 4 body-neck estimates. Founder breeding-value variance is h²;
// an outbred sibling group's Mendelian-sampling variance is h² / 2.
const founderVarianceByTrait = Object.freeze({
  circularRight: 0.89,
  circularLeft: 0.832,
  circularCenter: 0.88,
  linearRight: 0.636,
  linearLeft: 0.442,
  linearCenter: 0.636,
});
const siblingVarianceByTrait = Object.freeze({
  circularRight: 0.445,
  circularLeft: 0.416,
  circularCenter: 0.44,
  linearRight: 0.318,
  linearLeft: 0.221,
  linearCenter: 0.318,
});
const table2Counts = Object.freeze({
  circular: Object.freeze([38712, 37335, 38757, 38252, 2019]),
  linear: Object.freeze([18910, 24325, 18906, 18571, 16671]),
});

function presenceCounts(blocks) {
  const counts = { circular: [0, 0, 0, 0, 0], linear: [0, 0, 0, 0, 0] };
  for (const block of blocks) {
    const regions = observeRegionalWhorls(block);
    for (const kind of Object.keys(counts)) {
      const { right, center, left } = regions[kind];
      [right, center, left, right && left, !right && !center && !left].forEach((flag, index) => {
        counts[kind][index] += Number(flag);
      });
    }
  }
  return counts;
}

function expectTable2Rates(counts, n) {
  for (const kind of Object.keys(table2Counts)) {
    table2Counts[kind].forEach((count, index) => {
      const p = count / 43398;
      expect(Math.abs(counts[kind][index] / n - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / n));
    });
  }
}

describe('Equoria-8xxnf.44 | body and neck whorls', () => {
  it('pins the v1 replay stream to the regional model, not the unrelated hair-model version', () => {
    const rng = seededRegionalWhorlRandom(1, 'circularRight');
    expect([rng(), rng(), rng()]).toEqual([0.7567009424092248, 0.9314766776515171, 0.933990660472773]);
  });

  it('keeps unsourced populations unknown, including the Abyssinian', () => {
    for (const name of ['Abyssinian', 'Spanish Mustang', 'Andalusian cross', undefined, 'constructor']) {
      expect(founderRegionalWhorls(name, 1)).toBeNull();
    }
    expect(inheritRegionalWhorls(3, founder(1), null)).toBeNull();
    expect(inheritRegionalWhorls(3, null, founder(1))).toBeNull();
    expect(inheritRegionalWhorls(3, null, null)).toBeNull();
    expect(observeRegionalWhorls(null)).toBeNull();
    expect(() => founder(null)).toThrow();
  });

  it('keeps PRE full siblings centered on their parents without cloning them', () => {
    const sire = founder(1);
    const dam = founder(2);
    const siblings = Array.from({ length: 600 }, (_, index) => inheritRegionalWhorls(100001 + index, sire, dam));

    expect(new Set(siblings.map(sibling => JSON.stringify(sibling.breedingValues))).size).toBe(siblings.length);
    expect(new Set(siblings.map(sibling => JSON.stringify(observeRegionalWhorls(sibling)))).size).toBeGreaterThan(1);
    for (const key of Object.keys(sire.breedingValues)) {
      const parentalCenter = (sire.breedingValues[key] + dam.breedingValues[key]) / 2;
      expect(Math.abs(average(siblings.map(sibling => sibling.breedingValues[key])) - parentalCenter)).toBeLessThan(
        0.06,
      );
    }
  });

  it('pins PRE founder breeding-value spread to the six Table 4 estimates', () => {
    const founders = Array.from({ length: 12000 }, (_, index) => founder(index + 1));
    for (const [key, expectedVariance] of Object.entries(founderVarianceByTrait)) {
      expect(Math.abs(variance(founders.map(block => block.breedingValues[key])) - expectedVariance)).toBeLessThan(
        0.025,
      );
    }
  });

  it('pins outbred sibling spread to half of each Table 4 estimate', () => {
    const sire = founder(1);
    const dam = founder(2);
    const siblings = Array.from({ length: 12000 }, (_, index) => inheritRegionalWhorls(100001 + index, sire, dam));
    for (const [key, expectedVariance] of Object.entries(siblingVarianceByTrait)) {
      const parentalCenter = (sire.breedingValues[key] + dam.breedingValues[key]) / 2;
      const deviations = siblings.map(block => block.breedingValues[key] - parentalCenter);
      expect(Math.abs(variance(deviations) - expectedVariance)).toBeLessThan(0.02);
    }
  });

  it('replays a birth after serialization and ignores parental residuals', () => {
    const sire = founder(1);
    const dam = founder(2);
    const foal = inheritRegionalWhorls(3, sire, dam);
    expect(foal).toEqual(inheritRegionalWhorls(3, dam, sire));
    expect(observeRegionalWhorls(JSON.parse(JSON.stringify(foal)))).toEqual(observeRegionalWhorls(foal));
    expect(foal.residuals).not.toEqual(inheritRegionalWhorls(4, sire, dam).residuals);
    expect(inheritRegionalWhorls(3, { ...sire, residuals: dam.residuals }, dam)).toEqual(foal);
    const fixed = inheritRegionalWhorls(3, sire, dam, { sireInbreeding: 1, damInbreeding: 1 });
    for (const key of Object.keys(sire.breedingValues)) {
      expect(fixed.breedingValues[key]).toBeCloseTo((sire.breedingValues[key] + dam.breedingValues[key]) / 2, 8);
    }
  });

  it('never interprets unsupported versions or incomplete or nonfinite detail', () => {
    const good = founder(1);
    for (const bad of [
      { ...good, version: 2 },
      { ...good, residuals: {} },
      { ...good, breedingValues: { ...good.breedingValues, circularRight: NaN } },
    ]) {
      expect(observeRegionalWhorls(bad)).toBeNull();
      expect(inheritRegionalWhorls(3, good, bad)).toBeNull();
    }
  });

  it('matches PRE Table 2 presence, bilateral overlap and absence across seeded founders', () => {
    const n = 12000;
    expectTable2Rates(presenceCounts(Array.from({ length: n }, (_, index) => founder(index + 1))), n);
  });

  it('keeps one seeded PRE foal generation near the Table 2 rates', () => {
    const n = 12000;
    const foals = Array.from({ length: n }, (_, index) =>
      inheritRegionalWhorls(24001 + index, founder(index + 1), founder(12001 + index)),
    );
    expectTable2Rates(presenceCounts(foals), n);
  });
});

it('reads legacy hair unchanged and isolates bad regional data without mutating the source', () => {
  const legacy = buildBreedSeedTendencyRecord({
    breedMeans: {
      modelVersion: 1,
      bayBlackDistribution: { value: 500, status: 'derived' },
      sooty: { value: 420, status: 'derived' },
      pangare: { value: 359, status: 'unknown' },
      flaxen: { value: 380, status: 'override' },
    },
    rng: () => 0.5,
  });
  expect(legacy.status).toBe('current');
  expect(legacy.hair.status).toBe('current');
  expect(readAppearanceTendencyRecord(legacy).record).toBe(legacy);
  const full = { ...legacy, regionalWhorls: founder(10) };
  expect(readAppearanceTendencyRecord(full).record).toBe(full);
  for (const regionalWhorls of [
    null,
    { ...full.regionalWhorls, version: 42 },
    { ...full.regionalWhorls, unexpected: true },
    { ...full.regionalWhorls, cohort: 'other' },
  ]) {
    const stored = Object.freeze({ ...legacy, regionalWhorls });
    const read = readAppearanceTendencyRecord(stored);
    expect(read.state).toBe('current');
    expect(read.record).toEqual(legacy);
    expect(read.ignoredRegionalWhorls).toHaveLength(1);
    expect(stored).toHaveProperty('regionalWhorls');
  }
});
