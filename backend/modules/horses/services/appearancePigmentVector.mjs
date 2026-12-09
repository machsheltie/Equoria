/**
 * appearancePigmentVector.mjs
 *
 * Genetics Equoria-8xxnf.12: the continuous pigment vector and the dilution
 * interaction graph. Dark until the cutover (q404, q440, Q-GEN-CUTOVER): only
 * the dark molecular naming reads it, and no response carries it.
 *
 * A coat is resolved as channels, not as a string. The base pigment (MC1R and
 * ASIP, read by the molecular resolver) and the inherited quantitative axes
 * build the birth vector: red hair (depth, hue, saturation), black hair (depth
 * and its bay distribution), skin, iris and mane-tail contrast. Each molecular
 * dilution then multiplies the intensity of only the channels it acts on:
 *
 *   - cream, one copy: red hair only, so it is cryptic on a black (smoky black)
 *   - cream, two copies: red and black hair, pink skin, blue eyes
 *   - cream with a pearl in trans (the compound): both hairs, pale skin, light eyes
 *   - pearl, two copies: both hairs, pale skin, light eyes; one copy is carried
 *   - snowdrop, two copies or with sunshine in trans: like double cream
 *   - sunshine, two copies: a moderate dilution, flagged research-only (q408)
 *   - champagne: both hairs, mottled skin, amber eyes
 *   - true dun: body hair only; points keep full pigment; primitive marks
 *   - nd1: primitive marks only, never a dilution (owner q395)
 *   - silver: black hair only, most of all in the mane and tail
 *   - mushroom, two copies: red hair only
 *
 * The factors are implementation values chosen for those qualitative channel
 * effects, not measured constants. They multiply, so order never matters. A
 * dilution present in the DNA that changes no pigmented channel is cryptic.
 * A compound whose expression depends on unknown phase applies only what is
 * certain (a single cream stays a single cream) and is reported as phase
 * dependent. The dilution class is read off the final vector (base family +
 * the dilutions that changed a visible channel); it classifies a phenotype and
 * never feeds inheritance. Gray, roan, leopard complex and white patterns are
 * overlays: reported, never applied, so the birth color underneath survives.
 *
 * Appearance only (q410): no health effect. Pure: no database, never throws.
 */

export const pigmentVectorVersion = 1;

export const pigmentVectorChannels = Object.freeze([
  'redHair',
  'blackHair',
  'skin',
  'iris',
  'maneTail',
]);

const neutralScore = 500;

/**
 * Channel factors per dilution state. Hair parts: body, points (mane and tail)
 * and legs; legs follow points unless a transform names them. A factor of 1 is omitted.
 */
const dilutionTransforms = Object.freeze({
  cream: { redHair: { body: 0.45, points: 0.45 } },
  creamDouble: {
    redHair: { body: 0.1, points: 0.1 },
    blackHair: { body: 0.25, points: 0.25 },
    skin: 0.15,
    iris: 0.2,
  },
  creamPearl: {
    redHair: { body: 0.25, points: 0.25 },
    blackHair: { body: 0.5, points: 0.5 },
    skin: 0.5,
    iris: 0.45,
  },
  pearl: {
    redHair: { body: 0.6, points: 0.6 },
    blackHair: { body: 0.7, points: 0.7 },
    skin: 0.55,
    iris: 0.55,
  },
  snowdrop: {
    redHair: { body: 0.1, points: 0.1 },
    blackHair: { body: 0.2, points: 0.2 },
    skin: 0.15,
    iris: 0.2,
  },
  snowdropSunshine: {
    redHair: { body: 0.2, points: 0.2 },
    blackHair: { body: 0.35, points: 0.35 },
    skin: 0.3,
    iris: 0.3,
  },
  sunshine: {
    redHair: { body: 0.5, points: 0.5 },
    blackHair: { body: 0.75, points: 0.75 },
    skin: 0.6,
    iris: 0.6,
  },
  champagne: {
    redHair: { body: 0.55, points: 0.55 },
    blackHair: { body: 0.45, points: 0.45 },
    skin: 0.5,
    iris: 0.5,
  },
  trueDun: { redHair: { body: 0.7 }, blackHair: { body: 0.7 } },
  // Silver dilutes black (eumelanin) hair and acts most strongly on mane and
  // tail ("points"); the black lower legs are diluted only to a dark grey, so
  // the legs stay at least as dark as the body (a silver bay keeps dark legs).
  // Sources: Brunberg et al. 2006, BMC Genetics 7:46 (PMEL17 missense, silver);
  // UC Davis Veterinary Genetics Laboratory silver test summary.
  silver: { blackHair: { body: 0.55, points: 0.25, legs: 0.8 } },
  mushroom: { redHair: { body: 0.6, points: 0.6 } },
});

