/**
 * appearanceMeiosis.test.mjs
 *
 * Equoria-8xxnf.11 (owner ruling Q-GEN-LINKAGE): phase-aware meiosis under the
 * curated, versioned recombination map (spec PHASED_MAP, here `phasedMap`).
 * Known KIT cis haplotypes travel whole, crossovers follow the sourced map,
 * a heterozygous tobiano inversion suppresses crossovers inside it, and
 * unresolved phase is never guessed. Pure functions, real registry and map,
 * seeded RNG so every statistical bound is checked on one reproducible sample.
 */

import { describe, it, expect } from '@jest/globals';
import { gameteDistribution, parentChromosomeCopies, produceGameteCopy } from '../services/appearanceMeiosis.mjs';
import {
  geneticPositionCm,
  haldaneRecombinationFraction,
  inversionIntervals,
  linkageModes,
  mappedChromosomes,
  recombinationMapSource,
  recombinationMapVersion,
  sitePositionBp,
} from '../services/appearanceRecombinationMap.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const mode = linkageModes.phasedMap;

function call(variantId, phaseQuality = 'STATISTICAL') {
  return { variantId, phaseQuality, ...registryCallRepresentation(variantId) };
}

function copies(a, b) {
  return [a.map(id => call(id)), b.map(id => call(id))];
}

function ids(copy) {
  return copy.map(c => c.variantId).sort();
}

/**
 * Share of recombinant gametes for two variants the parent carries in trans
 * (on different copies): a recombinant carries both or neither.
 */
function recombinantShare(parentCopies, chromosomeId, first, second, n, seed) {
  const rng = seededRng(seed);
  let recombinant = 0;
  for (let i = 0; i < n; i++) {
    const got = ids(produceGameteCopy(parentCopies, chromosomeId, rng, { mode }));
    if (got.includes(first) === got.includes(second)) {
      recombinant++;
    }
  }
  return recombinant / n;
}

describe('recombination map version 1', () => {
  it('records its version and its sourced, sex-averaged EquCab3.0 map', () => {
    expect(recombinationMapVersion).toBe(1);
    expect(recombinationMapSource.citation).toMatch(/10\.1111\/age\.12898/);
    expect(recombinationMapSource.dataUrl).toBe('https://osf.io/e72ah');
    expect(recombinationMapSource.assembly).toBe('EquCab3.0');
    expect(recombinationMapSource.sexModel).toBe('sexAveraged');
  });

  it('has a sourced position for every site on every chromosome with two or more sites', () => {
    const sites = new Map();
    for (const entry of Object.values(variantRegistry)) {
      const bp = entry.chromosome === null ? null : sitePositionBp(entry.variantId);
      if (bp !== null) {
        sites.set(entry.chromosome, new Set([...(sites.get(entry.chromosome) ?? []), bp]));
      }
    }
    const multiSite = [...sites].filter(([, set]) => set.size > 1).map(([c]) => c);
    expect(multiSite.sort()).toEqual([...mappedChromosomes].sort());
    const gaps = Object.values(variantRegistry)
      .filter(e => multiSite.includes(e.chromosome))
      .filter(e => geneticPositionCm(e.variantId) === null)
      .map(e => e.variantId);
    expect(gaps).toEqual([]);
  });

  it('reads both sexes from the same sex-averaged positions', () => {
    expect(geneticPositionCm('MC1R_e', { sex: 'XX' })).toBe(geneticPositionCm('MC1R_e', { sex: 'XY' }));
    expect(geneticPositionCm('MC1R_e')).toBeCloseTo(46.246119, 6);
    expect(geneticPositionCm('KIT_W20')).toBeCloseTo(81.624415, 6);
  });

  it('places tobiano at its KIT-side breakpoint and records the inverted interval', () => {
    expect(sitePositionBp('KIT_TO')).toBe(79471993);
    expect(inversionIntervals('ECA3')).toEqual([{ variantId: 'KIT_TO', startCm: 48.915544, endCm: 81.606934 }]);
  });

  it('uses the Haldane map function', () => {
    expect(haldaneRecombinationFraction(0)).toBe(0);
    expect(haldaneRecombinationFraction(50)).toBeCloseTo(0.5 * (1 - Math.exp(-1)), 12);
  });
});

