/**
 * appearanceParentGenome.test.mjs
 *
 * Genetics switch-over piece 3 (Equoria-8xxnf.37): any living horse can be a
 * parent. A horse stored in the old shape never said which genes share a copy of a
 * chromosome; readyParentGenome settles that once per horse, the same way every
 * time, writes nothing, and answers instead of throwing.
 *
 * Real code and real records; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { readyParentGenome } from '../services/appearanceParentGenome.mjs';
import { parentChromosomeCopies } from '../services/appearanceMeiosis.mjs';
import {
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  projectLegacyColorGenotype,
} from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { breedFoalGenes } from '../services/appearanceFoalGenes.mjs';
import { genericDefaults } from '../services/genotypeGenerationService.mjs';
import { splitAlleles } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const linked = { E_Extension: 'E/e', TO_Tobiano: 'TO/to' };
const row = (id, colorGenotype, extra = {}) => ({ id, sex: 'Mare', colorGenotype, appearanceGenome: null, ...extra });
const copiesOf = (ready, chromosomeId) =>
  ready.genome.chromosomes[chromosomeId].copies.map(copy => copy.phasedVariants.map(call => call.variantId).sort());
const together = ready => copiesOf(ready, 'ECA3').some(ids => ids.length === 2);
const call = (variantId, phaseQuality) => ({ variantId, phaseQuality, ...registryCallRepresentation(variantId) });

/** A stored record whose tobiano is known to sit on copy A, with red still open. */
function halfKnownRecord() {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  genome.migrationProvenance = 'inherited';
  genome.chromosomes.ECA3 = {
    copies: [
      { copyId: 'A', phasedVariants: [call('KIT_TO', 'DIRECT')] },
      { copyId: 'B', phasedVariants: [] },
    ],
    unphasedCalls: [{ variantId: 'MC1R_e', dosage: 1, ...registryCallRepresentation('MC1R_e') }],
    phaseResolution: 'UNRESOLVED',
  };
  const built = buildGenomeNativeRecord(genome);
  expect(built.status).toBe('built');
  return { colorGenotype: built.colorGenotype, appearanceGenome: built.record };
}

