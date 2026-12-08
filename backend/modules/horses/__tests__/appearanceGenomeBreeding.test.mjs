/**
 * appearanceGenomeBreeding.test.mjs
 *
 * Equoria-8xxnf.11: a foal made from its parents' appearance genomes. Each
 * parent gives one phase-aware gamete per chromosome under the curated map
 * (Q-GEN-LINKAGE), BR1 follows the X, known KIT cis haplotypes stay whole,
 * and a fatal or unproven combination is silently re-rolled (q394, q416,
 * q422, q428, q430): no foal dies, viable homozygotes are born, and a pairing
 * with no viable outcome is refused deterministically instead of making a
 * foal. The foal's legacy colorGenotype is a verified projection.
 *
 * Real code, real registry and map, seeded RNG, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { breedFoalAppearanceGenome } from '../services/appearanceGenomeBreeding.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { buildGenomeNativeRecord, readAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { fromLegacyColorGenotype } from '../services/legacyColorGenotypeConversion.mjs';
import { compareAppearanceEquivalence } from '../services/appearanceLegacyEquivalence.mjs';
import { haldaneRecombinationFraction, linkageModes } from '../services/appearanceRecombinationMap.mjs';
import { getVariant } from '../services/appearanceVariantRegistry.mjs';
import { isViableChromosome } from '../services/appearanceFoalViability.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const mode = linkageModes.phasedMap;

function call(variantId) {
  return { variantId, phaseQuality: 'STATISTICAL', ...registryCallRepresentation(variantId) };
}

/** A phased parent: { ECA3: [[copy A ids], [copy B ids]], ECAX: [[...]] }. */
function parent(sexChromosomes, layout) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes });
  genome.migrationProvenance = 'founderGenerated';
  for (const [chromosomeId, copies] of Object.entries(layout)) {
    genome.chromosomes[chromosomeId] = {
      copies: copies.map((ids, i) => ({
        copyId: copies.length === 1 ? 'X' : 'AB'[i],
        phasedVariants: ids.map(call),
      })),
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
  }
  expect(validateAppearanceGenome(genome).errors).toEqual([]);
  return genome;
}

const sire = layout => parent('XY', layout);
const dam = layout => parent('XX', layout);

function breed(sireGenome, damGenome, rng, foalSex = 'Filly', extra = {}) {
  return breedFoalAppearanceGenome({ sireGenome, damGenome, foalSex, rng, mode, ...extra });
}

function dosage(genome, variantId) {
  return Object.values(genome.chromosomes)
    .flatMap(c => c.copies.flatMap(copy => copy.phasedVariants))
    .filter(v => v.variantId === variantId).length;
}

/** Counts of each dosage (0, 1, 2) of one variant over n foals. */
function dosageCounts(sireGenome, damGenome, variantId, n, seed, extra) {
  const rng = seededRng(seed);
  const counts = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const result = breed(sireGenome, damGenome, rng, 'Filly', extra);
    expect(result.status).toBe('bred');
    counts[dosage(result.genome, variantId)]++;
  }
  return counts.map(c => c / n);
}

describe('breedFoalAppearanceGenome: inputs', () => {
  it('runs only under phasedMap and needs a stallion, a mare and the foal sex', () => {
    const s = sire({});
    const d = dam({});
    expect(() =>
      breedFoalAppearanceGenome({ sireGenome: s, damGenome: d, foalSex: 'Filly', rng: seededRng(1) }),
    ).toThrow(/mode/);
    expect(breed(d, d, seededRng(1))).toMatchObject({ status: 'refused', reason: 'sireNotXY' });
    expect(breed(s, s, seededRng(1))).toMatchObject({ status: 'refused', reason: 'damNotXX' });
    expect(breed(s, d, seededRng(1), 'Gelding?')).toMatchObject({ status: 'refused', reason: 'foalSexUnknown' });
  });

  it('never guesses a parent phase', () => {
    const legacy = fromLegacyColorGenotype(
      { E_Extension: 'E/e', TO_Tobiano: 'TO/to' },
      { sexChromosomes: 'XX' },
    ).genome;
    expect(breed(sire({}), legacy, seededRng(1))).toEqual({
      status: 'refused',
      reason: 'parentPhaseUnresolved',
      parent: 'dam',
      chromosome: 'ECA3',
    });
  });

  it('breeds a legacy parent whose phase the data determine', () => {
    const legacy = fromLegacyColorGenotype({ E_Extension: 'E/e', Cr_Cream: 'Cr/n' }, { sexChromosomes: 'XX' }).genome;
    const result = breed(sire({}), legacy, seededRng(2));
    expect(result.status).toBe('bred');
    expect(validateAppearanceGenome(result.genome).errors).toEqual([]);
  });
});