describe('produceGameteCopy (phasedMap)', () => {
  it('refuses any mode but phasedMap', () => {
    expect(() => produceGameteCopy(copies(['MC1R_e'], []), 'ECA3', seededRng(1), {})).toThrow(/mode/);
    expect(() =>
      produceGameteCopy(copies(['MC1R_e'], []), 'ECA3', seededRng(1), {
        mode: 'preservePhaseNoCrossover',
      }),
    ).toThrow(/mode/);
  });

  it('passes either copy of a single heterozygous site half the time', () => {
    const rng = seededRng(11);
    let carriers = 0;
    for (let i = 0; i < 4000; i++) {
      carriers += produceGameteCopy(copies(['SLC36A1_Ch'], []), 'ECA14', rng, { mode }).length;
    }
    expect(carriers / 4000).toBeGreaterThan(0.47);
    expect(carriers / 4000).toBeLessThan(0.53);
  });

  it('recombines MC1R and KIT at the mapped rate when no inversion is heterozygous', () => {
    const expected = haldaneRecombinationFraction(81.624415 - 46.246119);
    const share = recombinantShare(copies(['MC1R_e'], ['KIT_W20']), 'ECA3', 'MC1R_e', 'KIT_W20', 10000, 21);
    expect(expected).toBeCloseTo(0.2536, 3);
    expect(Math.abs(share - expected)).toBeLessThan(0.015);
  });

  it('suppresses crossovers inside the tobiano inversion in a heterozygous parent', () => {
    const outside = 48.915544 - 46.246119;
    const expected = haldaneRecombinationFraction(outside);
    const share = recombinantShare(copies(['MC1R_e'], ['KIT_TO']), 'ECA3', 'MC1R_e', 'KIT_TO', 20000, 22);
    expect(Math.abs(share - expected)).toBeLessThan(0.006);
    // KIT variants just outside the breakpoint follow tobiano almost always.
    const withKit = recombinantShare(copies(['MC1R_e'], ['KIT_TO', 'KIT_SB1']), 'ECA3', 'MC1R_e', 'KIT_SB1', 20000, 23);
    expect(Math.abs(withKit - expected)).toBeLessThan(0.006);
  });

  it('recombines normally across the interval when both copies carry tobiano', () => {
    const expected = haldaneRecombinationFraction(81.624415 - 46.246119);
    const share = recombinantShare(
      copies(['MC1R_e', 'KIT_TO'], ['KIT_TO', 'KIT_W20']),
      'ECA3',
      'MC1R_e',
      'KIT_W20',
      10000,
      24,
    );
    expect(Math.abs(share - expected)).toBeLessThan(0.015);
  });

  // These partners sit only 0.0005 to 0.03 cM apart, so a crossover between them
  // is a one-in-thousands event that a few thousand ordinary draws would almost
  // never show. Two checks make a split impossible to miss: the exact gamete
  // distribution (every gamete of positive probability must carry the haplotype
  // whole) and a generator that forces a crossover wherever the map allows one.
  const forcedCrossover = () => 0;

  it.each([
    [['KIT_W20', 'KIT_W22'], ['KIT_SB1']],
    [['KIT_W17_E667D', 'KIT_W17_L674P'], ['MC1R_e']],
    [['KIT_W32', 'KIT_W35'], ['KIT_TO']],
    [['KIT_W35', 'KIT_W37'], ['KIT_TO']],
  ])('never splits the known cis haplotype %p', (haplotype, other) => {
    const parent = copies(haplotype, other);
    const exact = gameteDistribution(parent, 'ECA3', { mode });
    expect(exact.length).toBeGreaterThan(1);
    for (const gamete of exact) {
      const carried = haplotype.filter(id => gamete.variantIds.includes(id)).length;
      expect([0, haplotype.length]).toContain(carried);
    }
    const forced = ids(produceGameteCopy(parent, 'ECA3', forcedCrossover, { mode }));
    expect([0, haplotype.length]).toContain(haplotype.filter(id => forced.includes(id)).length);
    const rng = seededRng(31);
    for (let i = 0; i < 3000; i++) {
      const got = ids(produceGameteCopy(parent, 'ECA3', rng, { mode }));
      expect([0, haplotype.length]).toContain(haplotype.filter(id => got.includes(id)).length);
    }
  });

  it('crosses over between partners that are not a known cis haplotype (the checks above can fail)', () => {
    // W32 and W37 are both cis partners of W35 but not of each other; apart on
    // two copies they are two sites, and the forced crossover separates them.
    const parent = copies(['KIT_W32'], ['KIT_W37']);
    const forced = ids(produceGameteCopy(parent, 'ECA3', forcedCrossover, { mode }));
    expect(forced).toEqual(['KIT_W32', 'KIT_W37']);
    const exact = gameteDistribution(parent, 'ECA3', { mode });
    expect(exact.length).toBe(4);
    expect(exact.some(g => g.variantIds.length === 2)).toBe(true);
    expect(exact.some(g => g.variantIds.length === 0)).toBe(true);
  });

  it.each([
    ['KIT_W32', 'KIT_W35', 'KIT_W37'],
    ['KIT_W32', 'KIT_W37', 'KIT_W35'],
    ['KIT_W35', 'KIT_W32', 'KIT_W37'],
    ['KIT_W35', 'KIT_W37', 'KIT_W32'],
    ['KIT_W37', 'KIT_W32', 'KIT_W35'],
    ['KIT_W37', 'KIT_W35', 'KIT_W32'],
  ])('keeps W32+W35+W37 together on one copy whatever the call order (%s, %s, %s)', (...order) => {
    // W32 and W35 are known cis partners, and so are W35 and W37: the merge is
    // transitive, so the three travel as one site even though W32 and W37 are
    // not partners of each other (synthetic transitive-merge model case, not
    // real-breed documentation; the published statistical triple is W20+W32+W35).
    const parent = copies(order, ['MC1R_e']);
    const exact = gameteDistribution(parent, 'ECA3', { mode });
    for (const gamete of exact) {
      const carried = order.filter(id => gamete.variantIds.includes(id)).length;
      expect([0, 3]).toContain(carried);
    }
    const forced = ids(produceGameteCopy(parent, 'ECA3', forcedCrossover, { mode }));
    expect([0, 3]).toContain(order.filter(id => forced.includes(id)).length);
    expect(exact.reduce((s, g) => s + g.probability, 0)).toBeCloseTo(1, 12);
  });

  it('keeps a homozygous site on every gamete and keeps call fields', () => {
    const parent = copies(['SLC45A2_Cr'], ['SLC45A2_Cr', 'SLC45A2_Prl']);
    const rng = seededRng(5);
    for (let i = 0; i < 200; i++) {
      const gamete = produceGameteCopy(parent, 'ECA21', rng, { mode });
      expect(ids(gamete)).toContain('SLC45A2_Cr');
      gamete.forEach(c => expect(c).toEqual(expect.objectContaining({ assembly: 'EquCab3.0' })));
    }
  });

  it('matches the exact gamete distribution it enumerates', () => {
    const parent = copies(['MC1R_e', 'KIT_W20'], ['KIT_TO', 'RFWD3_PATN1']);
    const exact = gameteDistribution(parent, 'ECA3', { mode });
    const total = exact.reduce((s, g) => s + g.probability, 0);
    expect(total).toBeCloseTo(1, 12);
    const rng = seededRng(41);
    const counts = new Map();
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const key = ids(produceGameteCopy(parent, 'ECA3', rng, { mode })).join('+');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    for (const g of exact) {
      const key = [...g.variantIds].sort().join('+');
      expect(Math.abs((counts.get(key) ?? 0) / n - g.probability)).toBeLessThan(0.012);
    }
  });
});

