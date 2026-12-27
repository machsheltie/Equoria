/**
 * Equoria-jcdh5: which horses are a Legacy Line.
 *
 * The example numbers are those of section 4 of the Legacy Line build plan, answered with
 * Stacey's rulings: the four tests (Q-DESK-773 A), the points (1023 A), 30 points at most from
 * one branch (1024 A) and the best rank in any kind of competition (1031 A). Every number is
 * written out here on purpose, never read from the rules file. Pure functions, no database and
 * no clock.
 */

import { describe, it, expect } from '@jest/globals';
import { indexLegacyLineFamilies, judgeLegacyLine } from '../rules/legacyLineRules.mjs';

const ancestor = 1;

/** The rows of a family, growing one foal at a time. Ids go up from 2, as in the game. */
function newFamily() {
  const parentRows = [{ id: ancestor, sireId: null, damId: null }];
  const rankRows = [];
  const family = {
    parentRows,
    rankRows,
    reach(horseId, rank) {
      rankRows.push({ horseId, rank });
    },
    foal(sireId, damId, rank = null) {
      const id = parentRows.length + 1;
      parentRows.push({ id, sireId, damId });
      if (rank) {
        family.reach(id, rank);
      }
      return id;
    },
    foals(count, sireId, rank) {
      return Array.from({ length: count }, () => family.foal(sireId, null, rank));
    },
  };
  return family;
}

const judge = (family, ancestorId = ancestor) => judgeLegacyLine(ancestorId, indexLegacyLineFamilies(family));

/** The answer as the plan's table gives it: score, branches, Dist.+, Elite+, named. */
function answer(family) {
  const line = judge(family);
  return [line.score, line.branchCount, line.distinguishedOrHigherCount, line.eliteOrHigherCount, line.isLegacyLine];
}

/** The same family with its rows read the other way round. */
const backwards = ({ parentRows, rankRows }) => ({
  parentRows: [...parentRows].reverse(),
  rankRows: [...rankRows].reverse(),
});

const evidenceOf = (family, horseId) => judge(family).evidence.filter(row => row.horseId === horseId);

/** Deterministic mulberry32 in [0, 1). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function shuffled(rows, random) {
  const copy = [...rows];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Example 4a: 39 points. The first foal has a Distinguished foal with three Accomplished ones. */
function familyOneShort() {
  const family = newFamily();
  const first = family.foal(ancestor, null, 'distinguished');
  family.foal(ancestor, null, 'distinguished');
  family.foal(ancestor, null, 'elite');
  const grandfoal = family.foal(first, null, 'distinguished');
  family.foals(3, grandfoal, 'accomplished');
  return { family, grandfoal };
}

/** Example 3: exactly 40 points from four foals. */
function familyOfFour() {
  const family = newFamily();
  const [first] = family.foals(3, ancestor, 'distinguished');
  family.foal(ancestor, null, 'elite');
  return { family, first };
}

describe('the points for one descendant (Q-DESK-1023)', () => {
  it.each([
    [null, 0, 0, 0],
    ['recognized', 0, 0, 0],
    ['accomplished', 4, 2, 1],
    ['distinguished', 8, 4, 2],
    ['elite', 16, 8, 4],
    ['renowned', 24, 12, 6],
    ['legendary', 40, 20, 10],
  ])('%s: %i as a foal, %i as a grandfoal, %i as a great-grandfoal', (rank, ...points) => {
    points.forEach((expected, index) => {
      const family = newFamily();
      let parent = ancestor;
      for (let link = 0; link < index; link++) {
        parent = family.foal(parent, null);
      }
      const horseId = family.foal(parent, null, rank);
      expect(evidenceOf(family, horseId).map(row => row.points)).toEqual(expected ? [expected] : []);
      expect(judge(family).score).toBe(Math.min(expected, 30));
    });
  });
});

