/**
 * The inbreeding stat and conformation penalty's arithmetic (Equoria-jmxir).
 *
 * Owner ruling Q-DESK-815 (2026-12-16): 1 percent off each stat and each
 * conformation score per duplicate ancestor within five generations, no cap.
 *
 * Owner ruling Q-DESK-821 A (2026-12-16): scores are whole numbers and the cut
 * rounds any part-point UP: every duplicate costs at least 1 point on each
 * score above 0. A foal loses `duplicates` percent of the score rounded up, and
 * never less than one point per duplicate; a score of 0 stays 0 and no score
 * goes below 0. (Before this ruling the reduction was Math.round, so 1% of a
 * score under 50 took nothing off: review-1 I1.)
 *
 * Owner ruling Q-DESK-822 B (2026-12-16): every extra appearance of a horse is
 * one more duplicate (3 appearances = 2, 4 = 3).
 *
 * Owner ruling Q-DESK-819 A (2026-12-16): only the shared horse itself is a
 * duplicate, never the horses behind it. Half-siblings are 1 duplicate and full
 * siblings 2, whatever depth the pedigree has.
 *
 * Pure functions on plain values; the real-pedigree path is in
 * foalInbreeding.integration.test.mjs.
 */

import { describe, expect, it } from '@jest/globals';
import {
  applyInbreedingConformationPenalty,
  applyInbreedingStatPenalty,
  countDuplicateAncestors,
  inbreedingPenalizedScore,
  pedigreeAppearances,
} from '../services/foalInbreeding.mjs';
import { horseStatNames } from '../services/foalLineageStatBonus.mjs';

describe('inbreeding penalty rounding (Q-DESK-815, Q-DESK-821 A)', () => {
  // Stats today are about 1-25 (store horses start at 1-20, foals near their
  // parents' average). 1% of 15 is 0.15 of a point: rounded up, so each
  // duplicate still costs a whole point (review-1 I1).
  it.each([
    // [score, duplicates, expected]
    [15, 1, 14],
    [15, 2, 13],
    [15, 3, 12],
    [25, 1, 24],
    [25, 2, 23],
    [25, 3, 22],
    [1, 1, 0],
    [1, 2, 0],
    [1, 3, 0],
    [2, 3, 0], // three points off a score of 2: stops at 0, never below
    [49, 1, 48],
    [50, 1, 49],
    [99, 2, 97],
  ])('a score of %i with %i duplicate(s) becomes %i', (score, duplicates, expected) => {
    expect(inbreedingPenalizedScore(score, duplicates)).toBe(expected);
  });

  it.each([1, 2, 3, 5, 61])('a score of 0 stays 0 with %i duplicate(s)', duplicates => {
    expect(inbreedingPenalizedScore(0, duplicates)).toBe(0);
  });

  it('above 100 the cut is the duplicates percent of the score, any part-point rounded up', () => {
    expect(inbreedingPenalizedScore(100, 1)).toBe(99);
    expect(inbreedingPenalizedScore(100, 3)).toBe(97);
    expect(inbreedingPenalizedScore(150, 1)).toBe(148); // 1.5 rounds up to 2
    expect(inbreedingPenalizedScore(150, 2)).toBe(147); // exactly 3
    expect(inbreedingPenalizedScore(150, 3)).toBe(145); // 4.5 rounds up to 5
    expect(inbreedingPenalizedScore(101, 2)).toBe(98); // 2.02 rounds up to 3
    expect(inbreedingPenalizedScore(250, 30)).toBe(175); // exactly 75
  });

  it('has no cap: 61 duplicates (the most five generations can hold) take 61%', () => {
    expect(inbreedingPenalizedScore(100, 61)).toBe(39);
  });

  it('leaves a score alone with no duplicates', () => {
    expect(inbreedingPenalizedScore(73, 0)).toBe(73);
    expect(inbreedingPenalizedScore(15, 0)).toBe(15);
  });

  it('applies to all ten stats and leaves other fields alone', () => {
    // Old contract: twelve stats (40 ... 150). Ruling CHAT-1208-TEN-STAT (Equoria-10u77.2):
    // ten stats, so 40 ... 130. Two duplicates: 2 points off up to 100; above that 2%
    // rounded up (110 -> 2.2 -> 3).
    const stats = Object.fromEntries(horseStatNames.map((stat, i) => [stat, 40 + i * 10]));
    const penalized = applyInbreedingStatPenalty({ ...stats, name: 'Foal' }, 2);
    expect(horseStatNames.map(stat => penalized[stat])).toEqual([38, 48, 58, 68, 78, 88, 98, 107, 117, 127]);
    expect(penalized).not.toHaveProperty('boldness');
    expect(penalized).not.toHaveProperty('endurance');
    expect(penalized.name).toBe('Foal');
  });

  it('applies to realistic low stats: each duplicate costs one point', () => {
    const stats = Object.fromEntries(horseStatNames.map(stat => [stat, 15]));
    Object.assign(stats, { speed: 1, stamina: 25, agility: 0 });
    const one = applyInbreedingStatPenalty(stats, 1);
    const three = applyInbreedingStatPenalty(stats, 3);
    expect([one.speed, one.stamina, one.agility, one.balance]).toEqual([0, 24, 0, 14]);
    expect([three.speed, three.stamina, three.agility, three.balance]).toEqual([0, 22, 0, 12]);
  });

  it('applies to each conformation region and recomputes the overall score from them', () => {
    const scores = {
      head: 80,
      neck: 50,
      shoulders: 90,
      back: 66,
      hindquarters: 85,
      legs: 71,
      hooves: 77,
      topline: 88,
      overallConformation: 76,
    };
    const penalized = applyInbreedingConformationPenalty(scores, 10);
    expect(penalized).toEqual({
      head: 70,
      neck: 40,
      shoulders: 80,
      back: 56,
      hindquarters: 75,
      legs: 61,
      hooves: 67,
      topline: 78,
      overallConformation: 66, // (70+40+80+56+75+61+67+78) / 8 = 65.875
    });
  });

  it('conformation regions at realistic values lose one point per duplicate', () => {
    const scores = {
      head: 15,
      neck: 1,
      shoulders: 0,
      back: 25,
      hindquarters: 15,
      legs: 15,
      hooves: 15,
      topline: 15,
      overallConformation: 12,
    };
    expect(applyInbreedingConformationPenalty(scores, 2)).toEqual({
      head: 13,
      neck: 0,
      shoulders: 0,
      back: 23,
      hindquarters: 13,
      legs: 13,
      hooves: 13,
      topline: 13,
      overallConformation: 11, // (13+0+0+23+13+13+13+13) / 8 = 11
    });
  });
});

