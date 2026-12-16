/**
 * The inbreeding stat and conformation penalty's arithmetic (Equoria-jmxir).
 *
 * Owner ruling Q-DESK-815 (2026-12-16): 1 percent off each stat and each
 * conformation score per duplicate ancestor within five generations, no cap.
 * Scores are whole numbers: the reduction is rounded to the nearest whole
 * number, an exact half rounding up (Math.round), and no score goes below 0.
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

describe('inbreeding penalty rounding (Q-DESK-815)', () => {
  it('takes 1% per duplicate, the reduction rounded half up', () => {
    expect(inbreedingPenalizedScore(100, 1)).toBe(99);
    expect(inbreedingPenalizedScore(50, 1)).toBe(49); // 0.5 rounds up to 1
    expect(inbreedingPenalizedScore(49, 1)).toBe(49); // 0.49 rounds to 0
    expect(inbreedingPenalizedScore(150, 3)).toBe(145); // 4.5 rounds up to 5
    expect(inbreedingPenalizedScore(250, 30)).toBe(175);
    expect(inbreedingPenalizedScore(0, 5)).toBe(0);
  });

  it('has no cap: 61 duplicates (the most five generations can hold) take 61%', () => {
    expect(inbreedingPenalizedScore(100, 61)).toBe(39);
  });

  it('leaves a score alone with no duplicates', () => {
    expect(inbreedingPenalizedScore(73, 0)).toBe(73);
  });

  it('applies to all 12 stats and leaves other fields alone', () => {
    const stats = Object.fromEntries(horseStatNames.map((stat, i) => [stat, 40 + i * 10]));
    const penalized = applyInbreedingStatPenalty({ ...stats, name: 'Foal' }, 2);
    for (const stat of horseStatNames) {
      expect(penalized[stat]).toBe(stats[stat] - Math.round((stats[stat] * 2) / 100));
    }
    expect(penalized.name).toBe('Foal');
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
      head: 72,
      neck: 45,
      shoulders: 81,
      back: 59,
      hindquarters: 76,
      legs: 64,
      hooves: 69,
      topline: 79,
      overallConformation: 68, // (72+45+81+59+76+64+69+79) / 8 = 68.125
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

  it('a horse genuinely in three separate slots is still two duplicates', () => {
    // G is both grandsires and the dam's maternal great-grandsire.
    const graph = new Map();
    const g = tree(graph, 2);
    const damDam = horse(graph, g, tree(graph, 2));
    const sire = horse(graph, g, tree(graph, 3));
    const dam = horse(graph, g, damDam);
    expect(duplicates(graph, sire, dam)).toEqual({ fragile: 2, penalty: 2 });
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