describe('the worked examples of the plan', () => {
  it.each([null, 'recognized'])('1. 200 foals, all of rank %s: no points and no branch', rank => {
    const family = newFamily();
    family.foals(200, ancestor, rank);
    expect(answer(family)).toEqual([0, 0, 0, 0, false]);
    expect(judge(family).evidence).toEqual([]);
  });

  it('2. one daughter with 200 Elite foals: 30 points and one branch, not named', () => {
    const family = newFamily();
    const daughter = family.foal(null, ancestor);
    family.foals(200, daughter, 'elite');
    expect(answer(family)).toEqual([30, 1, 200, 200, false]);
  });

  it('3. foals 3 Distinguished and 1 Elite: 40 points, named', () => {
    expect(answer(familyOfFour().family)).toEqual([40, 4, 4, 1, true]);
  });

  it('3b. 200 unranked foals out of one of them change nothing', () => {
    const { family, first } = familyOfFour();
    const before = judge(family);
    family.foals(200, first, null);
    expect(answer(family)).toEqual([40, 4, 4, 1, true]);
    expect(judge(family)).toEqual(before);
  });

  it('4a. 39 points: not named', () => {
    expect(answer(familyOneShort().family)).toEqual([39, 3, 4, 1, false]);
  });

  it('4b. one more Accomplished great-grandfoal, 40 points: named', () => {
    const { family, grandfoal } = familyOneShort();
    family.foal(grandfoal, null, 'accomplished');
    expect(answer(family)).toEqual([40, 3, 4, 1, true]);
  });

  it('5. five Distinguished foals, no Elite: not named', () => {
    const family = newFamily();
    family.foals(5, ancestor, 'distinguished');
    expect(answer(family)).toEqual([40, 5, 5, 0, false]);
  });

  it('6. foals Renowned, Elite and Elite, only 3 Distinguished or higher: not named', () => {
    const family = newFamily();
    family.foal(ancestor, null, 'renowned');
    family.foals(2, ancestor, 'elite');
    expect(answer(family)).toEqual([56, 3, 3, 3, false]);
  });

  it('7. a branch worth 48 gives 30, and 1 more point elsewhere makes 31: not named', () => {
    const family = newFamily();
    const great = family.foal(ancestor, null, 'elite');
    family.foals(4, great, 'elite');
    const quiet = family.foal(ancestor, null);
    family.foal(family.foal(quiet, null), null, 'accomplished');
    expect(answer(family)).toEqual([31, 2, 5, 5, false]);
  });

  it('7b. two branches, each an Elite foal with a Distinguished foal: named', () => {
    const family = newFamily();
    for (const foal of family.foals(2, ancestor, 'elite')) {
      family.foal(foal, null, 'distinguished');
    }
    expect(answer(family)).toEqual([40, 2, 4, 2, true]);
  });

  it('8a. the Elite foal of two full siblings counts once, in the elder one’s branch', () => {
    const family = newFamily();
    const mate = 900;
    const elder = family.foal(ancestor, mate);
    const younger = family.foal(ancestor, mate);
    const shared = family.foal(younger, elder, 'elite');
    expect(answer(family)).toEqual([8, 1, 1, 1, false]);
    expect(judge(family).evidence).toEqual([
      { horseId: shared, generation: 2, branchId: elder, bestRank: 'elite', points: 8 },
    ]);
  });

  it('8b. an Elite foal of the ancestor and its own daughter counts as the ancestor’s foal only', () => {
    const family = newFamily();
    const daughter = family.foal(ancestor, null);
    const foal = family.foal(ancestor, daughter, 'elite');
    expect(answer(family)).toEqual([16, 1, 1, 1, false]);
    expect(judge(family).evidence).toEqual([
      { horseId: foal, generation: 1, branchId: foal, bestRank: 'elite', points: 16 },
    ]);
  });

  it('8c. foal bred to grandfoal of another branch: the closer link wins, even over an elder branch', () => {
    const family = newFamily();
    const elder = family.foal(ancestor, null);
    const younger = family.foal(ancestor, null);
    const grandfoal = family.foal(elder, null);
    const shared = family.foal(grandfoal, younger, 'elite');
    expect(answer(family)).toEqual([8, 1, 1, 1, false]);
    expect(judge(family).evidence).toEqual([
      { horseId: shared, generation: 2, branchId: younger, bestRank: 'elite', points: 8 },
    ]);
  });

  it('9. four Distinguished foals are 32 points; one reaching Elite later makes 40: named', () => {
    const family = newFamily();
    const [first] = family.foals(4, ancestor, 'distinguished');
    expect(answer(family)).toEqual([32, 4, 4, 0, false]);
    family.reach(first, 'elite');
    expect(answer(family)).toEqual([40, 4, 4, 1, true]);
  });

  it('10. a Legendary great-great-grandfoal is out of reach: nothing', () => {
    const family = newFamily();
    const greatGrandfoal = family.foal(family.foal(family.foal(ancestor, null), null), null);
    family.foal(greatGrandfoal, null, 'legendary');
    expect(answer(family)).toEqual([0, 0, 0, 0, false]);
    expect(judge(family).evidence).toEqual([]);
  });

  it('11. two unranked foals with 3 and 2 Elite foals: 40 points, named', () => {
    const family = newFamily();
    const [first, second] = family.foals(2, ancestor, null);
    family.foals(3, first, 'elite');
    family.foals(2, second, 'elite');
    expect(answer(family)).toEqual([40, 2, 5, 5, true]);
  });

  it('12. three unranked foals with Distinguished and Elite foals: 20 points, not named', () => {
    const family = newFamily();
    const [first, second, third] = family.foals(3, ancestor, null);
    family.foals(2, first, 'distinguished');
    family.foal(second, null, 'distinguished');
    family.foal(third, null, 'elite');
    expect(answer(family)).toEqual([20, 3, 4, 1, false]);
  });
});

