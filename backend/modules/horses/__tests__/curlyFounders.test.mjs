/**
 * curlyFounders.test.mjs
 *
 * Equoria-aferp, owner ruling Q-DESK-1013: most new American Bashkir Curly
 * horses are born curly, the rest straight, and no other breed is ever curly.
 * The two curl genes (KRT25 and SP6, chromosome 11) change hair, not colour:
 * the draw must leave every colour as it was, the old colour record has no
 * place for the genes, and a horse that carries them must still be saved, read
 * back and bred. Hidden until the genetics cutover (Q-GEN-CUTOVER).
 *
 * Real seed data from backend/data/breeds, real code, seeded RNG, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { founderCurlChromosome, generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { drawFounderCurls, getApprovedFounderCarrierRate } from '../services/appearanceFounderCarrierRates.mjs';
import { evaluateBreedProvenance } from '../services/appearanceBreedProvenance.mjs';
import {
  buildGenomeNativeRecord,
  projectLegacyColorGenotype,
  readAppearanceGenomeRecord,
} from '../services/appearanceGenomeRecord.mjs';
import { validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { gameteDistribution, parentChromosomeCopies } from '../services/appearanceMeiosis.mjs';
import { breedFoalAppearanceGenome } from '../services/appearanceGenomeBreeding.mjs';
import { linkageModes } from '../services/appearanceRecombinationMap.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { legacyLocusKeys, normalizeLegacyPair } from '../services/legacyColorGenotypeConversion.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const breedsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../data/breeds');
const seedBreeds = readdirSync(breedsDir).map(file =>
  parseBreedSourceFile(readFileSync(join(breedsDir, file), 'utf8'), file),
);
const curlyBreed = 'American Bashkir Curly';
const curlyProfile = seedBreeds.find(breed => breed.name === curlyBreed).profile;

const krt25 = 'CURLY_KRT25';
const sp6 = 'CURLY_SP6';
const curlIds = [krt25, sp6];

/** The six founder rows: a roll inside each, and what each copy must carry. */
const rows = [
  { label: 'two KRT25 copies', roll: 50 / 798, copyA: [krt25], copyB: [krt25] },
  { label: 'one KRT25 copy', roll: 300 / 798, copyA: [krt25], copyB: [] },
  { label: 'two SP6 copies', roll: 548 / 798, copyA: [sp6], copyB: [sp6] },
  { label: 'one SP6 copy', roll: 600 / 798, copyA: [sp6], copyB: [] },
  { label: 'one of each', roll: 650 / 798, copyA: [krt25], copyB: [sp6] },
  { label: 'no curl gene', roll: 700 / 798, copyA: [], copyB: [] },
];

const clone = value => JSON.parse(JSON.stringify(value));
const neverCalled = () => {
  throw new Error('the random source must not be read');
};

function founder(seed, sex = 'Mare') {
  const result = generateFounderAppearanceGenome({
    breedName: curlyBreed,
    breedGeneticProfile: curlyProfile,
    sex,
    rng: seededRng(seed),
  });
  expect(result.status).toBe('generated');
  return result;
}

/** The variants on each copy of chromosome 11; two empty copies when the horse has none. */
function curlCopies(genome) {
  return (genome.chromosomes.ECA11?.copies ?? [{ phasedVariants: [] }, { phasedVariants: [] }]).map(copy =>
    copy.phasedVariants.map(call => call.variantId),
  );
}

/** One real founder whose chromosome 11 is replaced by the given row's. */
function founderWithRow({ roll }, seed = 11, sex = 'Mare') {
  const genome = clone(founder(seed, sex).genome);
  delete genome.chromosomes.ECA11;
  const chromosome = founderCurlChromosome(curlyBreed, () => roll);
  if (chromosome !== null) {
    genome.chromosomes.ECA11 = chromosome;
  }
  return genome;
}