/** Dilutions whose evidence is research-only (q408: Sunshine). */
const researchOnlyDilutions = new Set(['sunshine', 'snowdropSunshine']);

/** White-pattern channels, in the resolver's order; with gray, roan and LP they overlay. */
const whiteOverlayChannels = [
  'dominantWhite',
  'tobiano',
  'sabino1',
  'splash',
  'frameOvero',
  'edenWhite',
];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function score(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return neutralScore;
  }
  return Math.min(1000, Math.max(0, Math.round(value)));
}

function birthVector(family, scores, bayBlackDistribution) {
  const hasRed = family !== 'black';
  const hasBlack = family !== 'red';
  let distribution = 0;
  if (family === 'black') {
    distribution = 1000;
  } else if (family === 'bay') {
    distribution = score(bayBlackDistribution);
  }
  return {
    redHair: {
      present: hasRed,
      depth: score(scores.pheomelaninDepth),
      hue: score(scores.pheomelaninHue),
      saturation: score(scores.pigmentSaturation),
      bodyIntensity: 1,
      pointIntensity: 1,
      legIntensity: 1,
    },
    blackHair: {
      present: hasBlack,
      depth: score(scores.eumelaninDepth),
      distribution,
      bodyIntensity: 1,
      pointIntensity: 1,
      legIntensity: 1,
    },
    skin: { pigmentation: 1, mottled: false },
    iris: { pigmentation: 1, amber: false },
    maneTail: { contrast: score(scores.maneTailContrast), hair: hasBlack ? 'black' : 'red' },
    primitiveMarks: 'none',
  };
}

const isOn = expression => expression === 'expressed' || expression === 'cryptic';

/**
 * The dilution states the DNA calls for: applied (certain), carried, phase
 * dependent and unresolved.
 */
function dilutionStates({ dilutions, limitedCalls }) {
  const applied = [];
  const carried = [];
  const phaseDependent = [];
  const unresolved = [];
  const creamCopies = dilutions.cream?.copies ?? 0;
  const pearl = dilutions.pearl ?? {};
  if (creamCopies >= 2) {
    applied.push('creamDouble');
  } else if (creamCopies === 1 && pearl.expression === 'expressed') {
    applied.push('creamPearl');
  } else if (creamCopies === 1) {
    applied.push('cream');
    if (pearl.expression === 'phaseDependent') {
      phaseDependent.push('creamPearl');
    } else if (pearl.expression === 'carrier') {
      carried.push('pearl');
    }
  } else if (pearl.expression === 'expressed') {
    applied.push('pearl');
  } else if (pearl.expression === 'carrier') {
    carried.push('pearl');
  }

  const snowdrop = limitedCalls?.snowdrop ?? {};
  const sunshine = limitedCalls?.sunshine ?? {};
  if (snowdrop.expression === 'expressed' && sunshine.expression === 'expressed') {
    applied.push('snowdropSunshine');
  } else if (snowdrop.expression === 'expressed') {
    applied.push('snowdrop');
  } else if (sunshine.expression === 'expressed') {
    applied.push('sunshine');
  } else if (snowdrop.expression === 'phaseDependent' || sunshine.expression === 'phaseDependent') {
    phaseDependent.push('snowdropSunshine');
  }
  for (const [name, call] of [
    ['snowdrop', snowdrop],
    ['sunshine', sunshine],
  ]) {
    if (call.expression === 'carrier') {
      carried.push(name);
    }
  }

  if (isOn(dilutions.champagne?.expression)) {
    applied.push('champagne');
  }
  if (isOn(dilutions.trueDun?.expression)) {
    applied.push('trueDun');
  }
  for (const name of ['silver', 'mushroom']) {
    const expression = dilutions[name]?.expression;
    if (isOn(expression)) {
      applied.push(name);
    } else if (expression === 'carrier') {
      carried.push(name);
    } else if (expression === 'unresolved') {
      unresolved.push(name);
    }
  }
  return { applied, carried, phaseDependent, unresolved };
}

