/**
 * appearancePatternFamilyFields.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.2, 8.3, 8.7): each white-pattern
 * family draws its own permanent component mask from its realized expression
 * vector and its own seeded developmental field, under its own topology.
 * Dark until the cutover (q404, q440); appearance only (q410).
 *
 * Topology each family keeps in its own mask: tobiano runs down from a
 * crossed topline and up from belly and legs, head no whiter than the trunk,
 * at least one white leg; frame is lateral, never on the topline, lower legs
 * mostly dark; splash rises from the belly, face and lower legs, each eye and
 * ear intersected by its own draw; KIT white spots face, legs, belly and body
 * with ticking, or goes near-white with retained pigment islands; Eden White
 * spots face, legs and belly; leopard complex is its own channel (blanket from
 * the hip forward, or whole body) with spots, sclera, mottled skin and hoof
 * stripes; classic roan keeps head, lower legs, mane and tail darker.
 *
 * The field noise is drawn per family from the developmental seed in a fixed
 * order whatever the genotype, so a horse's masks never change for its seed.
 * Masks are derived, never stored (Q-DESK-592 is open) and never inherited.
 *
 * Pure: no database access.
 */

import { boxMullerNormal, seededDevelopmentRandom } from './appearanceMarkingGeometry.mjs';
import {
  patternExpressionFamilies,
  patternFamilyDefinitions,
} from './appearancePatternExpressionPriors.mjs';
import {
  bodyColumns,
  bodySides,
  cleanCells,
  columnStack,
  combinePatternMasks,
  legIds,
  legStack,
  localAnatomyFromMasks,
  ordinaryWhiteComponent,
  patternBodyCellIds,
  patternBodyCells,
  patternCellById,
  patternMaskId,
} from './appearancePatternBodyMap.mjs';

export const patternFieldVersion = 1;

const sig = x => 1 / (1 + Math.exp(-x));
const clamp01 = value => Math.min(1, Math.max(0, value));
const cover = (score, softness) => (score > 0 ? clamp01(score / softness) : 0);
const round3 = value => Math.round(value * 1000) / 1000;
const headCellIds = patternBodyCells.filter(c => c.zone === 'head').map(c => c.cellId);
const trunkCellIds = patternBodyCells
  .filter(c => ['neck', 'body', 'leg'].includes(c.zone))
  .map(c => c.cellId);

/** The permanent developmental field of one family for one seed. */
function fieldNoise(seed, family) {
  const rng = seededDevelopmentRandom(seed, `patternField:${family}`);
  const cell = {};
  const cell2 = {};
  patternBodyCellIds.forEach(id => {
    cell[id] = boxMullerNormal(rng);
  });
  patternBodyCellIds.forEach(id => {
    cell2[id] = boxMullerNormal(rng);
  });
  const stack = {};
  for (const column of bodyColumns) {
    for (const side of bodySides) {
      stack[`${column}:${side}`] = boxMullerNormal(rng);
    }
  }
  const column = Object.fromEntries(bodyColumns.map(c => [c, boxMullerNormal(rng)]));
  const leg = Object.fromEntries(legIds.map(l => [l, boxMullerNormal(rng)]));
  const sideSign = rng() < 0.5 ? -1 : 1;
  const uniform = Array.from({ length: 16 }, () => rng());
  const normal = Array.from({ length: 4 }, () => boxMullerNormal(rng));
  return { cell, cell2, stack, column, leg, sideSign, uniform, normal };
}

/** Left/right offset from the asymmetry axis (the seed picks which side). */
const sideOffset = (asymmetry, n, side) =>
  side === 'left'
    ? n.sideSign * 0.3 * Math.abs(asymmetry)
    : side === 'right'
      ? -n.sideSign * 0.3 * Math.abs(asymmetry)
      : 0;

/** Fill cells along a run from its start: cell i gets clamp(reach - i). */
function fillRun(cells, ids, reach) {
  ids.forEach((id, i) => {
    const coverage = clamp01(reach - i);
    if (coverage > 0) {
      cells[id] = Math.max(cells[id] ?? 0, coverage);
    }
  });
}

/** Score every listed face cell with a per-cell weight. */
function faceField(cells, ids, weights, base, noiseScale, n, asymmetry, softness = 0.5) {
  for (const id of ids) {
    const side = patternCellById[id].side;
    const score =
      base + (weights[id] ?? 0) + noiseScale * n.cell[id] + sideOffset(asymmetry, n, side);
    const coverage = cover(score, softness);
    if (coverage > 0) {
      cells[id] = Math.max(cells[id] ?? 0, coverage);
    }
  }
}