describe('breedFoalAppearanceGenome: inheritance', () => {
  it('makes a valid, fully phased foal with one copy from each parent', () => {
    const result = breed(sire({ ECA21: [['SLC45A2_Cr'], []] }), dam({ ECA21: [['SLC45A2_Cr'], []] }), seededRng(3));
    expect(result.status).toBe('bred');
    const { genome } = result;
    expect(validateAppearanceGenome(genome).errors).toEqual([]);
    expect(genome.migrationProvenance).toBe('inherited');
    expect(genome.sexChromosomes).toBe('XX');
    for (const chromosome of Object.values(genome.chromosomes)) {
      expect(chromosome.phaseResolution).toBe('RESOLVED');
      expect(chromosome.copies.map(c => c.copyId)).toEqual(['sire', 'dam']);
    }
  });

  it('segregates an autosomal pair 1:2:1 (cream x cream)', () => {
    const shares = dosageCounts(
      sire({ ECA21: [['SLC45A2_Cr'], []] }),
      dam({ ECA21: [[], ['SLC45A2_Cr']] }),
      'SLC45A2_Cr',
      4000,
      4,
    );
    [0.25, 0.5, 0.25].forEach((want, i) => expect(Math.abs(shares[i] - want)).toBeLessThan(0.025));
  });

  it('carries the map linkage into the foal (tobiano and extension)', () => {
    const rng = seededRng(5);
    const s = sire({ ECA3: [['MC1R_e'], ['KIT_TO']] });
    const d = dam({});
    let recombinant = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const { genome } = breed(s, d, rng);
      const fromSire = genome.chromosomes.ECA3?.copies[0].phasedVariants.map(v => v.variantId) ?? [];
      if (fromSire.includes('MC1R_e') === fromSire.includes('KIT_TO')) {
        recombinant++;
      }
    }
    expect(Math.abs(recombinant / n - haldaneRecombinationFraction(48.915544 - 46.246119))).toBeLessThan(0.006);
  });

  it('keeps known KIT cis haplotypes whole through breeding', () => {
    const rng = seededRng(6);
    const s = sire({ ECA3: [['KIT_W20', 'KIT_W22'], ['KIT_TO']] });
    const d = dam({ ECA3: [['KIT_W32', 'KIT_W35'], ['MC1R_e']] });
    for (let i = 0; i < 2000; i++) {
      const { genome } = breed(s, d, rng);
      for (const copy of genome.chromosomes.ECA3.copies) {
        const has = id => copy.phasedVariants.some(v => v.variantId === id);
        expect(has('KIT_W20')).toBe(has('KIT_W22'));
        expect(has('KIT_W32')).toBe(has('KIT_W35'));
      }
    }
  });

  it('follows the X for brindle: a brindle stallion gives it to every daughter and no son', () => {
    const s = sire({ ECAX: [['MBTPS2_BR1']] });
    const d = dam({});
    const rng = seededRng(7);
    for (let i = 0; i < 200; i++) {
      const filly = breed(s, d, rng, 'Filly');
      expect(dosage(filly.genome, 'MBTPS2_BR1')).toBe(1);
      const colt = breed(s, d, rng, 'Colt');
      expect(colt.genome.sexChromosomes).toBe('XY');
      expect(dosage(colt.genome, 'MBTPS2_BR1')).toBe(0);
    }
  });

  it('passes a carrier mare’s brindle X to about half her sons and daughters', () => {
    const s = sire({});
    const d = dam({ ECAX: [['MBTPS2_BR1'], []] });
    const rng = seededRng(8);
    const n = 4000;
    let sons = 0;
    let daughters = 0;
    for (let i = 0; i < n; i++) {
      const colt = breed(s, d, rng, 'Colt');
      expect(colt.genome.chromosomes.ECAX?.copies.map(c => c.copyId) ?? ['dam']).toEqual(['dam']);
      sons += dosage(colt.genome, 'MBTPS2_BR1');
      daughters += dosage(breed(s, d, rng, 'Filly').genome, 'MBTPS2_BR1');
    }
    expect(Math.abs(sons / n - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(daughters / n - 0.5)).toBeLessThan(0.03);
  });

  it('does not pass legacy tokens that are not DNA, and says so', () => {
    const legacy = fromLegacyColorGenotype({ A_Agouti: 'At/a' }, { sexChromosomes: 'XX' }).genome;
    const result = breed(sire({}), legacy, seededRng(9));
    expect(result.status).toBe('bred');
    expect(result.genome.legacyObservations).toEqual([]);
    expect(result.droppedLegacyObservations).toEqual([
      { parent: 'dam', legacyLocus: 'A_Agouti', token: 'At', count: 1, reason: 'notAMolecularAllele' },
    ]);
  });
});