describe('a parent whose arrangement is not known', () => {
  it('is settled on every chromosome, loses no gene, and its own row is not changed', () => {
    const parent = row(7, { ...linked, W_DominantWhite: 'W20/w', Cr_Cream: 'Cr/n', SW_SplashWhite: 'SW1/n' });
    parent.appearanceGenome = buildAppearanceGenomeRecord(parent.colorGenotype, parent.sex);
    expect(parentChromosomeCopies(parent.appearanceGenome.genome, 'ECA3').reason).toBe('parentPhaseUnresolved');
    const before = JSON.parse(JSON.stringify(parent));
    const ready = readyParentGenome(parent);
    expect(ready).toMatchObject({ status: 'ready', source: 'stored', unplaced: [] });
    expect(validateAppearanceGenome(ready.genome).errors).toEqual([]);
    for (const chromosomeId of Object.keys(ready.genome.chromosomes)) {
      expect(parentChromosomeCopies(ready.genome, chromosomeId).status).toBe('ready');
    }
    expect(projectLegacyColorGenotype(ready.genome).colorGenotype).toEqual(
      projectLegacyColorGenotype(parent.appearanceGenome.genome).colorGenotype,
    );
    expect(parent).toEqual(before);
  });

  it('gets one arrangement for life: the same in every process and in any stored order', () => {
    // Fixed here, so a run in another process, or after an edit, must find the same ones.
    const pattern = Array.from({ length: 24 }, (_, i) => (together(readyParentGenome(row(i + 1, linked))) ? 1 : 0));
    expect(pattern.join('')).toBe('010011001000011011011100');
    const reversed = Object.fromEntries(Object.entries(linked).reverse());
    for (let id = 1; id <= 24; id++) {
      expect(copiesOf(readyParentGenome(row(id, reversed)), 'ECA3')).toEqual(
        copiesOf(readyParentGenome(row(id, linked)), 'ECA3'),
      );
    }
  });

  it('says that a chosen arrangement was not observed', () => {
    const calls = readyParentGenome(row(1, linked)).genome.chromosomes.ECA3.copies.flatMap(c => c.phasedVariants);
    expect(calls.map(c => c.phaseQuality)).toEqual(['UNKNOWN', 'UNKNOWN']);
  });

  it('prefers an arrangement that a living horse can have', () => {
    // Tobiano opposite this white is bred again, so a living horse holds them on one copy.
    for (let id = 1; id <= 20; id++) {
      const ready = readyParentGenome(row(id, { TO_Tobiano: 'TO/to', W_DominantWhite: 'W31/w' }));
      expect(copiesOf(ready, 'ECA3').filter(ids => ids.length > 0)).toEqual([['KIT_TO', 'KIT_W31']]);
    }
    // Tobiano opposite W3 is born (Q-DESK-1161 A), so nothing puts them on one copy.
    for (let id = 1; id <= 20; id++) {
      const ready = readyParentGenome(row(id, { TO_Tobiano: 'TO/to', W_DominantWhite: 'W3/w' }));
      expect(copiesOf(ready, 'ECA3').sort()).toEqual([['KIT_TO'], ['KIT_W3']]);
    }
  });

  it('keeps the copies that are already known', () => {
    const seen = new Set();
    for (let id = 1; id <= 20; id++) {
      const ready = readyParentGenome(row(id, null, halfKnownRecord()));
      expect(ready.source).toBe('stored');
      const [a, b] = ready.genome.chromosomes.ECA3.copies.map(c => c.phasedVariants);
      expect(a.find(c => c.variantId === 'KIT_TO').phaseQuality).toBe('DIRECT');
      expect(b.some(c => c.variantId === 'KIT_TO')).toBe(false);
      seen.add(a.length);
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });
});

describe('which genome is used', () => {
  const colorGenotype = { E_Extension: 'E/e', SW_SplashWhite: 'SW/n' };
  const current = buildAppearanceGenomeRecord(colorGenotype, 'Mare');

  it.each([
    ['current', current, 'stored'],
    ['missing', null, 'rebuilt'],
    ['stale', buildAppearanceGenomeRecord({ E_Extension: 'e/e' }, 'Mare'), 'rebuilt'],
    ['unreadable', { recordVersion: 99 }, 'rebuilt'],
    ['quarantined', { ...current, status: 'quarantined', genome: null }, 'rebuilt'],
  ])('a %s record', (_state, appearanceGenome, source) => {
    const ready = readyParentGenome(row(1, colorGenotype, { appearanceGenome }));
    expect(ready).toMatchObject({ status: 'ready', source });
    expect(projectLegacyColorGenotype(ready.genome).colorGenotype.E_Extension).toBe('E/e');
  });

  it('hands back a gene with no known chromosome apart from the rest', () => {
    const ready = readyParentGenome(row(1, colorGenotype));
    expect(ready.genome.unplacedCalls).toEqual([]);
    expect(ready.unplaced).toEqual([expect.objectContaining({ variantId: 'splashUnknownLegacy', dosage: 1 })]);
  });
});

describe('a parent that cannot be used is refused, never thrown', () => {
  it.each([
    ['no genotype', row(1, null), 'parentGenomeUnusable'],
    // The live game rolls such a parent's genes for its breed; it is not a plain bay.
    ['an empty genotype', row(1, {}), 'parentGenomeUnusable'],
    [
      'an empty genotype with a record made from it',
      row(1, {}, { appearanceGenome: buildAppearanceGenomeRecord({}, 'Mare') }),
      'parentGenomeUnusable',
    ],
    ['a genotype that is not a set of pairs', row(1, ['E/e']), 'parentGenomeUnusable'],
    ['no sex', row(1, linked, { sex: null }), 'parentSexChromosomesUnknown'],
    ['no parent at all', null, 'parentGenomeUnusable'],
  ])('%s', (_what, parent, reason) => {
    expect(readyParentGenome(parent)).toMatchObject({ status: 'refused', reason });
  });
});

/**
 * Two Eden White genes in one old pair came one from each parent, like two W genes
 * (Equoria-lmzh8), so they sit on opposite copies and a foal never gets both.
 */
describe('a parent with two stored Eden White genes', () => {
  const genesOf = EDXW => ({ ...genericDefaults, E_Extension: 'E/E', EDXW });
  const bothSpellings = pairs => pairs.flatMap(pair => [pair, pair.split('/').reverse().join('/')]);
  const variantsOf = pair => splitAlleles(pair).map(allele => `HPS5_${allele}`);
  const oneOnEachCopy = pair =>
    variantsOf(pair)
      .sort()
      .map(id => [id]);

  const expectOppositeCopies = pair => {
    for (let id = 1; id <= 20; id++) {
      const ready = readyParentGenome(row(id, genesOf(pair)));
      expect(ready.status).toBe('ready');
      expect(copiesOf(ready, 'ECA7').sort()).toEqual(oneOnEachCopy(pair));
    }
  };

  it.each(bothSpellings(['EDXW1/EDXW2', 'EDXW2/EDXW3']))('%s: one gene on each copy', expectOppositeCopies);

  // A guard: this pair already came out this way, because both genes are born in two copies.
  it.each(bothSpellings(['EDXW1/EDXW3']))('%s: one gene on each copy, as before', expectOppositeCopies);

  it.each(bothSpellings(['EDXW1/EDXW2', 'EDXW2/EDXW3']))('%s: hands on one of the two, never both', pair => {
    const sire = row(100, genesOf('n/n'), { sex: 'Stallion' });
    const edenOf = genes =>
      splitAlleles(genes.EDXW)
        .filter(allele => allele !== 'n')
        .sort()
        .join('+') || 'none';
    for (let id = 1; id <= 12; id++) {
      const dam = row(id, genesOf(pair));
      const rng = seededRng(id);
      const born = Array.from({ length: 60 }, () => {
        const result = breedFoalGenes({
          sire,
          dam,
          foalSex: 'Filly',
          breedName: null,
          breedGeneticProfile: null,
          rng,
        });
        expect(result).toMatchObject({ status: 'bred' });
        return edenOf(projectLegacyColorGenotype(result.genome).colorGenotype);
      });
      // A crossover between the two genes gives a foal neither, so those foals are left out here.
      const handedOn = [...new Set(born)].filter(genes => genes !== 'none').sort();
      expect(handedOn).toEqual(splitAlleles(pair).sort());
    }
  });

  it('keeps its own row as it was', () => {
    const parent = row(1, genesOf('EDXW1/EDXW2'));
    parent.appearanceGenome = buildAppearanceGenomeRecord(parent.colorGenotype, parent.sex);
    const before = JSON.parse(JSON.stringify(parent));
    expect(readyParentGenome(parent)).toMatchObject({ status: 'ready', source: 'stored' });
    expect(parent).toEqual(before);
  });

  it.each(bothSpellings(['EDXW1/EDXW2', 'EDXW2/EDXW3']))(
    '%s with only one copy known: the other gene goes on the opposite copy',
    pair => {
      const [known, open] = variantsOf(pair);
      const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
      genome.migrationProvenance = 'inherited';
      genome.chromosomes.ECA7 = {
        copies: [
          { copyId: 'A', phasedVariants: [call(known, 'DIRECT')] },
          { copyId: 'B', phasedVariants: [] },
        ],
        unphasedCalls: [{ variantId: open, dosage: 1, ...registryCallRepresentation(open) }],
        phaseResolution: 'UNRESOLVED',
      };
      const built = buildGenomeNativeRecord(genome);
      expect(built.status).toBe('built');
      for (let id = 1; id <= 12; id++) {
        const ready = readyParentGenome(row(id, built.colorGenotype, { appearanceGenome: built.record }));
        expect(ready).toMatchObject({ status: 'ready', source: 'stored' });
        expect(copiesOf(ready, 'ECA7')).toEqual([[known], [open]]);
      }
    },
  );
});