/** Multiply one dilution into the vector; returns the transforms that touched a present channel. */
function applyDilution(vector, dilution) {
  const visibleTransforms = [];
  const researchOnly = researchOnlyDilutions.has(dilution);
  for (const [channel, effect] of Object.entries(dilutionTransforms[dilution])) {
    if (channel === 'skin' || channel === 'iris') {
      vector[channel].pigmentation *= effect;
      visibleTransforms.push({ dilution, channel, part: 'whole', factor: effect, researchOnly });
      continue;
    }
    if (!vector[channel].present) {
      continue;
    }
    for (const [part, factor] of Object.entries(effect)) {
      if (part === 'legs') {
        continue;
      }
      const key = part === 'body' ? 'bodyIntensity' : 'pointIntensity';
      vector[channel][key] *= factor;
      visibleTransforms.push({ dilution, channel, part, factor, researchOnly });
      if (part === 'points' && effect.legs === undefined) {
        vector[channel].legIntensity *= factor;
      }
    }
    if (effect.legs !== undefined) {
      vector[channel].legIntensity *= effect.legs;
      visibleTransforms.push({
        dilution,
        channel,
        part: 'legs',
        factor: effect.legs,
        researchOnly,
      });
    }
  }
  if (dilution === 'champagne') {
    vector.skin.mottled = true;
    vector.iris.amber = true;
  }
  if (dilution === 'trueDun') {
    vector.primitiveMarks = 'dun';
  }
  return visibleTransforms;
}

/** The DNA name of an applied state, for the expressed and cryptic lists. */
const dilutionName = state => (state === 'creamDouble' ? 'cream' : state);

function overlaysOf(interpretation) {
  const patterns = isPlainObject(interpretation.patterns) ? interpretation.patterns : {};
  const overlays = [];
  if (interpretation.gray?.present === true) {
    overlays.push('gray');
  }
  for (const channel of ['classicRoan', 'leopardComplex', 'brindle', ...whiteOverlayChannels]) {
    if (patterns[channel]?.present === true) {
      overlays.push(channel);
    }
  }
  return overlays;
}

/**
 * Resolve a horse's continuous pigment vector from its molecular
 * interpretation and its inherited quantitative axes (0-1000 scores).
 *
 * @param {object} interpretation - the molecular resolver's interpretation
 * @param {{ scores?: object, bayBlackDistribution?: number }} [inputs]
 * @returns {{ status: 'resolved', vectorVersion: number, birth: object, transforms: object[],
 *   expressedDilutions: string[], crypticDilutions: string[], carriedDilutions: string[],
 *   phaseDependentDilutions: string[], unresolvedDilutions: string[], dilutionClass: string,
 *   overlays: string[] } | { status: 'rejected', reason: string }}
 */
export function resolvePigmentVector(interpretation, inputs = {}) {
  try {
    const family = interpretation?.basePigment?.family;
    if (!['red', 'black', 'bay'].includes(family) || !isPlainObject(interpretation.dilutions)) {
      return { status: 'rejected', reason: 'unresolvedBasePigment' };
    }
    const safeInputs = isPlainObject(inputs) ? inputs : {};
    const scores = isPlainObject(safeInputs.scores) ? safeInputs.scores : {};
    const birth = birthVector(family, scores, safeInputs.bayBlackDistribution);

    const states = dilutionStates(interpretation);
    const transforms = [];
    const expressed = new Set();
    const cryptic = new Set();
    for (const state of states.applied) {
      const touched = applyDilution(birth, state);
      transforms.push(...touched);
      (touched.length > 0 ? expressed : cryptic).add(dilutionName(state));
    }
    if (
      birth.primitiveMarks === 'none' &&
      (interpretation.dilutions.trueDun?.nonDunPrimitiveCopies ?? 0) > 0
    ) {
      birth.primitiveMarks = 'nonDunPrimitive';
    }
    birth.maneTail.intensity =
      birth.maneTail.hair === 'black'
        ? birth.blackHair.pointIntensity
        : birth.redHair.pointIntensity;

    const expressedDilutions = [...expressed].sort();
    return {
      status: 'resolved',
      vectorVersion: pigmentVectorVersion,
      basePigmentFamily: family,
      birth,
      transforms,
      expressedDilutions,
      crypticDilutions: [...cryptic].sort(),
      carriedDilutions: [...new Set(states.carried)].sort(),
      phaseDependentDilutions: states.phaseDependent,
      unresolvedDilutions: states.unresolved,
      dilutionClass: [family, ...expressedDilutions].join('+'),
      // q408/q411: Sunshine evidence is research-only; a name must not read this class as settled.
      researchOnlyDilutions: expressedDilutions.filter(name => researchOnlyDilutions.has(name)),
      dilutionClassResearchOnly: transforms.some(entry => entry.researchOnly),
      overlays: overlaysOf(interpretation),
    };
  } catch (error) {
    return { status: 'rejected', reason: 'vectorFailed', message: String(error?.message ?? error) };
  }
}