describe('breedFoalAppearanceGenome: silent re-rolls (no foal deaths)', () => {
  it('never makes a frame overo homozygote and keeps the 2:1 carrier ratio', () => {
    const shares = dosageCounts(
      sire({ ECA17: [['EDNRB_O'], []] }),
      dam({ ECA17: [['EDNRB_O'], []] }),
      'EDNRB_O',
      3000,
      10,
    );
    expect(shares[2]).toBe(0);
    expect(Math.abs(shares[1] - 2 / 3)).toBeLessThan(0.03);
  });

  it('keeps the exact conditional odds when the re-roll budget runs out', () => {
    const shares = dosageCounts(
      sire({ ECA17: [['EDNRB_O'], []] }),
      dam({ ECA17: [['EDNRB_O'], []] }),
      'EDNRB_O',
      3000,
      11,
      { maxRerolls: 0 },
    );
    expect(shares[2]).toBe(0);
    expect(Math.abs(shares[1] - 2 / 3)).toBeLessThan(0.03);
  });

  it.each([
    ['KIT_W20', 'ECA3'],
    ['KIT_W15', 'ECA3'],
    ['KIT_W19', 'ECA3'],
    ['KIT_TO', 'ECA3'],
    ['KIT_SB1', 'ECA3'],
    ['MITF_SW1', 'ECA16'],
    ['PAX3_SW2', 'ECA6'],
    ['HPS5_EDXW1', 'ECA7'],
    ['HPS5_EDXW3', 'ECA7'],
    ['SLC45A2_Cr', 'ECA21'],
    ['SLC45A2_Prl', 'ECA21'],
    ['SLC36A1_Ch', 'ECA14'],
    ['TBX3_D', 'ECA8'],
  ])('keeps the viable homozygote %s/%s', (variantId, chromosomeId) => {
    expect(getVariant(variantId).chromosome).toBe(chromosomeId);
    const shares = dosageCounts(
      sire({ [chromosomeId]: [[variantId], []] }),
      dam({ [chromosomeId]: [[variantId], []] }),
      variantId,
      1200,
      12,
    );
    expect(Math.abs(shares[2] - 0.25)).toBeLessThan(0.04);
  });

  it.each([
    ['KIT_W3', 'ECA3'],
    ['KIT_W5', 'ECA3'],
    ['KIT_W10', 'ECA3'],
    ['KIT_W13', 'ECA3'],
    ['KIT_W22', 'ECA3'],
    ['MITF_SW3', 'ECA16'],
    ['PAX3_SW4', 'ECA6'],
    ['HPS5_EDXW2', 'ECA7'],
  ])('re-rolls the unproven homozygote %s/%s', (variantId, chromosomeId) => {
    const shares = dosageCounts(
      sire({ [chromosomeId]: [[variantId], []] }),
      dam({ [chromosomeId]: [[variantId], []] }),
      variantId,
      600,
      13,
    );
    expect(shares[2]).toBe(0);
  });

  it('re-rolls an unproven compound in trans but keeps the confirmed W20/W22 and SW1/SW2 pairs', () => {
    const unproven = dosageCounts(
      sire({ ECA3: [['KIT_W3'], []] }),
      dam({ ECA3: [['KIT_W10'], []] }),
      'KIT_W3',
      800,
      14,
    );
    expect(unproven[1]).toBeGreaterThan(0);
    const rng = seededRng(15);
    let w20w22 = 0;
    let sw1sw2 = 0;
    for (let i = 0; i < 800; i++) {
      const a = breed(sire({ ECA3: [['KIT_W20'], []] }), dam({ ECA3: [['KIT_W22'], []] }), rng).genome;
      w20w22 += dosage(a, 'KIT_W20') && dosage(a, 'KIT_W22') ? 1 : 0;
      const b = breed(sire({ ECA16: [['MITF_SW1'], []] }), dam({ ECA6: [['PAX3_SW2'], []] }), rng).genome;
      sw1sw2 += dosage(b, 'MITF_SW1') && dosage(b, 'PAX3_SW2') ? 1 : 0;
    }
    expect(w20w22).toBeGreaterThan(100);
    expect(sw1sw2).toBeGreaterThan(100);
    const rng2 = seededRng(16);
    for (let i = 0; i < 600; i++) {
      const g = breed(sire({ ECA3: [['KIT_W3'], []] }), dam({ ECA3: [['KIT_W10'], []] }), rng2).genome;
      expect(dosage(g, 'KIT_W3') && dosage(g, 'KIT_W10')).toBeFalsy();
    }
  });

  it('refuses a pairing with no viable outcome instead of making a foal', () => {
    // W30 and W17 change the same KIT site, so no crossover separates them, and
    // W30/W30, W17/W17 and W30/W17 are all unproven: every outcome re-rolls.
    const layout = { ECA3: [['KIT_W30'], ['KIT_W17_E667D', 'KIT_W17_L674P']] };
    const first = breed(sire(layout), dam(layout), seededRng(17));
    expect(first).toEqual({ status: 'refused', reason: 'noViableCombination', chromosome: 'ECA3' });
    expect(breed(sire(layout), dam(layout), seededRng(18))).toEqual(first);
  });

  it('finds the rare viable recombinant when every ordinary outcome would re-roll', () => {
    const layout = { ECA3: [['KIT_W3'], ['KIT_W10']] };
    const rng = seededRng(19);
    for (let i = 0; i < 50; i++) {
      const result = breed(sire(layout), dam(layout), rng);
      expect(result.status).toBe('bred');
      const copies = result.genome.chromosomes.ECA3?.copies ?? [];
      const carried = copies.map(c => c.phasedVariants.map(v => v.variantId));
      expect(isViableChromosome(carried)).toBe(true);
    }
  });
});