describe('counting duplicate ancestors', () => {
  it('counts each appearance beyond the first, inside the window only', () => {
    const appearances = [
      { id: 1, generation: 2 },
      { id: 1, generation: 2 },
      { id: 1, generation: 3 },
      { id: 2, generation: 4 },
      { id: 2, generation: 5 },
      { id: 3, generation: 1 },
    ];
    expect(countDuplicateAncestors(appearances, 3)).toBe(2);
    expect(countDuplicateAncestors(appearances, 5)).toBe(3);
  });

  it('Q-DESK-822 B: a horse appearing 3 times is 2 duplicates, 4 times is 3', () => {
    const at = (id, n) => Array.from({ length: n }, () => ({ id, generation: 3 }));
    expect(countDuplicateAncestors(at(7, 2), 5)).toBe(1);
    expect(countDuplicateAncestors(at(7, 3), 5)).toBe(2);
    expect(countDuplicateAncestors(at(7, 4), 5)).toBe(3);
  });
});

/**
 * In-memory pedigrees for pedigreeAppearances. `tree(graph, above)` adds a horse
 * with a complete pedigree `above` generations behind it (every slot a distinct
 * horse) and returns its id.
 */
let nextId = 1000;
function tree(graph, above) {
  const id = nextId++;
  const sireId = above > 0 ? tree(graph, above - 1) : null;
  const damId = above > 0 ? tree(graph, above - 1) : null;
  graph.set(id, { id, sireId, damId });
  return id;
}
function horse(graph, sireId = null, damId = null) {
  const id = nextId++;
  graph.set(id, { id, sireId, damId });
  return id;
}
const duplicates = (graph, sireId, damId) => {
  const appearances = pedigreeAppearances(graph, sireId, damId, 5);
  return {
    fragile: countDuplicateAncestors(appearances, 3),
    penalty: countDuplicateAncestors(appearances, 5),
  };
};

