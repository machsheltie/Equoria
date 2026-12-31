/**
 * appearancePatternBodyMap.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.3 steps 4-6, 8.6, 8.7, 9): the
 * anatomical cells white-pattern masks are drawn on, the local combination
 * of component masks, and the eye, ear, skin and hoof consequences of the
 * combined masks. Dark until the cutover (q404, q440).
 *
 *   - A mask is a map from cell id to coverage in (0, 1]. Each family draws
 *     its own component mask; the combination resolves each cell locally
 *     (coverage 1 - product of (1 - component coverage)), so several patterns
 *     raise local white without adding white points (spec §8.7).
 *   - Biological channels stay apart (spec §8.6): melanocyte absence
 *     (ordinary markings and patch-white patterns), leopard white, and hair
 *     depigmentation (classic roan). Only melanocyte absence makes skin pink,
 *     an iris blue, an ear depigmented or a hoof light.
 *   - Eyes, ears, skin and hooves derive only from local intersections
 *     (spec §9): looks only (q410), never hearing, sight or health.
 *
 * Pure: no database access.
 */

import { createHash } from 'node:crypto';

export const patternBodyMapVersion = 1;

export const bodyColumns = Object.freeze([
  'neck',
  'shoulder',
  'barrelFront',
  'barrelRear',
  'flank',
  'hip',
]);
export const legIds = Object.freeze(['frontLeft', 'frontRight', 'hindLeft', 'hindRight']);
export const bodySides = Object.freeze(['left', 'right']);

const dorsalByColumn = {
  neck: 'crest',
  shoulder: 'withers',
  barrelFront: 'backFront',
  barrelRear: 'backRear',
  flank: 'loin',
  hip: 'croup',
};
const ventralByColumn = {
  neck: 'throat',
  shoulder: 'chest',
  barrelFront: 'girth',
  barrelRear: 'forebelly',
  flank: 'hindbelly',
  hip: 'groin',
};
const lateralRows = [
  ['Upper', 0.75],
  ['Mid', 0.5],
  ['Lower', 0.25],
];
/** Leg segments from the coronet upward, with their distalness. */
const legSegments = [
  ['Coronet', 1],
  ['Pastern', 0.85],
  ['Fetlock', 0.7],
  ['Cannon', 0.5],
  ['KneeHock', 0.3],
  ['UpperLeg', 0.1],
];

const capitalize = word => word[0].toUpperCase() + word.slice(1);
const lateralId = (side, column, row) => `${side}${capitalize(column)}${row}`;

function buildCells() {
  const cells = [];
  const cell = (cellId, fields) =>
    cells.push({
      cellId,
      zone: fields.zone,
      side: fields.side ?? 'midline',
      dorsalness: fields.dorsalness ?? 0.5,
      column: fields.column ?? null,
      leg: fields.leg ?? null,
      distalness: fields.distalness ?? 0,
      feature: fields.feature ?? null,
      dorsalMidline: fields.dorsalMidline === true,
    });
  cell('poll', { zone: 'head', dorsalness: 1, dorsalMidline: true });
  cell('forehead', { zone: 'head', dorsalness: 0.9 });
  cell('nasalBridge', { zone: 'head', dorsalness: 0.7 });
  cell('muzzle', { zone: 'head', dorsalness: 0.3 });
  cell('chin', { zone: 'head', dorsalness: 0.1 });
  for (const side of bodySides) {
    cell(`${side}Eye`, { zone: 'head', side, dorsalness: 0.8, feature: 'eye' });
    cell(`${side}Ear`, { zone: 'head', side, dorsalness: 1, feature: 'ear' });
    cell(`${side}Cheek`, { zone: 'head', side, dorsalness: 0.5 });
  }
  for (const column of bodyColumns) {
    const zone = column === 'neck' ? 'neck' : 'body';
    cell(dorsalByColumn[column], { zone, column, dorsalness: 1, dorsalMidline: true });
    for (const side of bodySides) {
      for (const [row, dorsalness] of lateralRows) {
        cell(lateralId(side, column, row), { zone, side, column, dorsalness });
      }
    }
    cell(ventralByColumn[column], { zone, column, dorsalness: 0 });
  }
  for (const leg of legIds) {
    const side = leg.endsWith('Left') ? 'left' : 'right';
    for (const [segment, distalness] of legSegments) {
      cell(`${leg}${segment}`, {
        zone: 'leg',
        side,
        leg,
        distalness,
        dorsalness: 0,
        feature: segment === 'Coronet' ? 'coronet' : null,
      });
    }
  }
  cell('mane', { zone: 'hair', dorsalness: 1 });
  cell('tail', { zone: 'hair', dorsalness: 1 });
  return cells.map(entry => Object.freeze(entry));
}