describe('equally close branches: the elder son or daughter gets the points', () => {
  /** Foals 9 and 10, so that comparing ids as words would pick the wrong one. */
  function sharedFoal({ fullBranch, sireFirst }) {
    const parentRows = [
      { id: 9, sireId: ancestor, damId: null },
      { id: 10, sireId: ancestor, damId: null },
      { id: 20, sireId: fullBranch, damId: null },
      { id: 30, sireId: sireFirst ? 9 : 10, damId: sireFirst ? 10 : 9 },
    ];
    const rankRows = [
      { horseId: fullBranch, rank: 'renowned' },
      { horseId: 20, rank: 'elite' },
      { horseId: 30, rank: 'elite' },
    ];
    return { parentRows, rankRows };
  }

  it.each([
    [9, true, 30, 1],
    [9, false, 30, 1],
    [10, true, 38, 2],
    [10, false, 38, 2],
  ])('branch %i is full, elder parent is the sire: %s', (fullBranch, sireFirst, score, branchCount) => {
    const family = sharedFoal({ fullBranch, sireFirst });
    for (const rows of [family, backwards(family)]) {
      expect(evidenceOf(rows, 30)).toEqual([{ horseId: 30, generation: 2, branchId: 9, bestRank: 'elite', points: 8 }]);
      expect(judge(rows)).toMatchObject({ score, branchCount });
    }
  });

  it('holds one generation further down, whichever parent is read first', () => {
    const family = newFamily();
    const [elder, younger] = family.foals(2, ancestor, null);
    const ofYounger = family.foal(younger, null);
    const ofElder = family.foal(elder, null);
    const one = family.foal(ofYounger, ofElder, 'elite');
    const other = family.foal(ofElder, ofYounger, 'elite');
    for (const rows of [family, backwards(family)]) {
      for (const horseId of [one, other]) {
        expect(evidenceOf(rows, horseId)).toEqual([
          { horseId, generation: 3, branchId: elder, bestRank: 'elite', points: 4 },
        ]);
      }
    }
  });
});

describe('the rank that counts (Q-DESK-1031)', () => {
  it('is the best over every scope and every rank reached, in any order', () => {
    const rows = [
      { scopeKey: 'overall', rank: 'recognized' },
      { scopeKey: 'ridden/Dressage', rank: 'elite' },
      { scopeKey: 'conformation/Conformation', rank: 'distinguished' },
      { scopeKey: 'overall', rank: 'accomplished' },
      { scopeKey: 'parade/Parade', rank: null },
    ];
    for (const order of [rows, [...rows].reverse()]) {
      const family = newFamily();
      const foal = family.foal(ancestor, null);
      family.rankRows.push(...order.map(row => ({ horseId: foal, ...row })));
      expect(evidenceOf(family, foal)).toEqual([
        { horseId: foal, generation: 1, branchId: foal, bestRank: 'elite', points: 16 },
      ]);
      expect(judge(family).distinguishedOrHigherCount).toBe(1);
    }
  });

  it('is never the ancestor’s own', () => {
    const { family } = familyOneShort();
    family.reach(ancestor, 'legendary');
    expect(answer(family)).toEqual([39, 3, 4, 1, false]);
  });

  it.each([undefined, 'grandChampion'])('stops on a rank the game does not know: %s', rank => {
    const family = newFamily();
    family.reach(family.foal(ancestor, null), rank);
    expect(() => judge(family)).toThrow('Unknown Prestige rank');
  });

  it.each(['sireId', 'damId'])('stops on a pedigree row read without its %s', column => {
    const { family } = familyOfFour();
    delete family.parentRows[2][column];
    expect(() => judge(family)).toThrow('Pedigree row of horse 3');
  });
});

