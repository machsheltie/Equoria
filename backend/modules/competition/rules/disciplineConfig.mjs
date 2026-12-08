import { getDisciplineStats, isKnownDiscipline } from './disciplineRules.mjs';
import { braveFavorsDiscipline, braveTraitKey } from './braveAffinity.mjs';

// Discipline metadata returned by GET /competition/disciplines. The scorer
// reads its own ruled modifiers, and the stat triples come from disciplineRules.
//
// `beneficial` and `detrimental` tell the player a trait matters in that
// discipline, so they name a trait only where the live scorer applies it there
// (Equoria-suky9). Brave is added exactly where the temperament matrix marks
// Bold as Positive, the same test the scorer applies, so the two cannot drift
// (Equoria-s5zpx, Q-DESK-513). Resilient is never listed (Equoria-2014i,
// Q-DESK-513): its only show effect is cancelling one negative-trait penalty,
// in any discipline, so no discipline favors it. Fearful is never listed
// (Equoria-04snf, Q-DESK-513): its only show effect is -3% with a Daring or
// Competitive rider, in any ridden discipline, so it follows the rider and no
// discipline is detrimental to it.
//
// Old contract: a hand-written table listed People Trusting and Focused as
// beneficial in 18 disciplines, though no show rule applies either (People
// Trusting is a familiarity effect, Focused a training one). Gaited is gated by
// the breed, never a trait (owner ruling 2026-10-19, Equoria-uszhf).

/** Return the public configuration for one of the 24 competition disciplines. */
export function getDisciplineConfig(discipline) {
  if (!isKnownDiscipline(discipline)) {
    throw new Error(`Unknown discipline: ${discipline}`);
  }
  return {
    beneficial: braveFavorsDiscipline(discipline) ? [braveTraitKey] : [],
    detrimental: [],
    stats: [...getDisciplineStats(discipline)],
  };
}