export const patternBodyCells = Object.freeze(buildCells());
export const patternBodyCellIds = Object.freeze(patternBodyCells.map(c => c.cellId));
export const patternCellById = Object.freeze(
  Object.fromEntries(patternBodyCells.map(c => [c.cellId, c])),
);

/** A column's cells on one side, from the dorsal midline (0) to the ventral midline (4). */
export function columnStack(column, side) {
  return [
    dorsalByColumn[column],
    ...lateralRows.map(([row]) => lateralId(side, column, row)),
    ventralByColumn[column],
  ];
}

/** A leg's cells from the coronet (0) upward. */
export const legStack = leg => legSegments.map(([segment]) => `${leg}${segment}`);

const round3 = value => Math.round(value * 1000) / 1000;

/**
 * A permanent mask id for one component: the seed, the family and the cells
 * in a fixed order.
 */
export function patternMaskId(seed, family, cells) {
  const entries = patternBodyCellIds.filter(id => cells[id] > 0).map(id => [id, cells[id]]);
  const digest = createHash('sha256')
    .update(`${patternBodyMapVersion}:${seed}:${family}:${JSON.stringify(entries)}`)
    .digest('hex');
  return `${family}Mask${digest.slice(0, 20)}`;
}

/** Keep cells with coverage above zero, rounded, in the fixed cell order. */
export function cleanCells(cells) {
  const out = {};
  for (const id of patternBodyCellIds) {
    const value = round3(Math.min(1, cells[id] ?? 0));
    if (value > 0) {
      out[id] = value;
    }
  }
  return out;
}

// --- ordinary markings on the body map --------------------------------------

/** Ordinary leg height (permille to the knee or hock) to segment coverage. */
function ordinaryLegCells(leg, mask) {
  const h = mask.height;
  const [coronet, pastern, fetlock, cannon, kneeHock] = legStack(leg);
  const at = (low, full) => (h >= full ? 1 : h >= low ? 0.5 : 0);
  return {
    [coronet]: h >= 60 ? (mask.ermineSpots > 0 ? 0.6 : 1) : 0.5,
    [pastern]: at(180, 280),
    [fetlock]: at(380, 500),
    [cannon]: at(500, 640),
    [kneeHock]: h >= 950 ? 0.5 : 0,
  };
}

/**
 * The ordinary face and leg masks (Equoria-8xxnf.13 shape) as a component on
 * the body map, so they combine locally with the pattern masks.
 *
 * @param {string} seed
 * @param {{ faceMarkingMask: object|null, legMarkingMasks: object }} masks
 */
export function ordinaryWhiteComponent(seed, masks) {
  const cells = {};
  const face = masks?.faceMarkingMask ?? null;
  if (face) {
    if (face.forehead > 0) {
      cells.forehead = Math.min(1, 0.4 + face.forehead / 1000);
    }
    if (face.nasalBridge > 0) {
      cells.nasalBridge = Math.max(0.4, face.bridgeWidth / 1000);
    }
    if (face.muzzle > 0) {
      cells.muzzle = Math.min(1, 0.4 + face.muzzle / 1000);
    }
    if (face.bridgeWidth >= 850) {
      const spread = (face.bridgeWidth - 700) / 300;
      cells.leftCheek = spread * (1 + Math.min(0, face.sideBias ?? 0));
      cells.rightCheek = spread * (1 - Math.max(0, face.sideBias ?? 0));
    }
  }
  for (const leg of legIds) {
    const mask = masks?.legMarkingMasks?.[leg] ?? null;
    if (mask && mask.height > 0) {
      Object.assign(cells, ordinaryLegCells(leg, mask));
    }
  }
  const clean = cleanCells(cells);
  return {
    channel: 'melanocyteAbsence',
    maskId: patternMaskId(seed, 'ordinaryWhite', clean),
    cells: clean,
    details: {},
  };
}