describe('the same family always gives the same answer', () => {
  it('whatever order the rows come in, with the evidence by horse id', () => {
    const family = newFamily();
    const [first, second] = family.foals(2, ancestor, 'elite');
    const shared = family.foals(12, first, 'distinguished').map(mate => family.foal(second, mate, 'elite'));
    shared.forEach(horse => family.foal(first, horse, 'accomplished'));
    // Equally close to both branches, so the order of the rows must not choose between them.
    family.foal(second, first, 'elite');
    const expected = judge(family);
    expect(expected.evidence).toHaveLength(39);
    expect(expected.evidence.map(row => row.horseId)).toEqual(Array.from({ length: 39 }, (_, i) => i + 2));

    const random = seeded(1023);
    for (let run = 0; run < 25; run++) {
      const parentRows = shuffled(family.parentRows, random);
      const rankRows = shuffled(family.rankRows, random);
      expect(judge({ parentRows, rankRows })).toEqual(expected);
    }
  });

  it('reads each ancestor of one index on its own', () => {
    const { family, first } = familyOfFour();
    family.foal(first, null, 'legendary');
    const families = indexLegacyLineFamilies(family);
    const alone = judgeLegacyLine(first, families);
    expect(alone).toMatchObject({ score: 30, branchCount: 1, isLegacyLine: false });
    expect(judgeLegacyLine(ancestor, families)).toMatchObject({ score: 60, isLegacyLine: true });
    expect(judgeLegacyLine(first, families)).toEqual(alone);
  });
});

describe('nothing is ever lost', () => {
  const ladder = ['recognized', 'accomplished', 'distinguished', 'elite', 'renowned', 'legendary'];

  it('adding a foal or raising a rank never lowers the score, the branches or the counts', () => {
    const random = seeded(773);
    const pick = list => list[Math.floor(random() * list.length)];
    const seen = { named: 0, raisedRank: 0, twoLinks: 0, cut: 0 };

    for (let round = 0; round < 300; round++) {
      const family = newFamily();
      const rankOf = new Map();
      let before = judge(family);
      for (let step = 0; step < 40; step++) {
        // Only horses already born can be parents: a foal never changes an older horse's links.
        const line = family.parentRows.map(row => row.id);
        if (line.length > 1 && random() < 0.55) {
          const horseId = pick(line);
          const reached = (rankOf.get(horseId) ?? -1) + 1;
          if (reached < ladder.length) {
            family.reach(horseId, ladder[reached]);
            rankOf.set(horseId, reached);
            seen.raisedRank += 1;
          }
        } else {
          // Half the foals have the ancestor or an early horse as a parent, as a popular stud has.
          const one = pick(random() < 0.5 ? line.slice(0, 4) : line);
          const mates = line.filter(id => id !== one);
          const other = mates.length > 0 && random() < 0.4 ? pick(mates) : null;
          const [sireId, damId] = random() < 0.5 ? [one, other] : [other, one];
          family.foal(sireId, damId);
          seen.twoLinks += other === null ? 0 : 1;
        }

        const after = judge(family);
        const context = `round ${round}, step ${step}`;
        for (const key of ['score', 'branchCount', 'distinguishedOrHigherCount', 'eliteOrHigherCount']) {
          if (after[key] < before[key]) {
            throw new Error(`${key} fell from ${before[key]} to ${after[key]} (${context})`);
          }
        }
        if (before.isLegacyLine && !after.isLegacyLine) {
          throw new Error(`the Legacy Line was lost (${context})`);
        }
        before = after;
      }
      seen.named += before.isLegacyLine ? 1 : 0;
      seen.cut += before.evidence.reduce((sum, row) => sum + row.points, 0) > before.score ? 1 : 0;
    }

    // The random families must reach the cases that matter, or this test proves nothing.
    expect(seen.named).toBeGreaterThan(30);
    expect(seen.named).toBeLessThan(270);
    expect(seen.cut).toBeGreaterThan(30);
    expect(seen.raisedRank).toBeGreaterThan(1000);
    expect(seen.twoLinks).toBeGreaterThan(1000);
  });
});
