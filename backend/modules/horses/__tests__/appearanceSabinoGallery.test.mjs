/**
 * appearanceSabinoGallery.test.mjs
 *
 * Equoria-vt530: the white genes behind the 14 entries of the Equine Tapestry sabino gallery, in
 * the hidden white-pattern model. Twelve entries have a known gene; two (Old King, "unidentified
 * white mutations") have none, so the game has no gene and no name for them.
 *
 * The values are game choices after the approved research note; the shares are read from 2,000
 * fixed seeds and are bounds, never "always" or "never". Pure; no database. Appearance only (q410).
 */

import { createHash } from 'node:crypto';
import { describe, it, expect } from '@jest/globals';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { knownCisHaplotypes, variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import {
  appearanceGenomeRecordVersion,
  legacyGenotypeFingerprint,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { newDevelopmentSeed } from '../services/appearanceMarkingGeometry.mjs';
import { buildFoundationOrdinaryWhite, buildInheritedOrdinaryWhite } from '../services/appearanceMarkingRecord.mjs';
import { patternVariantPriors } from '../services/appearancePatternVariantPriors.mjs';
import {
  foundationPatternExpressionGenome,
  patternMolecularInput,
  patternVariantMeans,
  realizePatternExpression,
} from '../services/appearancePatternExpressionModel.mjs';
import { legIds, legStack, patternBodyCells } from '../services/appearancePatternBodyMap.mjs';
import { developPatternMasks } from '../services/appearancePatternFamilyFields.mjs';
import { resolveWhitePatternExpression } from '../services/appearanceWhitePatternResolver.mjs';

function seededUniform(start) {
  let state = start >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
}

const seeds = (count, start) => {
  const rng = seededUniform(start);
  return Array.from({ length: count }, () => newDevelopmentSeed(rng));
};

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

function genomeWith({ copyA = [], copyB = [], unphased = [] }) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  const chr = id => {
    const { chromosome } = variantRegistry[id];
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

/** A made-up stored record of a genome: it proves the look of those genes, not that the horse can be stored. */
function madeUpRecord(genome) {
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

function resolved(spec, options) {
  const { stored, source } = madeUpRecord(genomeWith(spec));
  const result = resolveWhitePatternExpression(stored, source, options);
  expect(result.status).toBe('resolved');
  return result;
}

const both = ids => ({ copyA: ids, copyB: ids });
const opposite = (a, b) => ({ copyA: [a].flat(), copyB: [b].flat() });
const unresolvedPair = (a, b) => ({
  unphased: [
    [a, 1],
    [b, 1],
  ],
});

const molecularOf = spec => patternMolecularInput(genomeWith(spec));
const meansOf = (spec, options) => patternVariantMeans(molecularOf(spec), options).byFamily;
const kitMean = (spec, options) => meansOf(spec, options).kitWhite.meanShift;
const timesW20 = (shift, factor = 1.2) =>
  Object.fromEntries(Object.entries(shift).map(([axis, v]) => [axis, v > 0 ? v * factor : v]));
const closeTo = shift => Object.fromEntries(Object.entries(shift).map(([axis, v]) => [axis, expect.closeTo(v, 4)]));

const horses = 2000;
const galleryHorses = seeds(horses, 530).map((seed, i) => ({
  seed,
  expressionGenome: foundationPatternExpressionGenome(seededUniform(7000 + i)),
}));

/** The drawn horses of a genotype, one per seed; with `marksOf` their ordinary marks are drawn too. */
function drawnHorses(spec, marksOf = () => null) {
  const molecular = molecularOf(spec);
  return galleryHorses.map(({ seed, expressionGenome }, i) => {
    const ordinaryWhiteMasks = marksOf(i);
    const expression = realizePatternExpression({
      molecular,
      expressionGenome,
      seed,
      ordinaryWhiteDrawn: ordinaryWhiteMasks !== null,
    });
    return { expression, ...developPatternMasks({ seed, expression, ordinaryWhiteMasks }) };
  });
}

const nearWhiteShare = spec =>
  drawnHorses(spec).filter(horse => horse.components.kitWhite.details.nearWhite).length / horses;

/** Ordinary marks as the game builds them for a horse with these genes. */
function ordinaryMarks(count, start, wPair) {
  const rng = seededUniform(start);
  return Array.from({ length: count }, () => {
    const built = buildFoundationOrdinaryWhite({ colorGenotype: { W_DominantWhite: wPair }, rng });
    return built.development.ordinaryWhiteMasks;
  });
}

const cellsOf = predicate => patternBodyCells.filter(predicate).map(cell => cell.cellId);
const eyeCells = ['leftEye', 'rightEye'];
const headCells = cellsOf(cell => cell.zone === 'head');
const legCells = legIds.flatMap(leg => legStack(leg));
const faceAndLegCells = [...headCells, ...legCells];
const pick = (cells, ids) => Object.fromEntries(ids.filter(id => cells[id]).map(id => [id, cells[id]]));
const without = (cells, ids) => Object.fromEntries(Object.entries(cells).filter(([id]) => !ids.includes(id)));
const averageCoverage = (list, ids) =>
  list.reduce(
    (sum, horse) => sum + ids.reduce((s, id) => s + (horse.combined.melanocyteAbsence[id]?.coverage ?? 0), 0),
    0,
  ) /
  (list.length * ids.length);

describe('the 12 gallery entries with a known gene', () => {
  // How each gene looks is in the averages and shares below; this is the way a stored horse takes.
  it.each([
    ['Sabino1', 'KIT_SB1'],
    ['White1', 'KIT_W1'],
    ['White2', 'KIT_W2'],
    ['White3', 'KIT_W3'],
    ['White4', 'KIT_W4'],
    ['White5', 'KIT_W5'],
    ['White10', 'KIT_W10'],
    ['White14', 'KIT_W14'],
    ['White15', 'KIT_W15'],
    ['White19', 'KIT_W19'],
    ['White20', 'KIT_W20'],
    ['White22', 'KIT_W22'],
  ])('%s gives its own white, the same every time the horse is drawn', (_entry, variantId) => {
    for (const developmentSeed of seeds(5, 14)) {
      const horse = resolved({ copyA: [variantId] }, { developmentSeed });
      expect(horse.maskPresence.presentFamilies).toEqual([variantId === 'KIT_SB1' ? 'sabino1' : 'dominantWhite']);
      expect(horse.expression.byFamily.kitWhite.units).toEqual([
        expect.objectContaining({ unitId: variantId, kind: 'variant', copies: 1 }),
      ]);
      expect(Object.keys(horse.components)).toEqual(['kitWhite']);
      expect(resolved({ copyA: [variantId] }, { developmentSeed })).toEqual(horse);
    }
  });

  it('marks its results with the raised versions', () => {
    const horse = resolved({ copyA: ['KIT_W5'] }, { developmentSeed: seeds(1, 14)[0] });
    expect(horse.expression.modelVersion).toBe(2);
    expect(horse.fieldVersion).toBe(2);
  });
});

describe('the two gallery entries without a known gene', () => {
  it('a horse without a KIT white gene gets no KIT pattern', () => {
    const [developmentSeed] = seeds(1, 15);
    const plain = resolved({}, { developmentSeed });
    expect(plain.expression.byFamily.kitWhite).toEqual({ present: false });
    expect(plain.components).toEqual({});
    expect(resolved({ copyA: ['KIT_TO'] }, { developmentSeed }).components.kitWhite).toBeUndefined();
  });

  it('the registry has no Old King, no founder allele and no generic sabino', () => {
    const ids = [...Object.keys(variantRegistry), ...Object.keys(knownCisHaplotypes)];
    expect(ids.length).toBeGreaterThan(60);
    expect(ids.filter(id => /old_?king|founder|unidentified|sabino/i.test(id))).toEqual([]);
  });
});

describe('averages of the changed genes', () => {
  it('W22 alone has the look of the W22 chromosome that was measured, its W20 included', () => {
    expect(kitMean({ copyA: ['KIT_W22'] })).toEqual(kitMean({ copyA: ['KIT_W20', 'KIT_W22'] }));
    expect(kitMean({ copyA: ['KIT_W22'] })).toMatchObject({ facialWhite: 2.2, nearWhiteLiability: -0.3 });
  });

  it('SB1: less body white with one copy, two copies as before', () => {
    expect(kitMean({ copyA: ['KIT_SB1'] })).toEqual({
      facialWhite: 1.3,
      legWhite: 1.5,
      bellySpotting: 0.8,
      bodyPatchExtent: -0.3,
      roaningTicking: 0.8,
      boundaryIrregularity: 1,
      nearWhiteLiability: -2.5,
      retainedPigmentIslands: 0,
      asymmetry: 0,
    });
    // The values of two copies before Equoria-vt530, read from master 827ce719e.
    expect(kitMean(both(['KIT_SB1']))).toEqual({
      facialWhite: 2.3,
      legWhite: 2.5,
      bellySpotting: 2.2,
      bodyPatchExtent: 0.4,
      roaningTicking: 1.2,
      boundaryIrregularity: 1,
      nearWhiteLiability: 1.5,
      retainedPigmentIslands: 0,
      asymmetry: 0,
    });
  });

  it('W15 and W19 have their own values, and a second copy turns the horse near-white', () => {
    expect(kitMean({ copyA: ['KIT_W15'] })).toMatchObject({
      facialWhite: 2,
      legWhite: 2,
      bellySpotting: 1.8,
      bodyPatchExtent: 1.5,
      roaningTicking: 0.4,
      boundaryIrregularity: 0.8,
      nearWhiteLiability: -0.7,
    });
    expect(kitMean({ copyA: ['KIT_W19'] })).toMatchObject({
      facialWhite: 2,
      legWhite: 1.8,
      bellySpotting: 1.5,
      bodyPatchExtent: 0.8,
      roaningTicking: 0,
      boundaryIrregularity: 0.6,
      nearWhiteLiability: -1,
    });
    for (const [id, nearWhite] of [
      ['KIT_W15', 1.3],
      ['KIT_W19', 0.6],
    ]) {
      const one = kitMean({ copyA: [id] });
      const two = kitMean(both([id]));
      expect(two.nearWhiteLiability).toBeCloseTo(nearWhite, 4);
      for (const axis of ['facialWhite', 'legWhite', 'bellySpotting', 'bodyPatchExtent']) {
        expect(two[axis]).toBeCloseTo(1.5 * one[axis], 4);
      }
    }
  });

  it.each(['KIT_W32', 'KIT_W34', 'KIT_W35'])(
    'a second copy of the mild gene %s adds a little white and takes none away',
    id => {
      const one = kitMean({ copyA: [id] });
      const two = kitMean(both([id]));
      for (const axis of ['facialWhite', 'legWhite', 'bellySpotting']) {
        expect(two[axis]).toBeCloseTo(1.5 * one[axis], 4);
      }
      for (const axis of Object.keys(one)) {
        expect(two[axis]).toBeGreaterThanOrEqual(one[axis]);
      }
      // Horses with two copies are colored: the second copy does not push toward near-white.
      expect(two.nearWhiteLiability).toBe(one.nearWhiteLiability);
    },
  );

  // Fingerprints read from master 827ce719e, before this change.
  it('every other white gene, and one copy of the mild ones, is as before', () => {
    const changed = ['KIT_SB1', 'KIT_W15', 'KIT_W19', 'KIT_W22', 'KIT_W32', 'KIT_W34', 'KIT_W35'];
    const unphasable = ['kitWhiteUnknownLegacy', 'splashUnknownLegacy', 'roanUnknownKit', 'RFWD3_PATN1'];
    const averages = id => {
      const specs = unphasable.includes(id)
        ? [{ unphased: [[id, 1]] }, { unphased: [[id, 2]] }]
        : [{ copyA: [id] }, both([id])];
      return specs.map(spec => Object.values(meansOf(spec)).map(family => [family.meanShift, family.sdScale]));
    };
    const others = Object.keys(patternVariantPriors)
      .filter(id => !changed.includes(id))
      .sort();
    expect(others).toEqual(expect.arrayContaining(['KIT_W1', 'KIT_W5', 'KIT_W10', 'KIT_W14', 'KIT_W20']));
    expect(fingerprint(others.map(averages))).toBe('36bd01ae31db4fe1');
    expect(fingerprint(['KIT_W32', 'KIT_W34', 'KIT_W35'].map(id => kitMean({ copyA: [id] })))).toBe('c24048b9d354a677');
  });
});

describe('W20 beside another white gene: which chromosome it is on', () => {
  it.each([
    ['W5', 'KIT_W5', 2.3],
    ['W10', 'KIT_W10', 2],
    ['W22', 'KIT_W22', 1.7],
  ])('W20 opposite %s pushes toward near-white; not when the chromosomes are unknown', (_name, id, amount) => {
    const partner = kitMean({ copyA: [id] });
    const enhanced = timesW20(partner);
    const pushed = { ...enhanced, nearWhiteLiability: enhanced.nearWhiteLiability + amount };
    expect(kitMean(opposite(id, 'KIT_W20'))).toEqual(closeTo(pushed));
    expect(kitMean(opposite('KIT_W20', id))).toEqual(closeTo(pushed));

    const unknown = meansOf(unresolvedPair(id, 'KIT_W20')).kitWhite;
    expect(unknown.meanShift).toEqual(closeTo(enhanced));
    expect(unknown.interactions.map(i => i.ruleId)).toContain('kitPhaseUnresolved');
  });

  it.each(['KIT_W5', 'KIT_W10'])('W20 on the same chromosome as %s gives no push', id => {
    expect(kitMean({ copyA: [id, 'KIT_W20'] })).toEqual(closeTo(timesW20(kitMean({ copyA: [id] }))));
  });

  it('W20 opposite another W gene without a report gives no push', () => {
    for (const id of ['KIT_W1', 'KIT_W13', 'KIT_W15', 'KIT_W19', 'KIT_W35']) {
      expect(kitMean(opposite(id, 'KIT_W20'))).toEqual(closeTo(timesW20(kitMean({ copyA: [id] }))));
    }
  });

  it('SB1 with W20 gets the same push however the two are arranged', () => {
    const enhanced = timesW20(kitMean({ copyA: ['KIT_SB1'] }));
    const pushed = closeTo({ ...enhanced, nearWhiteLiability: -2.5 + 1.6 });
    expect(kitMean(opposite('KIT_SB1', 'KIT_W20'))).toEqual(pushed);
    expect(kitMean({ copyA: ['KIT_SB1', 'KIT_W20'] })).toEqual(pushed);
    expect(kitMean(unresolvedPair('KIT_SB1', 'KIT_W20'))).toEqual(pushed);
  });

  it('with several partners the largest push counts, once', () => {
    const partners = kitMean({ copyA: ['KIT_W5', 'KIT_SB1'] });
    const all = kitMean({ copyA: ['KIT_W5', 'KIT_SB1'], copyB: ['KIT_W20'] });
    expect(all.nearWhiteLiability).toBeCloseTo(partners.nearWhiteLiability + 2.3, 4);
  });

  // The W20 of a joined W20+W22 chromosome pushes SB1 too; its factor is already in the joined value.
  it.each([
    ['SB1 first', opposite('KIT_SB1', ['KIT_W20', 'KIT_W22'])],
    ['W20+W22 first', opposite(['KIT_W20', 'KIT_W22'], 'KIT_SB1')],
  ])('SB1 across from W20+W22, %s: its push once, with no factor and no wider spread', (_name, spec) => {
    // W22 alone has the joined value, so without any W20 this is the same pair of looks, unpushed.
    const plain = meansOf(opposite('KIT_SB1', 'KIT_W22')).kitWhite;
    expect(plain.meanShift.nearWhiteLiability).toBeCloseTo(-0.3, 4);

    const joined = meansOf(spec).kitWhite;
    expect(joined.units.map(unit => unit.unitId)).toEqual(['KIT_SB1', 'KIT_W20_W22']);
    expect(joined.meanShift).toEqual({ ...plain.meanShift, nearWhiteLiability: 1.3 });
    expect(joined.sdScale).toBe(plain.sdScale);
  });

  it('SB1 and W20+W22 with a W20 of its own too: still only the largest push, once', () => {
    const all = kitMean(opposite(['KIT_SB1', 'KIT_W20'], ['KIT_W20', 'KIT_W22']));
    expect(all.nearWhiteLiability).toBeCloseTo(-0.3 + 1.7, 4);
  });

  it.each([
    ['W15', 'KIT_W15', 0.9],
    ['W19', 'KIT_W19', 0.6],
  ])('SB1 beside %s and W20: the SB1 push reaches them, once', (_name, id, nearWhite) => {
    const partners = kitMean(opposite('KIT_SB1', id));
    const pushed = closeTo({ ...timesW20(partners), nearWhiteLiability: nearWhite });
    expect(kitMean(opposite(['KIT_SB1', id], 'KIT_W20'))).toEqual(pushed);
    expect(kitMean(opposite(id, ['KIT_SB1', 'KIT_W20']))).toEqual(pushed);
  });

  // Three W genes: the old pair holds two, so such a horse cannot be stored today.
  it('W20 opposite W20+W22 looks like W20 opposite W22 (the look only: no such horse can be stored)', () => {
    expect(kitMean(opposite(['KIT_W20', 'KIT_W22'], 'KIT_W20'))).toEqual(kitMean(opposite('KIT_W22', 'KIT_W20')));
    const [developmentSeed] = seeds(1, 16);
    const horse = resolved(opposite(['KIT_W20', 'KIT_W22'], 'KIT_W20'), { developmentSeed });
    expect(horse.expression.byFamily.kitWhite.units.map(unit => unit.unitId)).toEqual(['KIT_W20', 'KIT_W20_W22']);
    expect(horse.expression.byFamily.kitWhite.axes).toEqual(
      resolved(opposite('KIT_W22', 'KIT_W20'), { developmentSeed }).expression.byFamily.kitWhite.axes,
    );
  });
});

describe('how many horses are near-white (2,000 fixed seeds)', () => {
  it.each([
    ['W5', { copyA: ['KIT_W5'] }, 0.07],
    ['W10', { copyA: ['KIT_W10'] }, 0.07],
    ['W5 opposite W20', opposite('KIT_W5', 'KIT_W20'), 0.93],
    ['W10 opposite W20', opposite('KIT_W10', 'KIT_W20'), 0.87],
    ['W5 with W20, not resolved', unresolvedPair('KIT_W5', 'KIT_W20'), 0.12],
    ['W22 with W20 on one chromosome', { copyA: ['KIT_W20', 'KIT_W22'] }, 0.32],
    ['W22 alone', { copyA: ['KIT_W22'] }, 0.32],
    ['W20 opposite W22', opposite('KIT_W22', 'KIT_W20'), 0.94],
    ['W20 opposite W20+W22', opposite(['KIT_W20', 'KIT_W22'], 'KIT_W20'), 0.94],
    ['W22 with W20, not resolved', unresolvedPair('KIT_W22', 'KIT_W20'), 0.35],
    ['SB1 with W20', opposite('KIT_SB1', 'KIT_W20'), 0.15],
    ['W15', { copyA: ['KIT_W15'] }, 0.16],
    ['W15 with W20', opposite('KIT_W15', 'KIT_W20'), 0.21],
    ['W19', { copyA: ['KIT_W19'] }, 0.07],
    ['W19, two copies', both(['KIT_W19']), 0.79],
    ['W19 with W20', opposite('KIT_W19', 'KIT_W20'), 0.12],
    ['W19+W34+W35 on one chromosome', { copyA: ['KIT_W19', 'KIT_W34', 'KIT_W35'] }, 0.07],
  ])('%s: within 5 points of the approved share', (_name, spec, share) => {
    expect(Math.abs(nearWhiteShare(spec) - share)).toBeLessThanOrEqual(0.05);
  });

  it.each([
    ['SB1', { copyA: ['KIT_SB1'] }],
    ['W20', { copyA: ['KIT_W20'] }],
    ['W32, two copies', both(['KIT_W32'])],
    ['W34, two copies', both(['KIT_W34'])],
    ['W35, two copies', both(['KIT_W35'])],
  ])('%s: at most 1%%', (_name, spec) => {
    expect(nearWhiteShare(spec)).toBeLessThanOrEqual(0.01);
  });

  it.each([
    ['W1', { copyA: ['KIT_W1'] }],
    ['W14', { copyA: ['KIT_W14'] }],
    ['SB1, two copies', both(['KIT_SB1'])],
    ['W15, two copies', both(['KIT_W15'])],
  ])('%s: at least 94%%', (_name, spec) => {
    expect(nearWhiteShare(spec)).toBeGreaterThanOrEqual(0.94);
  });
});

describe('W20 has one owner for face and legs: the ordinary marks', () => {
  const w20Horses = [
    ['one copy', { copyA: ['KIT_W20'] }, 'W20/w'],
    ['two copies', both(['KIT_W20']), 'W20/W20'],
  ];

  it.each(w20Horses)(
    '%s of W20 alone: face and legs are those of the marks, the rest is unchanged',
    (_n, spec, pair) => {
      const masks = ordinaryMarks(300, 81, pair);
      const list = seeds(300, 82);
      let kitDrewFaceOrLegs = 0;
      let kitDrewBody = 0;
      let compared = 0;
      list.forEach((developmentSeed, i) => {
        const ordinaryWhiteMasks = masks[i];
        const drawn = resolved(spec, { developmentSeed, ordinaryWhiteMasks });
        const marksOnly = resolved({}, { developmentSeed, ordinaryWhiteMasks });
        const patternOnly = resolved(spec, { developmentSeed });
        // A near-white horse is white on face and legs from the pattern itself: its own case below.
        if (drawn.components.kitWhite.details.nearWhite) {
          return;
        }
        compared += 1;
        expect(pick(drawn.combined.melanocyteAbsence, faceAndLegCells)).toEqual(
          pick(marksOnly.combined.melanocyteAbsence, faceAndLegCells),
        );
        const patternCells = patternOnly.components.kitWhite.cells;
        expect(drawn.components.kitWhite.cells).toEqual(without(patternCells, faceAndLegCells));
        kitDrewFaceOrLegs += Object.keys(pick(patternCells, faceAndLegCells)).length > 0 ? 1 : 0;
        kitDrewBody += Object.keys(drawn.components.kitWhite.cells).length > 0 ? 1 : 0;
      });
      // None of these seeds is near-white, so every one of them is compared.
      expect(compared).toBe(300);
      // The comparison is about something: the pattern does draw both without the marks.
      expect(kitDrewFaceOrLegs).toBeGreaterThan(100);
      expect(kitDrewBody).toBeGreaterThan(20);
    },
  );

  // Near-white by chance is very rare with W20 alone; a high inherited value forces it here.
  it.each(w20Horses)(
    '%s of W20 alone, near-white: the whole near-white pattern stays beside the marks',
    (_n, spec, pair) => {
      const inherited = foundationPatternExpressionGenome(seededUniform(8));
      inherited.byFamily.kitWhite.nearWhiteLiability = 10;
      const masks = ordinaryMarks(40, 87, pair);
      seeds(40, 88).forEach((developmentSeed, i) => {
        const options = { developmentSeed, expressionGenome: inherited };
        const drawn = resolved(spec, { ...options, ordinaryWhiteMasks: masks[i] }).components.kitWhite;
        const patternOnly = resolved(spec, options).components.kitWhite;
        expect(drawn.details.nearWhite).toBe(true);
        expect(drawn.details).toEqual(patternOnly.details);
        expect(drawn.cells).toEqual(patternOnly.cells);
        const whiteCells = [...headCells.filter(id => !eyeCells.includes(id)), ...legCells].filter(
          id => !drawn.details.retainedPigment.includes(id),
        );
        expect(whiteCells.filter(id => drawn.cells[id] !== 1)).toEqual([]);
      });
    },
  );

  // Fingerprint read from master 827ce719e, before this change.
  it('W20 alone without the marks is drawn as before', () => {
    const molecular = molecularOf({ copyA: ['KIT_W20'] });
    const cells = seeds(100, 41).map(seed => {
      const expressionGenome = foundationPatternExpressionGenome(seededUniform(5));
      const expression = realizePatternExpression({ molecular, expressionGenome, seed });
      return developPatternMasks({ seed, expression }).components.kitWhite.cells;
    });
    expect(fingerprint(cells)).toBe('fe84532f9fb2f0c9');
  });

  const partners = [
    ['SB1', { copyA: ['KIT_SB1'] }, opposite('KIT_SB1', 'KIT_W20')],
    ['W5', { copyA: ['KIT_W5'] }, opposite('KIT_W5', 'KIT_W20')],
    ['W5, not resolved', { unphased: [['KIT_W5', 1]] }, unresolvedPair('KIT_W5', 'KIT_W20')],
    ['W10', { copyA: ['KIT_W10'] }, opposite('KIT_W10', 'KIT_W20')],
    ['W15', { copyA: ['KIT_W15'] }, opposite('KIT_W15', 'KIT_W20')],
    ['W19', { copyA: ['KIT_W19'] }, opposite('KIT_W19', 'KIT_W20')],
    ['W22', { copyA: ['KIT_W22'] }, opposite('KIT_W22', 'KIT_W20')],
    ['W20+W22', { copyA: ['KIT_W20', 'KIT_W22'] }, opposite(['KIT_W20', 'KIT_W22'], 'KIT_W20')],
    [
      'an unknown old W',
      { unphased: [['kitWhiteUnknownLegacy', 1]] },
      unresolvedPair('kitWhiteUnknownLegacy', 'KIT_W20'),
    ],
  ];

  it.each(partners)(
    'beside %s: face and leg averages are the partner’s own when the marks are drawn',
    (_n, alone, pair) => {
      const own = kitMean(alone);
      const drawn = kitMean(pair, { ordinaryWhiteDrawn: true });
      const notDrawn = kitMean(pair);
      for (const axis of ['facialWhite', 'legWhite']) {
        expect(drawn[axis]).toBe(own[axis]);
        expect(notDrawn[axis]).toBeCloseTo(1.2 * own[axis], 4);
      }
      // Everything else W20 does stays.
      expect(without(drawn, ['facialWhite', 'legWhite'])).toEqual(without(notDrawn, ['facialWhite', 'legWhite']));
      expect(drawn.bellySpotting).toBeCloseTo(1.2 * own.bellySpotting, 4);
    },
  );

  it.each(partners)(
    'beside %s: the finished face and leg values are the partner’s too, seed by seed',
    (_n, alone, pair) => {
      const marks = ordinaryMarks(1, 83, 'W20/w')[0];
      let bellyDiffers = 0;
      galleryHorses.slice(0, 25).forEach(({ seed: developmentSeed, expressionGenome }) => {
        const options = { developmentSeed, expressionGenome };
        const axes = (spec, extra) => resolved(spec, { ...options, ...extra }).expression.byFamily.kitWhite.axes;
        const own = axes(alone, { ordinaryWhiteMasks: marks });
        const drawn = axes(pair, { ordinaryWhiteMasks: marks });
        const notDrawn = axes(pair, {});
        expect([drawn.facialWhite, drawn.legWhite]).toEqual([own.facialWhite, own.legWhite]);
        expect([notDrawn.facialWhite, notDrawn.legWhite]).not.toEqual([own.facialWhite, own.legWhite]);
        expect(without(drawn, ['facialWhite', 'legWhite'])).toEqual(without(notDrawn, ['facialWhite', 'legWhite']));
        bellyDiffers += drawn.bellySpotting === own.bellySpotting ? 0 : 1;
      });
      expect(bellyDiffers).toBe(25);
    },
  );

  it('W5 opposite W20 is more often near-white, so its face and legs are whiter, never less white than its marks', () => {
    const marks = ordinaryMarks(horses, 84, 'W5/W20');
    const w5 = drawnHorses({ copyA: ['KIT_W5'] }, i => marks[i]);
    const pair = drawnHorses(opposite('KIT_W5', 'KIT_W20'), i => marks[i]);
    expect(averageCoverage(pair, legCells)).toBeGreaterThan(averageCoverage(w5, legCells));
    expect(averageCoverage(pair, headCells)).toBeGreaterThan(averageCoverage(w5, headCells));

    let nearWhiteHorses = 0;
    const wrong = [];
    for (const { components, combined } of pair) {
      for (const [id, coverage] of Object.entries(components.ordinaryWhite.cells)) {
        if (combined.melanocyteAbsence[id].coverage < coverage) {
          wrong.push(`lighter than its marks: ${id}`);
        }
      }
      const { nearWhite, retainedPigment } = components.kitWhite.details;
      if (nearWhite) {
        nearWhiteHorses += 1;
        const white = [...legCells, ...headCells.filter(id => !eyeCells.includes(id) && !retainedPigment.includes(id))];
        wrong.push(...white.filter(id => components.kitWhite.cells[id] !== 1));
      }
    }
    expect(wrong).toEqual([]);
    expect(nearWhiteHorses / horses).toBeGreaterThan(0.88);
  });

  const eden = [
    ['EDXW1', 'HPS5_EDXW1'],
    ['EDXW2', 'HPS5_EDXW2'],
    ['EDXW3', 'HPS5_EDXW3'],
  ];
  const edenWithW20 = id => ({ unphased: [[id, 1]], copyA: ['KIT_W20'] });

  it.each(eden)(
    'beside Eden White %s: face and leg averages are Eden White’s own when the marks are drawn',
    (_n, id) => {
      const own = meansOf({ unphased: [[id, 1]] }).edenWhite.meanShift;
      const drawn = meansOf(edenWithW20(id), { ordinaryWhiteDrawn: true }).edenWhite.meanShift;
      const notDrawn = meansOf(edenWithW20(id)).edenWhite.meanShift;
      expect(notDrawn).toEqual(closeTo(timesW20(own, 1.25)));
      expect(drawn).toEqual({ ...notDrawn, facialWhite: own.facialWhite, legWhite: own.legWhite });
    },
  );

  it('EDXW1 has the numbers of the approved table', () => {
    const table = (spec, options) => {
      const { facialWhite, legWhite, bellyBodySpotting, eyeIntersectionLiability } = meansOf(spec, options).edenWhite
        .meanShift;
      return [facialWhite, legWhite, bellyBodySpotting, eyeIntersectionLiability];
    };
    expect(table({ unphased: [['HPS5_EDXW1', 1]] })).toEqual([1, 0.9, 0.6, 0.3]);
    expect(table(edenWithW20('HPS5_EDXW1'))).toEqual([1.25, 1.125, 0.75, 0.375]);
    expect(table(edenWithW20('HPS5_EDXW1'), { ordinaryWhiteDrawn: true })).toEqual([1, 0.9, 0.75, 0.375]);
  });

  it.each(eden)('beside Eden White %s: the drawn face and legs of the Eden White layer do not change', (_n, id) => {
    const marks = ordinaryMarks(40, 85, 'W20/w');
    const fixed = faceAndLegCells.filter(cell => !eyeCells.includes(cell));
    let moreWithoutMarks = 0;
    seeds(40, 86).forEach((developmentSeed, i) => {
      const eyeless = (spec, extra) =>
        pick(resolved(spec, { developmentSeed, ...extra }).components.edenWhite.cells, fixed);
      const ordinaryWhiteMasks = marks[i];
      const own = eyeless({ unphased: [[id, 1]] }, { ordinaryWhiteMasks });
      expect(eyeless(edenWithW20(id), { ordinaryWhiteMasks })).toEqual(own);
      moreWithoutMarks += fingerprint(eyeless(edenWithW20(id), {})) === fingerprint(own) ? 0 : 1;
    });
    expect(moreWithoutMarks).toBeGreaterThan(30);
  });
});

describe('what a horse passes on', () => {
  // Fingerprints read from master 827ce719e, before this change: 40 parents and foals each.
  it.each([
    ['W20/w', 'ca98c56030b188f6'],
    ['W5/W20', '193b3f16d574c41a'],
    ['W20/W22', '193b3f16d574c41a'],
  ])('the saved face and leg white of %s horses and their foals is as before', (wPair, before) => {
    const rng = seededUniform(61);
    const colorGenotype = { W_DominantWhite: wPair };
    const families = Array.from({ length: 40 }, () => {
      const sire = buildFoundationOrdinaryWhite({ colorGenotype, rng });
      const dam = buildFoundationOrdinaryWhite({ colorGenotype: { W_DominantWhite: 'w/w' }, rng });
      const foal = buildInheritedOrdinaryWhite({
        sireBlock: sire.ordinaryWhite,
        damBlock: dam.ordinaryWhite,
        colorGenotype,
        rng,
      });
      expect(foal.ordinaryWhite.status).toBe('current');
      return [sire, foal];
    });
    expect(fingerprint(families)).toBe(before);
  });
});