/**
 * A pattern's cells beside drawn ordinary marks (Equoria-vt530). The marks already hold the face
 * and leg white of W20, so a pattern whose only gene is W20 draws no head or leg cell. A
 * near-white pattern keeps every cell: its face and leg white is not the marks' white again.
 *
 * @param {Array<{ unitId: string }>|undefined} units - the genes behind the pattern
 * @param {{ cells: Object<string, number>, details: { nearWhite?: boolean } }} built
 */
export function withoutW20FaceAndLegs(units, { cells, details }) {
  if (
    details.nearWhite === true ||
    !units?.length ||
    units.some(unit => unit.unitId !== 'KIT_W20')
  ) {
    return cells;
  }
  return Object.fromEntries(
    Object.entries(cells).filter(([id]) => !['head', 'leg'].includes(patternCellById[id].zone)),
  );
}

// --- combination ------------------------------------------------------------

/**
 * Combine component masks cell by cell within each biological channel.
 * Every combined cell lists the components that reach it (spec §8.3 step 6).
 * Mane and tail colour are not derived here (they belong to the hair layer).
 *
 * @param {Object<string, { channel: string, cells: Object<string, number> }>} components
 */
export function combinePatternMasks(components) {
  const channels = { melanocyteAbsence: {}, leopardWhite: {}, hairDepigmentation: {} };
  for (const family of Object.keys(components).sort()) {
    const { channel, cells } = components[family];
    for (const [cellId, coverage] of Object.entries(cells)) {
      const entry = (channels[channel][cellId] ??= { coverage: 0, sources: [] });
      entry.coverage = 1 - (1 - entry.coverage) * (1 - coverage);
      entry.sources.push(family);
    }
  }
  for (const channel of Object.values(channels)) {
    for (const entry of Object.values(channel)) {
      entry.coverage = round3(entry.coverage);
    }
  }
  return channels;
}

// --- local anatomy ----------------------------------------------------------

/**
 * Eyes, ears, skin and hooves from the combined masks (spec §9). The iris is
 * brown unless a melanocyte-absence mask reaches the eye; leopard sclera,
 * mottled skin and hoof stripes come from the leopard component's details.
 * Dilution effects on the eye belong to later layers.
 *
 * @param {object} combined - combinePatternMasks output
 * @param {object} components
 */
export function localAnatomyFromMasks(combined, components) {
  const absence = id => combined.melanocyteAbsence[id]?.coverage ?? 0;
  const leopard = components.leopardComplex?.details ?? null;
  const mottled = new Set(leopard?.mottledSkin ?? []);
  const eyes = {};
  const ears = {};
  for (const side of bodySides) {
    const coverage = absence(`${side}Eye`);
    eyes[side] = {
      iris: coverage >= 0.75 ? 'blue' : coverage > 0 ? 'partBlue' : 'brown',
      sclera: leopard?.sclera?.[side] ?? 'ordinary',
      sources: combined.melanocyteAbsence[`${side}Eye`]?.sources ?? [],
    };
    ears[side] = absence(`${side}Ear`) > 0 ? 'depigmented' : 'pigmented';
  }
  const skin = {};
  for (const cell of patternBodyCells) {
    if (cell.zone === 'hair') {
      continue;
    }
    const coverage = absence(cell.cellId);
    skin[cell.cellId] =
      coverage >= 0.5
        ? 'pink'
        : coverage > 0
          ? 'partlyPink'
          : mottled.has(cell.cellId)
            ? 'mottled'
            : 'dark';
  }
  const hooves = {};
  for (const leg of legIds) {
    const coverage = absence(legStack(leg)[0]);
    const stripes = leopard?.hoofStripes?.[leg] ?? 0;
    const horn =
      coverage >= 0.75 ? 'light' : coverage > 0 ? 'striped' : stripes > 0 ? 'striped' : 'dark';
    hooves[leg] = { horn, coronetCoverage: round3(coverage), leopardStripes: stripes };
  }
  return { eyes, ears, skin, hooves };
}
