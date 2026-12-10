/**
 * appearancePatternMasks.test.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.3, 8.6, 8.7, 9 and §19
 * "Development and rendering", "Major-pattern variance and topology"):
 * permanent component masks per family, local combination, and the eye,
 * ear, skin and hoof consequences of local intersections. Pure; no database.
 * Appearance only (q410).
 */

import { describe, it, expect } from '@jest/globals';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import {
  appearanceGenomeRecordVersion,
  legacyGenotypeFingerprint,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { newDevelopmentSeed } from '../services/appearanceMarkingGeometry.mjs';
import {
  foundationPatternExpressionGenome,
  patternMolecularInput,
  realizePatternExpression,
} from '../services/appearancePatternExpressionModel.mjs';
import { bodyColumns, columnStack, legIds, legStack, patternBodyCells } from '../services/appearancePatternBodyMap.mjs';
import { developPatternMasks } from '../services/appearancePatternFamilyFields.mjs';
import { resolveWhitePatternExpression } from '../services/appearanceWhitePatternResolver.mjs';

const deepCopy = value => JSON.parse(JSON.stringify(value));

function seededUniform(start) {
  let state = start >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
}

const seeds = (count, start = 11) => {
  const rng = seededUniform(start);
  return Array.from({ length: count }, () => newDevelopmentSeed(rng));
};

function genomeWith({ copyA = [], copyB = [], unphased = [] }) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  const chr = id => {
    const chromosome = variantRegistry[id].chromosome;
    genome.chromosomes[chromosome] ??= {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    return genome.chromosomes[chromosome];
  };
  const phased = id => ({ variantId: id, phaseQuality: 'DIRECT', ...registryCallRepresentation(id) });
  copyA.forEach(id => chr(id).copies[0].phasedVariants.push(phased(id)));
  copyB.forEach(id => chr(id).copies[1].phasedVariants.push(phased(id)));
  for (const [id, dosage] of unphased) {
    const c = chr(id);
    c.phaseResolution = 'UNRESOLVED';
    c.unphasedCalls.push({ variantId: id, dosage, ...registryCallRepresentation(id) });
  }
  return genome;
}

const baseGenome = foundationPatternExpressionGenome(seededUniform(3));
const zeroGenome = {
  byFamily: Object.fromEntries(
    Object.entries(baseGenome.byFamily).map(([family, axes]) => [
      family,
      Object.fromEntries(Object.keys(axes).map(axis => [axis, 0])),
    ]),
  ),
};

function develop(spec, seed, overrides = {}, ordinaryWhiteMasks = null) {
  const expressionGenome = deepCopy(zeroGenome);
  for (const [family, axes] of Object.entries(overrides)) {
    Object.assign(expressionGenome.byFamily[family], axes);
  }
  const molecular = patternMolecularInput(genomeWith(spec));
  const expression = realizePatternExpression({ molecular, expressionGenome, seed });
  return developPatternMasks({ seed, expression, ordinaryWhiteMasks });
}

const cellsOf = predicate => patternBodyCells.filter(predicate).map(c => c.cellId);
const headCells = cellsOf(c => c.zone === 'head');
const trunkCells = cellsOf(c => c.zone === 'neck' || c.zone === 'body' || c.zone === 'leg');
const dorsalMidlineCells = cellsOf(c => c.dorsalMidline);
const distalLegCells = legIds.flatMap(leg => legStack(leg).slice(0, 3));
const share = (cells, ids) => ids.reduce((sum, id) => sum + (cells[id] ?? 0), 0) / ids.length;

/** White cells of every column-side stack form a run from the top, from the bottom, or both. */
function stacksTouchAMidline(cells) {
  return bodyColumns.every(column =>
    ['left', 'right'].every(side => {
      const white = columnStack(column, side).map(id => (cells[id] ?? 0) > 0);
      let top = 0;
      while (top < white.length && white[top]) {
        top += 1;
      }
      let bottom = white.length - 1;
      while (bottom >= top && white[bottom]) {
        bottom -= 1;
      }
      return white.slice(top, bottom + 1).every(v => !v);
    }),
  );
}

describe('permanent component masks (spec §19 development)', () => {
  it('two TO horses with the same genotype and breeding values develop different body masks; one seed never changes', () => {
    const list = seeds(20);
    const ids = list.map(seed => develop({ copyA: ['KIT_TO'] }, seed).components.tobiano.maskId);
    expect(new Set(ids).size).toBeGreaterThanOrEqual(15);
    expect(develop({ copyA: ['KIT_TO'] }, list[0])).toEqual(develop({ copyA: ['KIT_TO'] }, list[0]));
  });
});

describe('family topology (spec §8.2, §19 major-pattern topology)', () => {
  it.each([
    ['minimal', -2],
    ['high', 2],
  ])('tobiano keeps its own topology at %s expression', (_label, level) => {
    let crossings = 0;
    for (const seed of seeds(150, level > 0 ? 21 : 22)) {
      const { cells, details } = develop({ copyA: ['KIT_TO'] }, seed, {
        tobiano: { totalWhiteLiability: level, dorsalCrossingSpan: level },
      }).components.tobiano;
      expect(share(cells, headCells)).toBeLessThanOrEqual(share(cells, trunkCells));
      expect(legIds.some(leg => (cells[legStack(leg)[0]] ?? 0) > 0)).toBe(true);
      expect(stacksTouchAMidline(cells)).toBe(true);
      crossings += details.dorsalCrossing ? 1 : 0;
    }
    if (level > 0) {
      expect(crossings).toBeGreaterThan(120);
    }
  });

  it('an isolated frame mask never whitens the topline and mostly keeps lower legs dark', () => {
    let frameDistal = 0;
    let tobianoDistal = 0;
    for (const seed of seeds(200, 31)) {
      const frame = develop({ unphased: [['EDNRB_O', 1]] }, seed).components.frameOvero.cells;
      const tobiano = develop({ copyA: ['KIT_TO'] }, seed).components.tobiano.cells;
      expect(dorsalMidlineCells.filter(id => (frame[id] ?? 0) > 0)).toEqual([]);
      frameDistal += share(frame, distalLegCells);
      tobianoDistal += share(tobiano, distalLegCells);
    }
    expect(frameDistal).toBeLessThan(tobianoDistal / 5);
  });

  it('adding tobiano may whiten the topline in the combined mask while frame keeps its own rules', () => {
    let combinedDorsal = 0;
    for (const seed of seeds(100, 41)) {
      const result = develop({ copyA: ['KIT_TO'], unphased: [['EDNRB_O', 1]] }, seed);
      const frame = result.components.frameOvero.cells;
      expect(dorsalMidlineCells.filter(id => (frame[id] ?? 0) > 0)).toEqual([]);
      for (const id of dorsalMidlineCells) {
        const entry = result.combined.melanocyteAbsence[id];
        if (entry) {
          expect(entry.sources).not.toContain('frameOvero');
          combinedDorsal += 1;
        }
      }
    }
    expect(combinedDorsal).toBeGreaterThan(0);
  });

  it('splash white rises from the belly on each side; the topline whitens only above a fully white side', () => {
    for (const seed of seeds(100, 51)) {
      const { cells } = develop({ unphased: [['MITF_SW1', 1]] }, seed).components.splash;
      for (const column of bodyColumns) {
        const sides = ['left', 'right'].map(side => {
          const [, ...lateralAndVentral] = columnStack(column, side);
          const white = lateralAndVentral.map(id => (cells[id] ?? 0) > 0);
          const first = white.indexOf(true);
          if (first >= 0) {
            expect(white.slice(first).every(Boolean)).toBe(true);
          }
          return white.every(Boolean);
        });
        if ((cells[columnStack(column, 'left')[0]] ?? 0) > 0) {
          expect(sides.some(Boolean)).toBe(true);
        }
      }
    }
  });

  it('W20 alone is never near-white; W1 is near-white with retained pigment islands', () => {
    const bodyCells = cellsOf(c => c.zone === 'body');
    for (const seed of seeds(80, 61)) {
      const w20 = develop({ copyA: ['KIT_W20'] }, seed).components.kitWhite;
      expect(w20.details.nearWhite).toBe(false);
      expect(share(w20.cells, bodyCells)).toBeLessThan(0.5);
    }
    let nearWhite = 0;
    for (const seed of seeds(80, 62)) {
      const w1 = develop({ copyA: ['KIT_W1'] }, seed).components.kitWhite;
      if (w1.details.nearWhite) {
        nearWhite += 1;
        expect(w1.details.retainedPigment.every(id => !(id in w1.cells))).toBe(true);
      }
    }
    expect(nearWhite).toBeGreaterThan(60);
  });

  it('classic roan keeps the head and lower legs darker than the body', () => {
    const body = cellsOf(c => c.zone === 'body');
    const lowerLegs = legIds.flatMap(leg => legStack(leg).slice(0, 4));
    for (const seed of seeds(60, 71)) {
      const roan = develop({ unphased: [['KIT_RN1', 1]] }, seed).components.classicRoan;
      expect(roan.channel).toBe('hairDepigmentation');
      expect(share(roan.cells, headCells)).toBeLessThan(share(roan.cells, body));
      expect(share(roan.cells, lowerLegs)).toBeLessThan(share(roan.cells, body));
    }
  });

  it('LP siblings differ in spots; LP/LP carries fewer spots than LP/n', () => {
    const spotTotal = spots => Object.values(spots).reduce((a, b) => a + b, 0);
    let single = 0;
    let double = 0;
    const layouts = new Set();
    for (const seed of seeds(80, 81)) {
      const lp = develop({ copyA: ['TRPM1_LP'] }, seed).components.leopardComplex;
      expect(lp.channel).toBe('leopardWhite');
      layouts.add(JSON.stringify(lp.details.spots));
      single += spotTotal(lp.details.spots);
      double += spotTotal(
        develop({ copyA: ['TRPM1_LP'], copyB: ['TRPM1_LP'] }, seed).components.leopardComplex.details.spots,
      );
    }
    expect(layouts.size).toBeGreaterThan(60);
    expect(double).toBeLessThan(single / 2);
  });
});

describe('local combination and anatomy (spec §8.3 steps 4-6, §9)', () => {
  it('combines component masks locally without adding white points', () => {
    for (const seed of seeds(40, 91)) {
      const result = develop(
        {
          copyA: ['KIT_TO'],
          unphased: [
            ['MITF_SW1', 1],
            ['EDNRB_O', 1],
          ],
        },
        seed,
      );
      for (const [cellId, entry] of Object.entries(result.combined.melanocyteAbsence)) {
        const expected =
          1 -
          entry.sources.reduce((product, family) => product * (1 - (result.components[family].cells[cellId] ?? 0)), 1);
        expect(entry.coverage).toBeCloseTo(expected, 2);
        expect(entry.coverage).toBeLessThanOrEqual(1);
      }
    }
  });

  it('splash siblings differ in whether zero, one or two eyes are intersected; iris follows the local mask', () => {
    const blueEyes = new Set();
    for (const seed of seeds(200, 101)) {
      const { combined, localAnatomy } = develop({ unphased: [['MITF_SW1', 1]] }, seed);
      let count = 0;
      for (const side of ['left', 'right']) {
        const coverage = combined.melanocyteAbsence[`${side}Eye`]?.coverage ?? 0;
        const iris = localAnatomy.eyes[side].iris;
        expect(iris).toBe(coverage >= 0.75 ? 'blue' : coverage > 0 ? 'partBlue' : 'brown');
        count += iris === 'brown' ? 0 : 1;
      }
      blueEyes.add(count);
    }
    expect([...blueEyes].sort()).toEqual([0, 1, 2]);
  });

  it('ears, skin and hooves follow the local masks; LP white leaves the skin dark', () => {
    for (const seed of seeds(60, 111)) {
      const { combined, localAnatomy, components } = develop(
        { copyA: ['TRPM1_LP'], unphased: [['MITF_SW1', 1]] },
        seed,
      );
      for (const side of ['left', 'right']) {
        const ear = combined.melanocyteAbsence[`${side}Ear`]?.coverage ?? 0;
        expect(localAnatomy.ears[side]).toBe(ear > 0 ? 'depigmented' : 'pigmented');
      }
      for (const leg of legIds) {
        const coronet = combined.melanocyteAbsence[legStack(leg)[0]]?.coverage ?? 0;
        const stripes = components.leopardComplex.details.hoofStripes[leg];
        const expected = coronet >= 0.75 ? 'light' : coronet > 0 || stripes > 0 ? 'striped' : 'dark';
        expect(localAnatomy.hooves[leg].horn).toBe(expected);
      }
      for (const cellId of Object.keys(combined.leopardWhite)) {
        if (!combined.melanocyteAbsence[cellId]) {
          expect(localAnatomy.skin[cellId]).not.toBe('pink');
        }
      }
    }
  });

  it('ordinary leg white reaches the hoof: stocking light, heel spot striped, plain leg dark', () => {
    const [seed] = seeds(1, 121);
    const leg = (height, ermineSpots = 0) => ({
      maskId: 'x',
      height,
      medialLateralSkew: 0,
      boundaryIrregularity: 0,
      ermineSpots,
    });
    const { localAnatomy, components } = develop(
      {},
      seed,
      {},
      {
        faceMarkingMask: null,
        legMarkingMasks: { frontLeft: leg(700), frontRight: leg(30), hindLeft: null, hindRight: leg(300, 1) },
      },
    );
    expect(components.ordinaryWhite.channel).toBe('melanocyteAbsence');
    expect(localAnatomy.hooves.frontLeft.horn).toBe('light');
    expect(localAnatomy.hooves.frontRight.horn).toBe('striped');
    expect(localAnatomy.hooves.hindLeft.horn).toBe('dark');
    expect(localAnatomy.hooves.hindRight.horn).toBe('striped');
    expect(localAnatomy.eyes.left.iris).toBe('brown');
  });
});

describe('resolveWhitePatternExpression (dark resolver)', () => {
  function stored(genome) {
    expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
    const colorGenotype = { synthetic: JSON.stringify(genome) };
    return {
      stored: {
        recordVersion: appearanceGenomeRecordVersion,
        status: 'converted',
        sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
        sexChromosomes: sexChromosomesFor('Mare'),
        genome,
        unresolved: [],
        reconciliations: [],
        problems: [],
      },
      source: { colorGenotype, sex: 'Mare' },
    };
  }

  it('needs the permanent developmental seed and never writes masks into the genome', () => {
    const { stored: record, source } = stored(genomeWith({ copyA: ['KIT_TO'], unphased: [['MITF_SW1', 1]] }));
    expect(resolveWhitePatternExpression(record, source, {}).reason).toBe('developmentSeedMissing');
    const before = deepCopy(record);
    const [seed] = seeds(1, 131);
    const result = resolveWhitePatternExpression(record, source, { developmentSeed: seed });
    expect(result.status).toBe('resolved');
    expect(Object.keys(result.components).sort()).toEqual(['splash', 'tobiano']);
    expect(result.expression.byFamily.tobiano.present).toBe(true);
    expect(record).toEqual(before);
    expect(JSON.stringify(record)).not.toMatch(/maskId|melanocyteAbsence/);
    expect(resolveWhitePatternExpression(record, source, { developmentSeed: seed })).toEqual(result);
  });
});