const share = (cells, ids) => ids.reduce((sum, id) => sum + (cells[id] ?? 0), 0) / ids.length;

/** Seeded order of a candidate list (Fisher-Yates over the field's uniforms). */
function seededOrder(list, uniforms) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(uniforms[i % uniforms.length] * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// --- tobiano ---------------------------------------------------------------

function tobianoField(e, n) {
  const cells = {};
  const roughness = 0.9 - 0.4 * sig(e.boundaryRegularity) + 0.2 * sig(e.bodyIslandCount);
  const columnWeight = {
    neck: -1.5,
    shoulder: 0,
    barrelFront: 0.4,
    barrelRear: 0.6,
    flank: 0.5,
    hip: 0.2,
  };
  const island = 0.5 * e.bodyIslandScale;
  for (const column of bodyColumns) {
    const dorsalScore =
      e.totalWhiteLiability +
      0.6 * e.dorsalCrossingSpan +
      columnWeight[column] -
      1.2 +
      roughness * n.column[column];
    for (const side of bodySides) {
      const stack = columnStack(column, side);
      const offset = sideOffset(e.asymmetry, n, side);
      if (dorsalScore > 0) {
        const topReach =
          1 + 1.5 * dorsalScore + offset - island + 0.5 * roughness * n.stack[`${column}:${side}`];
        fillRun(cells, stack, Math.max(1, topReach));
      }
      const legBoost = column === 'shoulder' || column === 'hip' ? 0.6 * e.distalLegWhite : 0;
      const bottomReach =
        e.totalWhiteLiability + legBoost - 0.8 + offset - island + roughness * n.cell2[stack[3]];
      fillRun(cells, [...stack].reverse(), bottomReach);
    }
  }
  for (const leg of legIds) {
    const side = leg.endsWith('Left') ? 'left' : 'right';
    const reach =
      1.5 +
      1.2 * e.distalLegWhite +
      0.8 * e.totalWhiteLiability +
      0.8 * n.leg[leg] +
      sideOffset(e.asymmetry, n, side);
    fillRun(cells, legStack(leg), reach);
  }
  const faceWeights = { forehead: 0.3, nasalBridge: 0.3, muzzle: 0.3 };
  faceField(
    cells,
    headCellIds,
    faceWeights,
    e.totalWhiteLiability - 2.8 - 1.2 * e.headPigmentRetention,
    0.5,
    n,
    e.asymmetry,
  );
  // Topology: the head stays at least as dark as the trunk.
  const byCoverage = headCellIds.filter(id => cells[id] > 0).sort((a, b) => cells[a] - cells[b]);
  while (byCoverage.length > 0 && share(cells, headCellIds) > share(cells, trunkCellIds)) {
    delete cells[byCoverage.shift()];
  }
  // Topology: tobiano always shows on at least one leg.
  if (!legIds.some(leg => cells[legStack(leg)[0]] > 0)) {
    const leading = legIds.reduce((best, leg) => (n.leg[leg] > n.leg[best] ? leg : best));
    fillRun(cells, legStack(leading), 2);
  }
  const whiteBody = patternBodyCellIds.filter(
    id => cells[id] > 0 && patternCellById[id].zone === 'body',
  );
  const inkCount =
    e.inkSpotLiability + 0.5 * n.normal[0] > 0 ? 1 + Math.floor(n.uniform[0] * 3) : 0;
  const inkSpots = seededOrder(whiteBody, n.uniform).slice(0, inkCount).sort();
  const dorsalCrossing = bodyColumns.some(column => cells[columnStack(column, 'left')[0]] > 0);
  return { cells, details: { dorsalCrossing, inkSpots } };
}

// --- frame -----------------------------------------------------------------

function frameField(e, n) {
  const cells = {};
  const roughness = 0.5 + 0.4 * sig(e.boundaryIrregularity);
  const columnWeight = {
    neck: 0.3 + 0.4 * e.neckChestSpread,
    shoulder: 0.3,
    barrelFront: 0.5,
    barrelRear: 0.5,
    flank: 0.1,
    hip: -0.7,
  };
  for (const column of bodyColumns) {
    for (const side of bodySides) {
      const [, upper, mid, lower, ventral] = columnStack(column, side);
      const score =
        e.lateralBodyExtent +
        columnWeight[column] -
        0.9 +
        roughness * n.stack[`${column}:${side}`] +
        sideOffset(e.asymmetry, n, side);
      if (score <= 0) {
        continue;
      }
      cells[mid] = cover(score, 0.4);
      const lowerCoverage = cover(score - 0.6, 0.4);
      const upperCoverage = cover(score - 1 - 0.5 * Math.max(0, e.dorsalAvoidanceStrength), 0.4);
      if (lowerCoverage > 0) {
        cells[lower] = lowerCoverage;
      }
      if (upperCoverage > 0) {
        cells[upper] = upperCoverage;
      }
      if (column === 'neck' || column === 'shoulder') {
        const chest = cover(score + e.neckChestSpread - 2.2, 0.4);
        if (chest > 0) {
          cells[ventral] = Math.max(cells[ventral] ?? 0, chest);
        }
      }
    }
  }
  const faceIds = headCellIds.filter(id => !patternCellById[id].dorsalMidline);
  const faceWeights = {
    forehead: 0.3,
    nasalBridge: 0.4,
    muzzle: 0.2,
    leftCheek: -0.2,
    rightCheek: -0.2,
    leftEye: -0.6,
    rightEye: -0.6,
    leftEar: -2.5,
    rightEar: -2.5,
  };
  faceField(cells, faceIds, faceWeights, e.facialExtent - 0.6, 0.5, n, e.asymmetry);
  for (const leg of legIds) {
    for (const id of legStack(leg)) {
      const score =
        e.lateralBodyExtent -
        2.5 -
        e.legPigmentRetention -
        2 * patternCellById[id].distalness +
        0.5 * n.cell[id];
      const coverage = cover(score, 0.5);
      if (coverage > 0) {
        cells[id] = coverage;
      }
    }
  }
  // Topology: frame's own mask never crosses the topline.
  patternBodyCells.filter(c => c.dorsalMidline).forEach(c => delete cells[c.cellId]);
  return { cells, details: {} };
}

// --- splash ----------------------------------------------------------------

function splashField(e, n) {
  const cells = {};
  const crisp = sig(e.boundaryCrispness);
  const columnWeight = {
    neck: -0.4,
    shoulder: 0,
    barrelFront: 0.3,
    barrelRear: 0.3,
    flank: 0.1,
    hip: -0.2,
  };
  for (const column of bodyColumns) {
    for (const side of bodySides) {
      const reach =
        e.ventralDorsalReach +
        0.5 * e.bellySpread +
        columnWeight[column] -
        0.6 +
        0.6 * (1 - 0.5 * crisp) * n.stack[`${column}:${side}`] +
        sideOffset(e.asymmetry, n, side);
      fillRun(cells, [...columnStack(column, side)].reverse(), reach);
    }
  }
  for (const leg of legIds) {
    const side = leg.endsWith('Left') ? 'left' : 'right';
    fillRun(
      cells,
      legStack(leg),
      1 + 1.3 * e.distalLegExtent + 0.7 * n.leg[leg] + sideOffset(e.asymmetry, n, side),
    );
  }
  const faceIds = ['forehead', 'nasalBridge', 'muzzle', 'chin', 'leftCheek', 'rightCheek'];
  faceField(
    cells,
    faceIds,
    { muzzle: 0.5, chin: 0.5, nasalBridge: 0.4, forehead: 0.2, leftCheek: -0.1, rightCheek: -0.1 },
    1.1 * e.facialExtent - 0.5,
    0.5,
    n,
    e.asymmetry,
  );
  for (const side of bodySides) {
    const near = Math.max(cells[`${side}Cheek`] ?? 0, cells.forehead ?? 0);
    const eye = `${side}Eye`;
    const eyeScore =
      e.eyeIntersectionLiability -
      0.8 +
      0.3 * near +
      0.9 * n.cell[eye] +
      sideOffset(e.asymmetry, n, side);
    const eyeCoverage = cover(eyeScore, 0.8);
    if (eyeCoverage > 0) {
      cells[eye] = eyeCoverage;
    }
    const ear = `${side}Ear`;
    const earCoverage = cover(e.earDepigmentationLiability - 1.4 + 0.8 * n.cell[ear], 0.6);
    if (earCoverage > 0) {
      cells[ear] = earCoverage;
    }
  }
  return { cells, details: {} };
}

// --- KIT white (SB1, W) -------------------------------------------------------

const retainedPigmentCandidates = [
  'leftEar',
  'rightEar',
  'poll',
  'crest',
  'withers',
  'croup',
  'leftNeckUpper',
  'rightNeckUpper',
  'leftHipUpper',
  'rightHipUpper',
];

function spottingFields(cells, e, n, { face, legs, belly, bodyPatch, roaning, roughness }) {
  const faceWeights = {
    nasalBridge: 0.5,
    forehead: 0.4,
    muzzle: 0.3,
    chin: 0.3,
    leftCheek: -0.4,
    rightCheek: -0.4,
    leftEye: -1.3,
    rightEye: -1.3,
    leftEar: -2.2,
    rightEar: -2.2,
    poll: -1.6,
  };
  faceField(cells, headCellIds, faceWeights, face - 0.7, 0.6 * roughness, n, e.asymmetry);
  for (const leg of legIds) {
    const side = leg.endsWith('Left') ? 'left' : 'right';
    fillRun(
      cells,
      legStack(leg),
      0.8 + 1.5 * legs + 0.8 * roughness * n.leg[leg] + sideOffset(e.asymmetry, n, side),
    );
  }
  for (const column of bodyColumns) {
    for (const side of bodySides) {
      const stack = columnStack(column, side);
      stack.forEach((id, level) => {
        const cell = patternCellById[id];
        const bellyScore = belly - 0.9 - 0.6 * (4 - level) + 0.7 * roughness * n.cell[id];
        const patchScore = cell.dorsalMidline
          ? bodyPatch - 2.5 + 0.8 * roughness * n.cell[id]
          : bodyPatch -
            1.6 -
            0.6 * cell.dorsalness +
            0.8 * roughness * n.cell[id] +
            sideOffset(e.asymmetry, n, cell.side);
        let coverage = Math.max(level >= 3 ? cover(bellyScore, 0.5) : 0, cover(patchScore, 0.5));
        if (roaning !== null && roaning - 0.8 + 0.6 * n.cell2[id] > 0) {
          coverage = Math.max(coverage, 0.3);
        }
        if (coverage > 0) {
          cells[id] = Math.max(cells[id] ?? 0, coverage);
        }
      });
    }
  }
}

function kitWhiteField(e, n) {
  const cells = {};
  const roughness = 0.5 + 0.5 * sig(e.boundaryIrregularity);
  const nearWhite = e.nearWhiteLiability + 0.3 * n.normal[0] > 0;
  let retainedPigment = [];
  if (nearWhite) {
    for (const cell of patternBodyCells) {
      if (cell.zone !== 'hair' && cell.feature !== 'eye') {
        cells[cell.cellId] = 1;
      }
    }
    const count = Math.min(
      4,
      Math.max(0, Math.round(1 + e.retainedPigmentIslands + 0.8 * n.normal[1])),
    );
    retainedPigment = seededOrder(retainedPigmentCandidates, n.uniform).slice(0, count).sort();
    retainedPigment.forEach(id => delete cells[id]);
    // Eyes stay outside a near-white field unless the face field reaches them.
    faceField(
      cells,
      ['leftEye', 'rightEye'],
      { leftEye: -1.3, rightEye: -1.3 },
      e.facialWhite - 0.7,
      0.6 * roughness,
      n,
      e.asymmetry,
    );
  } else {
    spottingFields(cells, e, n, {
      face: e.facialWhite,
      legs: e.legWhite,
      belly: e.bellySpotting,
      bodyPatch: e.bodyPatchExtent,
      roaning: e.roaningTicking,
      roughness,
    });
  }
  return { cells, details: { nearWhite, retainedPigment } };
}

// --- Eden White ---------------------------------------------------------------

function edenWhiteField(e, n) {
  const cells = {};
  spottingFields(cells, e, n, {
    face: e.facialWhite,
    legs: e.legWhite,
    belly: e.bellyBodySpotting,
    bodyPatch: e.bellyBodySpotting - 0.8,
    roaning: null,
    roughness: 0.8,
  });
  for (const side of bodySides) {
    const eye = `${side}Eye`;
    const coverage = cover(e.eyeIntersectionLiability - 1.2 + 0.8 * n.cell2[eye], 0.8);
    if (coverage > 0) {
      cells[eye] = Math.max(cells[eye] ?? 0, coverage);
    }
  }
  return { cells, details: {} };
}

// --- leopard complex ------------------------------------------------------------

const mottledSkinCandidates = ['muzzle', 'chin', 'leftEye', 'rightEye', 'groin'];

function leopardField(e, n) {
  const cells = {};
  for (const cell of patternBodyCells) {
    let score;
    if (cell.zone === 'neck' || cell.zone === 'body') {
      const anteriorPosterior = bodyColumns.indexOf(cell.column) / (bodyColumns.length - 1);
      score =
        0.8 * e.blanketExtent + e.whiteExtent + 1.6 * anteriorPosterior + cell.dorsalness - 2.6;
    } else if (cell.zone === 'head') {
      score = e.whiteExtent - 1.8;
    } else if (cell.zone === 'leg') {
      score = e.whiteExtent - 1.2 - cell.distalness;
    } else {
      continue;
    }
    const coverage = cover(score + 0.4 * n.cell[cell.cellId], 0.4);
    if (coverage > 0) {
      cells[cell.cellId] = coverage;
    }
  }
  const spots = {};
  for (const id of patternBodyCellIds) {
    const count =
      cells[id] > 0 ? Math.floor(Math.max(0, 1.5 * (e.spotDensity + 0.6 * n.cell2[id]))) : 0;
    if (count > 0) {
      spots[id] = count;
    }
  }
  const sclera = Object.fromEntries(
    bodySides.map(side => [
      side,
      e.scleraExpression - 0.5 + 0.7 * n.cell2[`${side}Eye`] > 0 ? 'white' : 'ordinary',
    ]),
  );
  const mottledSkin = mottledSkinCandidates.filter(
    id => e.mottledSkinExpression - 0.5 + 0.7 * n.cell2[id] > 0,
  );
  const hoofStripes = Object.fromEntries(
    legIds.map((leg, i) => [
      leg,
      e.hoofStripingExpression - 0.4 + 0.7 * n.leg[leg] > 0 ? 1 + Math.floor(n.uniform[i] * 3) : 0,
    ]),
  );
  return {
    cells,
    details: {
      spots,
      spotSize: round3(sig(e.spotSize)),
      spotContrast: round3(sig(e.spotContrast)),
      retainedPigmentStrength: round3(sig(e.retainedPigmentStrength)),
      sclera,
      mottledSkin,
      hoofStripes,
      // Age progression of the stored birth pattern belongs to the varnish layer.
      varnish: { rate: e.varnishRate, endState: e.varnishEndState },
    },
  };
}

// --- classic roan ---------------------------------------------------------------

function classicRoanField(e, n) {
  const cells = {};
  const body = patternBodyCells.filter(c => c.zone === 'neck' || c.zone === 'body');
  for (const cell of body) {
    cells[cell.cellId] = 0.9 * sig(e.interspersedWhiteDensity - 0.3 + 0.3 * n.cell[cell.cellId]);
  }
  const bodyMean = share(
    cells,
    body.map(c => c.cellId),
  );
  const head = 1 - sig(e.headPigmentRetention);
  const lowerLeg = 1 - sig(e.lowerLegPigmentRetention);
  for (const id of headCellIds) {
    cells[id] = bodyMean * head * (0.8 + 0.2 * sig(n.cell[id]));
  }
  for (const leg of legIds) {
    legStack(leg).forEach((id, i) => {
      const retention = i < 4 ? lowerLeg : 0.8 * (1 - 0.5 * sig(e.lowerLegPigmentRetention));
      cells[id] = bodyMean * retention * (0.8 + 0.2 * sig(n.cell[id]));
    });
  }
  const maneTail = bodyMean * (1 - sig(e.maneTailPigmentRetention));
  cells.mane = maneTail;
  cells.tail = maneTail;
  return { cells, details: { cornSpotResponseLiability: e.cornSpotResponseLiability } };
}

const familyFields = Object.freeze({
  tobiano: tobianoField,
  frameOvero: frameField,
  splash: splashField,
  kitWhite: kitWhiteField,
  edenWhite: edenWhiteField,
  leopardComplex: leopardField,
  classicRoan: classicRoanField,
});

/**
 * Develop a horse's permanent component masks from its realized expression
 * vectors, combine them locally, and derive the local anatomy.
 *
 * @param {{ seed: string, expression: { byFamily: object }, ordinaryWhiteMasks?: object|null }} input
 */
export function developPatternMasks({ seed, expression, ordinaryWhiteMasks = null }) {
  const components = {};
  for (const family of patternExpressionFamilies) {
    const realized = expression.byFamily[family];
    if (!realized?.present) {
      continue;
    }
    const built = familyFields[family](realized.axes, fieldNoise(seed, family));
    const cells = cleanCells(built.cells);
    components[family] = {
      channel: patternFamilyDefinitions[family].channel,
      maskId: patternMaskId(seed, family, cells),
      cells,
      details: built.details,
    };
  }
  if (ordinaryWhiteMasks) {
    components.ordinaryWhite = ordinaryWhiteComponent(seed, ordinaryWhiteMasks);
  }
  const combined = combinePatternMasks(components);
  return {
    fieldVersion: patternFieldVersion,
    components,
    combined,
    localAnatomy: localAnatomyFromMasks(combined, components),
  };
}