describe('only the shared horse itself is a duplicate (Q-DESK-819 A)', () => {
  it('half-siblings with complete five-generation pedigrees: 1 duplicate', () => {
    const graph = new Map();
    const sharedSire = tree(graph, 3); // generation 2 for the foal, ancestors to generation 5
    const sire = horse(graph, sharedSire, tree(graph, 3));
    const dam = horse(graph, sharedSire, tree(graph, 3));
    const appearances = pedigreeAppearances(graph, sire, dam, 5);
    // All 47 horses of the complete pedigree are seen (sire, dam and three
    // 15-horse trees); only the repeated sharedSire is listed twice, and the
    // 14 slots behind its second appearance are not walked again.
    expect(new Set(appearances.map(a => a.id)).size).toBe(47);
    expect(appearances).toHaveLength(48);
    expect(Math.max(...appearances.map(a => a.generation))).toBe(5);
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 1, penalty: 1 });
  });

  it('full siblings with complete five-generation pedigrees: 2 duplicates', () => {
    const graph = new Map();
    const sharedSire = tree(graph, 3);
    const sharedDam = tree(graph, 3);
    const sire = horse(graph, sharedSire, sharedDam);
    const dam = horse(graph, sharedSire, sharedDam);
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 2, penalty: 2 });
  });

  it('a sire bred to his own daughter (complete pedigrees): 1 duplicate, the sire himself', () => {
    const graph = new Map();
    const sire = tree(graph, 4);
    const daughter = horse(graph, sire, tree(graph, 3));
    expect(duplicates(graph, sire, daughter)).toEqual({ fragile: 1, penalty: 1 });
  });

  it("a shared horse's parent that also stands in a third, unrelated branch counts once more", () => {
    // Half-siblings by X. X's sire P is also the dam's maternal grandsire.
    const graph = new Map();
    const p = tree(graph, 2);
    const x = horse(graph, p, tree(graph, 2));
    const damDam = horse(graph, p, tree(graph, 2));
    const sire = horse(graph, x, tree(graph, 3));
    const dam = horse(graph, x, damDam);
    // X (repeat) is one; P through X and P through damDam is one more. P's own
    // ancestors and X's dam add nothing.
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 2, penalty: 2 });
  });

  it('a horse genuinely in three separate slots is two duplicates (Q-DESK-822 B)', () => {
    // G is both grandsires and the dam's maternal great-grandsire.
    const graph = new Map();
    const g = tree(graph, 2);
    const damDam = horse(graph, g, tree(graph, 2));
    const sire = horse(graph, g, tree(graph, 3));
    const dam = horse(graph, g, damDam);
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 2, penalty: 2 });
  });

  it('a horse in four separate slots is three duplicates (Q-DESK-822 B)', () => {
    // G is both grandsires and both parents' maternal great-grandsire.
    const graph = new Map();
    const g = tree(graph, 2);
    const sireDam = horse(graph, g, tree(graph, 2));
    const damDam = horse(graph, g, tree(graph, 2));
    const sire = horse(graph, g, sireDam);
    const dam = horse(graph, g, damDam);
    const appearances = pedigreeAppearances(graph, sire, dam, 5);
    expect(appearances.filter(a => a.id === g)).toHaveLength(4);
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 3, penalty: 3 });
  });

  it('a shared horse is walked at its nearest appearance, so the Fragile window sees its parent', () => {
    // Q is the sire's generation-4 ancestor and the dam's sire (generation 2).
    // Q's sire R also stands independently at generation 3 on the sire's side.
    // Within three generations: R at generation 3 twice (independent, and
    // behind the dam's Q), so one duplicate. Within five: Q twice and R twice.
    const graph = new Map();
    const r = tree(graph, 1);
    const q = horse(graph, r, tree(graph, 2));
    const sireSireSire = horse(graph, q, tree(graph, 1)); // Q at generation 4 from the foal
    const sireSire = horse(graph, sireSireSire, r); // R at generation 3
    const sire = horse(graph, sireSire, tree(graph, 3));
    const dam = horse(graph, q, tree(graph, 3));
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 1, penalty: 2 });
  });

  it('a repeat only at generations 4 and 5 counts for the penalty, not the Fragile roll', () => {
    const graph = new Map();
    const z = tree(graph, 0);
    const sire = horse(graph, horse(graph, horse(graph, horse(graph, z))));
    const dam = horse(graph, horse(graph, horse(graph, z)));
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 0, penalty: 1 });
  });
});
