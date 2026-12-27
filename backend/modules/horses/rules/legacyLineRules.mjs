/**
 * Which horses are a Legacy Line: ancestors honored for what their descendants did
 * (Equoria-jcdh5). No database and no clock. Nothing here changes a stat, a score or a price.
 *
 * Sources: Stacey's rulings Q-DESK-773 (three generations and the four tests), 1023 (points),
 * 1024 (at most 30 points from one branch) and 1031 (the best rank in any kind of competition).
 *
 * How a family is read:
 * - A branch is one son or daughter of the ancestor and everything behind it.
 * - A descendant counts once, through its closest link. Between equally close branches the
 *   elder son or daughter (lowest horse id) gets the points, never the parent read first.
 * - The branch limit trims points only. The Distinguished and Elite counts are never trimmed.
 * - The rank is the Prestige rank, not the Conformation title "Distinguished", and the
 *   ancestor's own rank counts for nothing.
 *
 * Inbreeding counts every repeated ancestor instead (Q-DESK-822). The two must not share code.
 *
 * Parents are fixed at birth and ranks are never lost, so neither is anything counted here.
 */

import { prestigeRankAtLeast } from '../../../constants/prestigeRanks.mjs';

/** Stored with every Legacy Line, so lines named by later rules can be told apart. */
export const legacyLineRulesVersion = 'legacyLine.1';

const legacyLineNumbers = Object.freeze({
  generations: 3,
  /** Points as a son or daughter, a grandfoal and a great-grandfoal. */
  pointsByRank: Object.freeze({
    recognized: Object.freeze([0, 0, 0]),
    accomplished: Object.freeze([4, 2, 1]),
    distinguished: Object.freeze([8, 4, 2]),
    elite: Object.freeze([16, 8, 4]),
    renowned: Object.freeze([24, 12, 6]),
    legendary: Object.freeze([40, 20, 10]),
  }),
  branchPointLimit: 30,
  scoreNeeded: 40,
  branchesNeeded: 2,
  distinguishedOrHigherNeeded: 4,
  eliteOrHigherNeeded: 1,
});

/**
 * Sort the rows once, for any number of ancestors. Each row is read one time, so judging every
 * ancestor of a night from one index does not go through all rows again for each of them.
 *
 * @param {object} rows
 * @param {Iterable<{ id: number, sireId: number|null, damId: number|null }>} rows.parentRows -
 *   one row per horse: every ranked horse and its ancestors, up to the ancestors to be judged
 * @param {Iterable<{ horseId: number, rank: string|null }>} rows.rankRows - every rank a horse
 *   reached in every scope, in any order. Horses without a rank may be left out
 * @returns {{ foalsOf: Map<number, number[]>, bestRankOf: Map<number, string> }}
 */
export function indexLegacyLineFamilies({ parentRows, rankRows }) {
  const foalsOf = new Map();
  for (const { id, sireId, damId } of parentRows) {
    // A column left out of the read would silently cost an ancestor its line.
    if (sireId === undefined || damId === undefined) {
      throw new Error(`Pedigree row of horse ${id} was read without its parents`);
    }
    for (const parentId of [sireId, damId]) {
      if (parentId === null) {
        continue;
      }
      const foals = foalsOf.get(parentId);
      if (foals) {
        foals.push(id);
      } else {
        foalsOf.set(parentId, [id]);
      }
    }
  }

  const bestRankOf = new Map();
  for (const { horseId, rank } of rankRows) {
    if (rank !== null && !prestigeRankAtLeast(bestRankOf.get(horseId) ?? null, rank)) {
      bestRankOf.set(horseId, rank);
    }
  }
  return { foalsOf, bestRankOf };
}

/**
 * Every descendant within three generations, once each, at its closest link. The walk goes down
 * one generation at a time, so the first generation that reaches a horse is its closest.
 */
function closestDescendants(ancestorId, foalsOf) {
  const reached = new Set([ancestorId]);
  const descendants = [];
  let parents = new Map([[ancestorId, null]]);
  for (let generation = 1; generation <= legacyLineNumbers.generations; generation++) {
    const branchOf = new Map();
    for (const [parentId, parentBranchId] of parents) {
      for (const horseId of foalsOf.get(parentId) ?? []) {
        if (reached.has(horseId)) {
          continue;
        }
        const branchId = parentBranchId ?? horseId;
        const otherBranchId = branchOf.get(horseId);
        if (otherBranchId === undefined || branchId < otherBranchId) {
          branchOf.set(horseId, branchId);
        }
      }
    }
    for (const [horseId, branchId] of branchOf) {
      reached.add(horseId);
      descendants.push({ horseId, generation, branchId });
    }
    parents = branchOf;
  }
  return descendants;
}

/**
 * Judge one ancestor. The work grows with its own descendants within three generations and with
 * nothing else in the index.
 *
 * @param {number} ancestorId
 * @param {ReturnType<typeof indexLegacyLineFamilies>} families
 * @returns {{
 *   isLegacyLine: boolean,
 *   score: number,
 *   branchCount: number,
 *   distinguishedOrHigherCount: number,
 *   eliteOrHigherCount: number,
 *   evidence: Array<{ horseId: number, generation: number, branchId: number, bestRank: string, points: number }>,
 * }} the evidence is every descendant that brings points, by horse id, before the branch limit
 */
export function judgeLegacyLine(ancestorId, { foalsOf, bestRankOf }) {
  const evidence = [];
  for (const descendant of closestDescendants(ancestorId, foalsOf)) {
    const bestRank = bestRankOf.get(descendant.horseId);
    const points = bestRank
      ? legacyLineNumbers.pointsByRank[bestRank][descendant.generation - 1]
      : 0;
    if (points > 0) {
      evidence.push({ ...descendant, bestRank, points });
    }
  }
  evidence.sort((a, b) => a.horseId - b.horseId);

  const branchPoints = new Map();
  let distinguishedOrHigherCount = 0;
  let eliteOrHigherCount = 0;
  for (const { branchId, bestRank, points } of evidence) {
    branchPoints.set(branchId, (branchPoints.get(branchId) ?? 0) + points);
    distinguishedOrHigherCount += prestigeRankAtLeast(bestRank, 'distinguished') ? 1 : 0;
    eliteOrHigherCount += prestigeRankAtLeast(bestRank, 'elite') ? 1 : 0;
  }

  let score = 0;
  for (const points of branchPoints.values()) {
    score += Math.min(points, legacyLineNumbers.branchPointLimit);
  }
  const branchCount = branchPoints.size;

  return {
    isLegacyLine:
      score >= legacyLineNumbers.scoreNeeded &&
      branchCount >= legacyLineNumbers.branchesNeeded &&
      distinguishedOrHigherCount >= legacyLineNumbers.distinguishedOrHigherNeeded &&
      eliteOrHigherCount >= legacyLineNumbers.eliteOrHigherNeeded,
    score,
    branchCount,
    distinguishedOrHigherCount,
    eliteOrHigherCount,
    evidence,
  };
}