function withoutEca11(genome) {
  const { ECA11: _curls, ...chromosomes } = genome.chromosomes;
  return { ...genome, chromosomes };
}

describe('the founder curl draw (Q-DESK-1013)', () => {
  it.each([
    [110, rows[0], rows[1]],
    [540, rows[1], rows[2]],
    [555, rows[2], rows[3]],
    [635, rows[3], rows[4]],
    [665, rows[4], rows[5]],
  ])('changes row exactly at boundary %i', (n, below, above) => {
    const at = roll => drawFounderCurls(curlyBreed, () => roll);
    expect(at((n - 0.5) / 798)).toEqual({ copyA: below.copyA, copyB: below.copyB });
    expect(at((n + 0.5) / 798)).toEqual({ copyA: above.copyA, copyB: above.copyB });
  });

  it('covers the whole range, reads the random source once, and ignores case and spaces in the name', () => {
    expect(drawFounderCurls(curlyBreed, () => 0)).toEqual({ copyA: [krt25], copyB: [krt25] });
    expect(drawFounderCurls(curlyBreed, () => 1 - Number.EPSILON / 2)).toEqual({ copyA: [], copyB: [] });
    let reads = 0;
    drawFounderCurls('  american bashkir CURLY ', () => {
      reads++;
      return 0.5;
    });
    expect(reads).toBe(1);
  });

  it('makes the ruled share curly over 100,000 seeded draws', () => {
    const random = seededRng(1013);
    let curly = 0;
    let oneKrt25Alone = 0;
    for (let i = 0; i < 100_000; i++) {
      const { copyA, copyB } = drawFounderCurls(curlyBreed, random);
      const all = [...copyA, ...copyB];
      curly += all.length > 0 ? 1 : 0;
      oneKrt25Alone += all.length === 1 && all[0] === krt25 ? 1 : 0;
    }
    expect(curly).toBeGreaterThan(82_700);
    expect(curly).toBeLessThan(83_950);
    expect(oneKrt25Alone).toBeGreaterThan(53_000);
    expect(oneKrt25Alone).toBeLessThan(54_800);
  });

  it('gives no other breed curls and never reads its random source', () => {
    const others = seedBreeds.map(breed => breed.name).filter(name => name !== curlyBreed);
    expect(others.length).toBeGreaterThan(300);
    expect(others).toEqual(
      expect.arrayContaining([
        'Bashkir horse',
        'Lokai',
        'Percheron',
        'Oldenburger',
        'Holsteiner',
        'Danish Warmblood',
        'Kentucky Mountain Saddle',
      ]),
    );
    for (const name of [...others, 'constructor', '', null, undefined]) {
      expect([name, drawFounderCurls(name, neverCalled)]).toEqual([name, null]);
      expect([name, founderCurlChromosome(name, neverCalled)]).toEqual([name, null]);
    }
  });

  it.each([1, -0.01, NaN, undefined])('refuses a random value of %p', value => {
    expect(() => drawFounderCurls(curlyBreed, () => value)).toThrow(RangeError);
  });

  it('is not also a carrier rate, which would draw the genes twice', () => {
    for (const id of curlIds) {
      expect(evaluateBreedProvenance(id, curlyBreed).eligible).toBe(true);
      expect(getApprovedFounderCarrierRate(id, curlyBreed)).toBeNull();
    }
  });

  it('stays out of the horses barrel until the cutover', async () => {
    const barrel = await import('../index.mjs');
    for (const name of ['drawFounderCurls', 'founderCurlChromosome']) {
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});

describe('founders of the breed', () => {
  it('are valid, labelled and phased, with one of each gene always on opposite copies', () => {
    const seen = new Map(rows.map(row => [JSON.stringify([row.copyA, row.copyB]), 0]));
    for (let seed = 0; seed < 2000; seed++) {
      const { genome, carrierDraws, provenanceAdjustments } = founder(seed, seed % 2 ? 'Stallion' : 'Mare');
      expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
      expect(carrierDraws).toEqual([]);
      expect(provenanceAdjustments).toEqual([]);
      const copies = curlCopies(genome);
      const key = JSON.stringify(copies);
      expect(seen.has(key)).toBe(true);
      seen.set(key, seen.get(key) + 1);
      if (copies.flat().length === 0) {
        expect(Object.hasOwn(genome.chromosomes, 'ECA11')).toBe(false);
        continue;
      }
      expect(genome.chromosomes.ECA11).toEqual({
        copies: ['A', 'B'].map((copyId, i) => ({
          copyId,
          phasedVariants: copies[i].map(variantId => ({
            variantId,
            ...registryCallRepresentation(variantId),
            phaseQuality: 'STATISTICAL',
            provenanceLabel: {
              unitId: variantId,
              evidenceBasis: 'documented',
              reason: null,
              rulingRef: 'Q-DESK-1013',
            },
          })),
        })),
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      });
    }
    for (const [key, count] of seen) {
      expect([key, count > 0]).toEqual([key, true]);
    }
  });

  it('keep the colours the live generator draws from the same random sequence', () => {
    const compared = { curly: 0, straight: 0 };
    for (let seed = 0; seed < 200; seed++) {
      const result = founder(seed);
      if (result.provenanceAdjustments.length > 0 || result.attempts > 1) {
        continue;
      }
      const live = generateGenotype(curlyProfile, seededRng(seed));
      const { colorGenotype, problems } = projectLegacyColorGenotype(result.genome);
      expect(problems).toEqual([]);
      for (const locus of legacyLocusKeys) {
        expect([seed, locus, normalizeLegacyPair(locus, colorGenotype[locus])]).toEqual([
          seed,
          locus,
          normalizeLegacyPair(locus, live[locus]),
        ]);
      }
      compared[curlCopies(result.genome).flat().length > 0 ? 'curly' : 'straight']++;
    }
    expect(compared.curly + compared.straight).toBeGreaterThan(100);
    expect(compared.curly).toBeGreaterThan(0);
    expect(compared.straight).toBeGreaterThan(0);
  });

  it('are the same horse as without curls: no other call or phase moves', () => {
    let compared = 0;
    for (let seed = 0; seed < 200; seed++) {
      const { genome } = founder(seed);
      // The same odds and the same random sequence under a breed that is never curly.
      const plain = generateFounderAppearanceGenome({
        breedName: 'Bashkir horse',
        breedGeneticProfile: curlyProfile,
        sex: 'Mare',
        rng: seededRng(seed),
      });
      expect(plain.status).toBe('generated');
      if (plain.provenanceAdjustments.length > 0) {
        continue;
      }
      expect(withoutEca11(genome)).toEqual(plain.genome);
      compared += curlCopies(genome).flat().length > 0 ? 1 : 0;
    }
    expect(compared).toBeGreaterThan(100);
  });
});

describe('saving a horse with curl genes', () => {
  it.each(rows)('stores and reads back a founder with $label', row => {
    const genome = founderWithRow(row);
    expect(curlCopies(genome)).toEqual([row.copyA, row.copyB]);
    const built = buildGenomeNativeRecord(genome);
    expect(built.status).toBe('built');
    const stored = clone(built.record);
    expect(curlCopies(stored.genome)).toEqual([row.copyA, row.copyB]);
    const read = readAppearanceGenomeRecord(stored, { colorGenotype: clone(built.colorGenotype), sex: 'Mare' });
    expect(read).toMatchObject({ state: 'current', problems: [] });
    expect(read.record.genome).toEqual(genome);
  });

  it('gives the same old colour record with and without the curls, and never changes the genome', () => {
    for (const row of rows) {
      const genome = founderWithRow(row, 23);
      const before = clone(genome);
      const projected = projectLegacyColorGenotype(genome);
      expect(projected).toEqual({
        colorGenotype: projectLegacyColorGenotype(withoutEca11(genome)).colorGenotype,
        problems: [],
      });
      expect(genome).toEqual(before);
    }
  });

  it('leaves curl calls out wherever the genome holds them: unphased or unplaced', () => {
    const plain = founderWithRow(rows[5]);
    const call = variantId => ({ variantId, dosage: 1, ...registryCallRepresentation(variantId) });
    const genome = clone(plain);
    genome.chromosomes.ECA11 = {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [call(krt25)],
      phaseResolution: 'UNRESOLVED',
    };
    genome.unplacedCalls = [call(sp6)];
    expect(projectLegacyColorGenotype(genome)).toEqual(projectLegacyColorGenotype(plain));
  });

  it('still refuses any other gene the old colour record has no place for', () => {
    // Old contract: Tiger Eye was the example. Stacey asked for it to be stored (29 Dec 2026,
    // Q-DESK-1337 A, Equoria-zmlf9), so a chromosome 3 marker the old record cannot spell is.
    const unspellable = 'KIT_RN1';
    for (const row of [rows[1], rows[5]]) {
      const genome = founderWithRow(row);
      genome.chromosomes.ECA3 ??= {
        copies: [
          { copyId: 'A', phasedVariants: [] },
          { copyId: 'B', phasedVariants: [] },
        ],
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      };
      genome.chromosomes.ECA3.copies[0].phasedVariants.push({
        variantId: unspellable,
        phaseQuality: 'STATISTICAL',
        ...registryCallRepresentation(unspellable),
      });
      expect(buildGenomeNativeRecord(genome)).toEqual({
        status: 'refused',
        problems: [{ code: 'projectionLoss', loss: [{ code: 'noLegacyRepresentation', variantId: unspellable }] }],
      });
    }
  });
});

describe('breeding curls', () => {
  const gametes = row => {
    const read = parentChromosomeCopies(founderWithRow(row), 'ECA11');
    expect(read.status).toBe('ready');
    return gameteDistribution(read.copies, 'ECA11', { mode: linkageModes.phasedMap });
  };
  const chanceOf = (distribution, wanted) =>
    distribution
      .filter(gamete => JSON.stringify([...gamete.variantIds].sort()) === JSON.stringify(wanted))
      .reduce((sum, gamete) => sum + gamete.probability, 0);

  it('passes the genes at the rates the map gives', () => {
    expect(chanceOf(gametes(rows[0]), [krt25])).toBeCloseTo(1, 10);
    expect(chanceOf(gametes(rows[1]), [krt25])).toBeCloseTo(0.5, 10);
    expect(chanceOf(gametes(rows[1]), [])).toBeCloseTo(0.5, 10);
    expect(chanceOf(gametes(rows[2]), [sp6])).toBeCloseTo(1, 10);
    expect(chanceOf(gametes(rows[3]), [sp6])).toBeCloseTo(0.5, 10);
    expect(chanceOf(gametes(rows[3]), [])).toBeCloseTo(0.5, 10);
    expect(chanceOf(gametes(rows[4]), [])).toBeCloseTo(0.00491, 5);
    expect(chanceOf(gametes(rows[4]), [krt25, sp6])).toBeCloseTo(0.00491, 5);
  });

  it('never gives two straight parents a curly foal', () => {
    const sireGenome = founderWithRow(rows[5], 31, 'Stallion');
    const damGenome = founderWithRow(rows[5], 32, 'Mare');
    const rng = seededRng(500);
    for (let i = 0; i < 500; i++) {
      const foal = breedFoalAppearanceGenome({
        sireGenome,
        damGenome,
        foalSex: i % 2 ? 'Colt' : 'Filly',
        rng,
        mode: linkageModes.phasedMap,
      });
      expect(foal.status).toBe('bred');
      expect(curlCopies(foal.genome).flat()).toEqual([]);
    }
  });
});
