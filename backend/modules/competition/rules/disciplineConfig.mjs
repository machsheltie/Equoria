import { getDisciplineStats, isKnownDiscipline } from './disciplineRules.mjs';
import { showTraitLists } from './showTraitRules.mjs';

// Discipline metadata returned by GET /competition/disciplines. The scorer
// reads its own ruled modifiers, and the stat triples come from disciplineRules.
//
// `beneficial` and `detrimental` name every trait that changes the score in that
// discipline (owner ruling Q-DESK-599 A, 2026-12-11), and they come from the
// scorer's own rules: showTraitRules.mjs pairs each discipline-bound trait with
// the very test its scoring rule applies (Brave and Biddable by the temperament
// matrix, Confident by the Nervous column, Excitable and Fragile by their
// discipline lists), so the list and the scorer cannot drift. A test scores the
// real scorer against these lists in all 24 disciplines.
//
// Traits whose show effect is the same in every discipline are never listed
// (showTraitsNotTiedToDiscipline names them with the reason). Resilient: its
// only show effect is cancelling one negative-trait penalty, in any discipline
// (Equoria-2014i, Q-DESK-513). Fearful and Insecure: -3% with a Daring or
// Competitive rider, so they follow the rider (Equoria-04snf, Equoria-r9t0h).
//
// Old contract: a hand-written table listed People Trusting and Focused as
// beneficial in 18 disciplines, though no show rule applies either (People
// Trusting is a familiarity effect, Focused a training one); it was replaced by
// Brave alone (Equoria-suky9, 2026-12-08), now by every discipline-bound trait.
// Gaited is gated by the breed, never a trait (owner ruling 2026-10-19,
// Equoria-uszhf).

/** Return the public configuration for one of the 24 competition disciplines. */
export function getDisciplineConfig(discipline) {
  if (!isKnownDiscipline(discipline)) {
    throw new Error(`Unknown discipline: ${discipline}`);
  }
  return {
    beneficial: showTraitLists(discipline).favored,
    detrimental: showTraitLists(discipline).penalized,
    stats: [...getDisciplineStats(discipline)],
  };
}