describe('parentChromosomeCopies: phase is used, never invented', () => {
  it('reads resolved copies', () => {
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA3 = {
      copies: [
        { copyId: 'A', phasedVariants: [call('MC1R_e')] },
        { copyId: 'B', phasedVariants: [call('KIT_TO')] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    const read = parentChromosomeCopies(genome, 'ECA3');
    expect(read.status).toBe('ready');
    expect(read.copies.map(ids)).toEqual([['MC1R_e'], ['KIT_TO']]);
  });

  it('refuses an unresolved chromosome whose phase is not determined', () => {
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA3 = {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [
        { variantId: 'MC1R_e', dosage: 1, ...registryCallRepresentation('MC1R_e') },
        { variantId: 'KIT_TO', dosage: 1, ...registryCallRepresentation('KIT_TO') },
      ],
      phaseResolution: 'UNRESOLVED',
      phaseConstraints: [],
    };
    expect(parentChromosomeCopies(genome, 'ECA3')).toEqual({
      status: 'refused',
      reason: 'parentPhaseUnresolved',
      chromosome: 'ECA3',
    });
  });

  it('uses an unresolved chromosome whose only arrangement is forced (legacy cr/prl trans)', () => {
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA21 = {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [
        { variantId: 'SLC45A2_Cr', dosage: 1, ...registryCallRepresentation('SLC45A2_Cr') },
        { variantId: 'SLC45A2_Prl', dosage: 1, ...registryCallRepresentation('SLC45A2_Prl') },
      ],
      phaseResolution: 'UNRESOLVED',
      phaseConstraints: [{ kind: 'TRANS', variantIds: ['SLC45A2_Cr', 'SLC45A2_Prl'], source: 'legacyEncoded' }],
    };
    const read = parentChromosomeCopies(genome, 'ECA21');
    expect(read.status).toBe('ready');
    expect(read.copies.map(ids).sort()).toEqual([['SLC45A2_Cr'], ['SLC45A2_Prl']]);
  });

  it('reads an absent chromosome as two wild-type copies and an XY X as one', () => {
    const mare = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    expect(parentChromosomeCopies(mare, 'ECA7')).toEqual({ status: 'ready', copies: [[], []] });
    const stallion = createEmptyAppearanceGenome({ sexChromosomes: 'XY' });
    expect(parentChromosomeCopies(stallion, 'ECAX')).toEqual({ status: 'ready', copies: [[]] });
  });
});

describe('Q-DESK-686: linked transmission of published W20+W32+W35 vs synthetic W32+W35+W37 and unreported KIT pairs', () => {
  it('transmits the published W20+W32+W35 triple together >99.99% via phasedMap linkage while keeping W32+W35 100% merged', () => {
    const parent = copies(['KIT_W20', 'KIT_W32', 'KIT_W35'], []);
    const exact = gameteDistribution(parent, 'ECA3', { mode });
    expect(exact.reduce((s, g) => s + g.probability, 0)).toBeCloseTo(1, 12);

    // W32+W35 are known cis partners so no gamete separates them; W20 sits
    // 0.00371 cM away so rare map-accurate recombination is positive (<0.01%)
    // rather than identically 0 like the synthetic W32+W35+W37 transitive merge.
    for (const gamete of exact) {
      const has32 = gamete.variantIds.includes('KIT_W32');
      const has35 = gamete.variantIds.includes('KIT_W35');
      expect(has32).toBe(has35);
    }

    const parentalShare = exact
      .filter(
        g => g.variantIds.length === 0 || ['KIT_W20', 'KIT_W32', 'KIT_W35'].every(id => g.variantIds.includes(id)),
      )
      .reduce((s, g) => s + g.probability, 0);
    expect(parentalShare).toBeGreaterThan(0.9999);
    expect(parentalShare).toBeLessThan(1);
  });

  it('transmits unreported same-chromosome KIT combinations (TO+SB1, TO+W20) together >99.95%', () => {
    for (const pair of [
      ['KIT_TO', 'KIT_SB1'],
      ['KIT_TO', 'KIT_W20'],
    ]) {
      const parent = copies(pair, []);
      const exact = gameteDistribution(parent, 'ECA3', { mode });
      const parentalShare = exact
        .filter(g => g.variantIds.length === 0 || pair.every(id => g.variantIds.includes(id)))
        .reduce((s, g) => s + g.probability, 0);
      expect(parentalShare).toBeGreaterThan(0.9995);
    }
  });
});