describe('the foal’s legacy colorGenotype is a verified projection', () => {
  it('reads back current and matches its projection biology across real founders', () => {
    const rng = seededRng(19);
    const make = (breedName, sex) =>
      generateFounderAppearanceGenome({ breedName, breedGeneticProfile: null, sex, rng }).genome;
    for (let i = 0; i < 150; i++) {
      const sex = i % 2 ? 'Colt' : 'Filly';
      const result = breed(make('Generic', 'Stallion'), make('Generic', 'Mare'), rng, sex);
      expect(result.status).toBe('bred');
      const built = buildGenomeNativeRecord(result.genome);
      expect(built.status).toBe('built');
      const { record, colorGenotype } = built;
      expect(readAppearanceGenomeRecord(record, { colorGenotype, sex }).state).toBe('current');
      const otherGray = colorGenotype.G_Gray === 'G/G' ? 'g/g' : 'G/G';
      const changed = { ...colorGenotype, G_Gray: otherGray };
      expect(readAppearanceGenomeRecord(record, { colorGenotype: changed, sex }).state).toBe('stale');
      const compared = compareAppearanceEquivalence({ colorGenotype, sex, appearanceGenome: record });
      expect(compared.channels.filter(c => c.outcome === 'unexpectedMismatch')).toEqual([]);
    }
  });

  it('refuses a genome the legacy shape cannot hold, listing the loss', () => {
    const genome = sire({ ECA3: [['KIT_W2'], []] });
    const built = buildGenomeNativeRecord(genome);
    expect(built.status).toBe('refused');
    expect(built.problems).toEqual([
      { code: 'projectionLoss', loss: [{ code: 'noLegacyRepresentation', variantId: 'KIT_W2' }] },
    ]);
  });
});
