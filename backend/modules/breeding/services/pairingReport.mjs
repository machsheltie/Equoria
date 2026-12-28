/**
 * A Breeding Specialist's report on a mare and a stallion (Equoria-omqzc.9): the horses that stand
 * more than once behind a foal of theirs, and the two side by side. It breeds nothing.
 *
 * Only facts any player can already read on a horse's page are in it, by name (q274, S-Q9): never
 * breed odds, genes, a trait of any kind, or what inbreeding costs a foal in numbers
 * (Q-DESK-1042 A). Both halves name every field they carry, so a new column reaches nobody.
 */

import { getHorseAgeYears, liveHorseSex } from '../../../utils/horseAge.mjs';
import { asFlagArray, asFlagObject } from '../../../utils/jsonbArrayGuard.mjs';
import {
  calculateOverallConformation,
  conformationRegions,
  fetchPedigreeGraph,
  pedigreeAppearancesWithPath,
  penaltyWindowGenerations,
  standardGaits,
  storedMarkingsOf,
  visibleWhitePattern,
} from '../../horses/index.mjs';

const reportVersion = 1;
const weakerFoalLine = 'A foal from this pair would be born a little weaker for it.';
const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];

const horseColumns = {
  id: true,
  name: true,
  sex: true,
  age: true,
  dateOfBirth: true,
  phenotype: true,
  // Read only to tell which white pattern shows. It is never saved.
  colorGenotype: true,
  conformationScores: true,
  gaitScores: true,
  breed: { select: { name: true } },
};

const wordOrNull = value => (typeof value === 'string' && value.length > 0 ? value : null);
const scoreOrNull = value => (Number.isFinite(value) ? value : null);
/** `names` picked out of a JSON column's object, each read by `read`. */
const pick = (names, source, read) =>
  Object.fromEntries(names.map(name => [name, read(source[name])]));

function legMarkingsOf(value) {
  const legs = asFlagObject(value);
  return Object.keys(legs).length > 0 ? pick(legNames, legs, wordOrNull) : null;
}

function conformationOf(value) {
  const scores = asFlagObject(value);
  if (!conformationRegions.some(region => Number.isFinite(scores[region]))) {
    return null;
  }
  return {
    ...pick(conformationRegions, scores, scoreOrNull),
    overallConformation:
      scoreOrNull(scores.overallConformation) ?? calculateOverallConformation(scores),
  };
}

function gaitScoresOf(value) {
  const scores = asFlagObject(value);
  if (!standardGaits.some(gait => Number.isFinite(scores[gait]))) {
    return null;
  }
  const gaiting = asFlagArray(scores.gaiting).map(entry => ({
    name: wordOrNull(entry?.name),
    score: scoreOrNull(entry?.score),
  }));
  return {
    ...pick(standardGaits, scores, scoreOrNull),
    gaiting: gaiting.length > 0 ? gaiting : null,
  };
}

/** One horse as the report saves it. Its id is for the server only. */
function savedHorse(row, now) {
  const phenotype = asFlagObject(row.phenotype);
  const { faceMarking, legMarkings } = storedMarkingsOf(phenotype);
  return {
    id: row.id,
    name: row.name,
    breed: row.breed?.name ?? null,
    sex: liveHorseSex(row, now),
    age: getHorseAgeYears(row.dateOfBirth, now),
    colorName: wordOrNull(phenotype.colorName),
    shade: wordOrNull(phenotype.shade),
    faceMarking,
    legMarkings: legMarkingsOf(legMarkings),
    whitePattern: visibleWhitePattern(row),
    conformation: conformationOf(row.conformationScores),
    gaitScores: gaitScoresOf(row.gaitScores),
  };
}

/** The ids of every horse a saved report names: the pair, then the shared ancestors. */
export const savedHorseIds = ({ mare, stallion, sharedAncestors }) =>
  [mare, stallion, ...sharedAncestors].map(({ id }) => id);

/** One saved horse as a player reads it. */
function shownHorse(saved, nameOf) {
  return {
    name: nameOf(saved),
    breed: saved.breed,
    sex: saved.sex,
    age: saved.age,
    colorName: saved.colorName,
    shade: saved.shade,
    faceMarking: saved.faceMarking,
    legMarkings: legMarkingsOf(saved.legMarkings),
    whitePattern: saved.whitePattern,
    conformation: conformationOf(saved.conformation),
    gaitScores: gaitScoresOf(saved.gaitScores),
  };
}

/** Every horse that stands more than once among the appearances foaling counts, nearest first. */
function sharedAncestorsOf(graph, sireId, damId) {
  const placesById = new Map();
  for (const { id, path } of pedigreeAppearancesWithPath(
    graph,
    sireId,
    damId,
    penaltyWindowGenerations,
  )) {
    placesById.set(id, [...(placesById.get(id) ?? []), path]);
  }
  return [...placesById]
    .filter(([, places]) => places.length > 1)
    .map(([id, places]) => ({ id, name: graph.get(id).name, places }));
}

/**
 * The report on a pair, as it is saved (SpecialistReport.snapshot). It holds horse ids, so send
 * pairingReportView of it, never this. Reads only. The caller has already asked
 * pairingReportRefusal and holds both horses.
 *
 * @param {object} client - the order's transaction client
 * @param {{ mareId: number, stallionId: number, specialistName: string, now: Date }} order
 * @returns {Promise<object>}
 */
export async function buildPairingReport(client, { mareId, stallionId, specialistName, now }) {
  const rows = await client.horse.findMany({
    where: { id: { in: [mareId, stallionId] } },
    select: horseColumns,
  });
  const [mare, stallion] = [mareId, stallionId].map(id => {
    const row = rows.find(horse => horse.id === id);
    if (!row) {
      throw new Error(`A pairing report was asked for a horse that is not there: ${id}`);
    }
    return savedHorse(row, now);
  });
  const graph = await fetchPedigreeGraph(
    [stallionId, mareId],
    penaltyWindowGenerations,
    {},
    client,
  );
  return {
    version: reportVersion,
    specialistName,
    mare,
    stallion,
    sharedAncestors: sharedAncestorsOf(graph, stallionId, mareId),
  };
}

/**
 * What a player reads of a saved report. `places` are the paths from the foal: ['sire', 'dam'] is
 * the sire's dam.
 *
 * @param {object} snapshot - from buildPairingReport
 * @param {{ specialistName?: string|null }} [current] - the specialist's name today, if they are
 *   still here; else the name saved with the report is shown
 * @param {Map<number, string>} [current.namesById] - the names today of the horses still here, by
 *   id (savedHorseIds); a horse that is not in it keeps the name saved with the report
 */
export function pairingReportView(snapshot, { specialistName, namesById } = {}) {
  if (snapshot?.version !== reportVersion) {
    throw new Error(`A pairing report cannot be read in version ${snapshot?.version}`);
  }
  const { mare, stallion, sharedAncestors } = snapshot;
  const nameOf = ({ id, name }) => namesById?.get(id) ?? name;
  return {
    preparedBy: specialistName ?? snapshot.specialistName,
    mare: shownHorse(mare, nameOf),
    stallion: shownHorse(stallion, nameOf),
    sharedAncestors: sharedAncestors.map(saved => ({ name: nameOf(saved), places: saved.places })),
    foalNote: sharedAncestors.length > 0 ? weakerFoalLine : null,
  };
}
