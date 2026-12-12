import { getDisciplineStats, isKnownDiscipline } from './disciplineRules.mjs';
import { showTraitLists } from './showTraitRules.mjs';

// Discipline metadata returned by GET /competition/disciplines. The scorer
// reads its own ruled modifiers, and the stat triples come from disciplineRules.
//
// `beneficial` and `detrimental` name every trait that can change the score in that
// discipline (owner ruling Q-DESK-599 A, 2026-12-11), and they come from the scorer's own
// rule functions: showTraitRules.mjs asks each trait's scoring rule what it does in the
// discipline and lists it where the effect is not zero, raising the score or lowering it by
// the effect's sign, so the list and the scorer cannot drift. That includes the traits that
// act the same in every discipline: Heart (a low luck roll), Competitive (a Competitive
// rider), Fearful and Insecure (a Daring or Competitive rider), Skittish (a startle roll)
// and Resilient (it cancels a penalty). A test scores the real scorer with and without each
// trait in all 24 disciplines, with riders, rolls and penalties that make them act.
//
// Old contract: a hand-written table listed People Trusting and Focused as
// beneficial in 18 disciplines, though no show rule applies either (People
// Trusting is a familiarity effect, Focused a training one); it was replaced by
// Brave alone (Equoria-suky9, 2026-12-08), then by the discipline-bound traits, and
// since Equoria-i1t2k by every trait that changes the score.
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
