/**
 * Canonical ridden show scorer, called by showOrdering during overnight settlement.
 *
 * The scorer sums flat points with the discipline-weighted base, adds the
 * show-day percentage terms together, then applies that total once before
 * rounding. The horse's Discipline Scores view uses the same flat subtotal.
 */

import { computeRiderModifiers } from '../../riders/index.mjs';
import logger from '../../../utils/logger.mjs';
import {
  disciplineStats,
  disciplineTrainingPoints,
  isKnownDiscipline,
  isRiddenShowType,
  temperamentPercent,
} from '../rules/disciplineRules.mjs';
import { healthScorePercent } from '../rules/healthScoring.mjs';
import { tackPoints } from '../rules/tackScoring.mjs';
import { fragilePercent, hasActiveFragile } from '../rules/fragilePenalty.mjs';
import { biddablePercent, hasActiveBiddable } from '../rules/biddableAffinity.mjs';
import { competitivePercent, hasActiveCompetitive } from '../rules/competitiveRiderSynergy.mjs';
import { excitablePercent, hasActiveExcitable } from '../rules/excitablePenalty.mjs';
import { bravePercent, hasActiveBrave } from '../rules/braveAffinity.mjs';
import { confidentTemperamentPercent, hasActiveConfident } from '../rules/confidentComposure.mjs';
import { hasActiveResilient, resilientCancellation } from '../rules/resilientCancellation.mjs';
import { fearfulPercent, hasActiveFearful } from '../rules/fearfulRiderPenalty.mjs';
import { hasActiveInsecure, insecurePercent } from '../rules/insecureRiderPenalty.mjs';
import {
  hasActiveSkittish,
  skittishPercent,
  skittishStartleApplies,
} from '../rules/skittishStartlePenalty.mjs';
import { stagedRankingProblem } from '../rules/stagedRanking.mjs';
import { riderGrowthPoints } from '../../../constants/staffGrowth.mjs';
import { activeTraitKeys, isTraitActive } from '../../traits/index.mjs';

/**
 * The ridden base: 50% primary + 30% secondary + 20% tertiary of the
 * discipline's bible stats (owner ruling R8, BIBLE 13:45-73; Equoria-576c0 B4a).
 * Integer tenths, so an exact x.5 stays x.5 for the final round-half-up
 * (0.5*75 + 0.3*70 + 0.2*70 in floating point need not be exactly 72.5).
 * Not rounded here: the score is rounded once, at the end.
 * @param {Object} horse - Horse row with the discipline's three stats.
 * @param {string} discipline - One of the 24 competition disciplines.
 * @returns {number}
 */
export function weightedDisciplineBase(horse, discipline) {
  const [primary, secondary, tertiary] = disciplineStats[discipline];
  // A stat column is a non-null Int (default 0); a row read without one counts
  // it as 0, never NaN (the level read, Equoria-n56bt).
  const stat = name => (Number.isFinite(horse[name]) ? horse[name] : 0);
  return (5 * stat(primary) + 3 * stat(secondary) + 2 * stat(tertiary)) / 10;
}

/**
 * A horse's flat score in a ridden discipline: the 50/30/20 base plus the
 * trained value in that discipline (owner decision B) plus the saddle and
 * bridle points (decisions A and D), before any show-day percentage (luck,
 * rider, temperament, health). The nightly scorer and the horse page's
 * Discipline Scores both read it (Equoria-a0fim), so the page shows exactly
 * the number a show starts from.
 * @param {Object} horse - Horse row: the ten stats, disciplineScores and tack.
 * @param {string} discipline - One of the 24 competition disciplines.
 * @returns {{ base: number, trainingPoints: number, tackPoints: number, total: number }}
 */
export function disciplineFlatScore(horse, discipline) {
  const base = weightedDisciplineBase(horse, discipline);
  const trainingPoints = disciplineTrainingPoints(horse.disciplineScores, discipline);
  const tackBonus = tackPoints(horse.tack, discipline);
  return { base, trainingPoints, tackPoints: tackBonus, total: base + trainingPoints + tackBonus };
}

/**
 * The horse's discipline score as the player sees it (Equoria-a0fim): the flat
 * score rounded the way a show score is (x.5 up), with no show-day percentage.
 * @param {Object} horse - Horse row: the ten stats, disciplineScores and tack.
 * @param {string} discipline - One of the 24 competition disciplines.
 * @returns {number} Non-negative whole score.
 */
export function disciplineStandingScore(horse, discipline) {
  return applyPercentTerms(disciplineFlatScore(horse, discipline).total, []);
}

/**
 * One luck roll: +1..+10% in whole percents, never zero or negative (owner
 * ruling C1; Equoria-576c0 B5). Clamped so a seam returning 1 or less than 0
 * still yields a legal roll.
 * @param {Function} rng - Returns a number in [0, 1).
 * @returns {number} Whole percent 1..10.
 */
export function rollLuckPercent(rng) {
  return Math.max(1, Math.min(10, 1 + Math.floor(rng() * 10)));
}

/**
 * Heart (Legendary, positive; owner-approved, Equoria-bahlm): the lowest luck an
 * active Heart horse can have. It negates the bottom four points of the +1..+10%
 * roll, so effective luck = max(5, rolled): 1..4 become 5, 5..10 stay. It does not
 * re-roll, add 5 or pass the 10% ceiling.
 */
export const heartLuckFloorPercent = 5;

/**
 * Is Heart active on this horse? Only when revealed and never also hidden or dormant, as the
 * one active-trait gate (traits isTraitActive, Equoria-suky9) decides.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveHeart(epigeneticModifiers) {
  return isTraitActive(epigeneticModifiers, 'heart');
}

/**
 * Apply Heart to a rolled luck percent. The one place the floor lives; the scorer
 * calls it once per entry.
 * @param {number} rolledLuckPercent - Whole percent 1..10 from rollLuckPercent.
 * @param {boolean} heartActive
 * @returns {number} Whole percent 1..10.
 */
export function effectiveLuckPercent(rolledLuckPercent, heartActive) {
  return heartActive ? Math.max(heartLuckFloorPercent, rolledLuckPercent) : rolledLuckPercent;
}

/**
 * Apply the summed modifier percentages once (owner ruling C2):
 * round(base x (1 + sum / 100)), x.5 or more up, x.4 or less down. Float
 * noise below a millionth is dropped first so an exact x.5 is not read as
 * x.4999 (rider percents carry fractions such as 9.72).
 * @param {number} base - The ridden base (B4a).
 * @param {number[]} percentTerms - Each modifier in percent (luck, rider, ...).
 * @returns {number} Non-negative whole score.
 */
export function applyPercentTerms(base, percentTerms) {
  const sum = percentTerms.reduce((total, term) => total + term, 0);
  const raw = (base * (100 + sum)) / 100;
  return Math.max(0, Math.round(Number(raw.toFixed(6))));
}

/**
 * Score the entries of a nightly (cron-path) show (extracted from
 * executeClosedShows, Equoria-c7mx0): the discipline's 50/30/20 base
 * (Equoria-576c0 B4a; was a flat 5-stat average) plus the flat points, times
 * (1 + the summed modifier percents), rounded once, x.5 up (B5, owner rulings
 * C1/C2). Epic Equoria-k1p62, owner rulings 2026-10-23: the flat points are
 * the horse's trained value in the discipline (decision B) and the saddle and
 * bridle (discipline tack +5 each in its own discipline, All Purpose +2 each,
 * decision A). The percent terms are luck (+1..+10%; an active Heart floors the
 * luck term at +5%, which the breakdown records as rolledLuckPercent and
 * luckPercent), the rider's bonus minus penalty, temperament (+5 / 0 / -5, B6) and health (+5 / +3 / 0 / -3 / -5,
 * decision C). Traits change the score in only eleven ways: an active Heart floors
 * the luck term at +5% (above), an active Fragile adds its own -1% term in
 * twelve strenuous disciplines (fragilePercent, rules/fragilePenalty.mjs), an
 * active Biddable adds its own +3% term where the temperament matrix marks Willing
 * as Positive (biddablePercent, rules/biddableAffinity.mjs), an active
 * Competitive adds its own +3% term when the entry's assigned rider is Competitive
 * (competitivePercent, rules/competitiveRiderSynergy.mjs), and an active Excitable
 * adds its own -3% term in eleven calm or precise disciplines of a ridden show
 * (excitablePercent, rules/excitablePenalty.mjs), an active Brave adds its own +3%
 * term where the temperament matrix marks Bold as Positive (bravePercent,
 * rules/braveAffinity.mjs), and an active Confident on a Nervous horse turns the
 * matrix's negative temperament term into 0 in a ridden show (no term of its own; the
 * breakdown records the matrix figure as matrixTemperamentPercent beside the
 * temperamentPercent used, rules/confidentComposure.mjs), an active Fearful adds its own -3%
 * term when the entry's assigned rider is Daring or Competitive (fearfulPercent,
 * rules/fearfulRiderPenalty.mjs), an active Insecure adds its own -3% term when the
 * entry's assigned rider is Daring or Competitive (insecurePercent,
 * rules/insecureRiderPenalty.mjs), an active Skittish draws one startle roll per entry after
 * every luck roll and adds -5% below 0.20 (skittishPercent, rules/skittishStartlePenalty.mjs),
 * and an active Resilient cancels the
 * largest negative-trait penalty of the entry (ties to the lowest trait id), recorded as
 * resilientCancelled (rules/resilientCancellation.mjs); every other trait adds
 * nothing until it is reworked. Before B5, luck was
 * ±9 points added to the base and the rider was a second multiplication.
 *
 * @param {Object} input
 * @param {Object} input.show    - Show row (discipline and showType read).
 * @param {Array}  input.entries - ShowEntry rows incl. `horse` stats,
 *   temperament, disciplineScores, tack and the health fields.
 * @param {Map}    input.assignmentByHorseId - horseId -> active RiderAssignment.
 * @param {Function} [input.rng] - Luck RNG (default Math.random), called once
 *   per entry; tests pass a fixed value (0 gives +1%, 0.5 gives +6%).
 * @param {Date} [input.now] - Settlement time, for the horse's health.
 * @param {Map} [input.riderItemsByRiderId] - riderId -> the rider's hidden growth items
 *   (owner ruling q331): a matching item adds or takes flat points, like tack.
 * @returns {Array<{entry: Object, score: number, assignment: Object|undefined,
 *   breakdown: Object}>} `breakdown` holds every input of the score (base, flat
 *   points, each percent term) so a result can be audited (Equoria-4q02c).
 */
export function scoreShowEntries({
  show,
  entries,
  assignmentByHorseId,
  rng = Math.random,
  now = new Date(),
  riderItemsByRiderId = new Map(),
}) {
  // Validate showType up front so an unknown value fails loudly even for an
  // empty entry list (Equoria-nt94k).
  const riddenShow = isRiddenShowType(show.showType);
  // A show row whose discipline is outside the 24 (a legacy name) keeps the
  // pre-B4a flat 5-stat average, so the show still settles instead of failing
  // the nightly run.
  const weighted = isKnownDiscipline(show.discipline);
  if (!weighted) {
    logger.error(
      `[competitionScoring] show ${show.id ?? 'unknown'}: discipline "${show.discipline}" is not a competition discipline; scored on the flat 5-stat average`,
    );
  }
  // One luck roll per entry in entry order (C1), then one Skittish startle roll per entry it
  // applies to (Equoria-y1tql), so a Skittish horse never moves another horse's luck. The
  // staged ordering keeps what these rolls gave, and a retry or re-drive replays it.
  const rolledLuck = entries.map(() => rollLuckPercent(rng));
  const startleRolls = entries.map(({ horse }) =>
    skittishStartleApplies({
      discipline: show.discipline,
      active: riddenShow && hasActiveSkittish(horse.epigeneticModifiers),
      showType: show.showType,
    })
      ? rng()
      : null,
  );
  const scored = entries.map((entry, entryIndex) => {
    const h = entry.horse;
    // Q-DESK-450: a horse's normal traits reach only ridden scores. Parades use
    // their own scorer (paradeShowScoring.mjs, Equoria-bb4i2) and Conformation its
    // groom-handling scorer; this gate keeps any other caller trait-free too.
    const traitModifiers = riddenShow ? h.epigeneticModifiers : null;
    // Equoria-507mt: stat columns are NOT NULL at the schema layer
    // (migration 20260530130000_507mt_horse_stats_nonnull). The prior
    // `?? 50` defaults silently scored a NULL-stat horse at mid-pack —
    // a bug masked by the fact that no production path ever inserted
    // NULL. The schema lock makes that impossible; the readers stop
    // pretending NULL is meaningful.
    // Flat points join the base before the percentages: the trained value
    // (decision B) and the saddle and bridle (decisions A and D), read by the
    // same disciplineFlatScore the horse page's Discipline Scores show
    // (Equoria-a0fim). A legacy discipline keeps its pre-B4a scoring, so it
    // gets none of these.
    const {
      base,
      trainingPoints,
      tackPoints: tackBonus,
    } = weighted
      ? disciplineFlatScore(h, show.discipline)
      : {
          base: (h.speed + h.stamina + h.agility + h.precision + h.boldness) / 5,
          trainingPoints: 0,
          tackPoints: 0,
        };
    const rolledLuckPercent = rolledLuck[entryIndex]; // one roll per horse per competition (C1)
    // Heart (Equoria-bahlm): an active Heart floors the roll at 5%, here and nowhere else.
    const luckPercent = effectiveLuckPercent(rolledLuckPercent, hasActiveHeart(traitModifiers));

    // Apply rider modifiers if an active rider is assigned to this horse.
    // computeRiderModifiers returns 0/0 for missing/null/malformed input —
    // safe to call unconditionally.
    const assignment = assignmentByHorseId.get(entry.horseId);
    const { bonusPercent, penaltyPercent } = computeRiderModifiers({
      rider: assignment?.rider ?? null,
      discipline: show.discipline,
    });
    // Owner ruling q331 (Equoria-xlw03): the rider's hidden discipline, temperament,
    // favorite-breed and trait items add or take flat points, hidden or revealed alike,
    // like tack. A horse's own hidden or dormant traits have no effect, so only its active
    // traits count (Equoria-suky9). Only the discipline items depend on the show: favorite
    // breed, temperament and trait items apply in a legacy discipline too (it keeps its flat
    // 5-stat base, and a discipline item cannot match a discipline that is not one of the 24).
    const riderItemPoints =
      assignment?.riderId !== undefined
        ? riderGrowthPoints(riderItemsByRiderId.get(assignment.riderId), {
            discipline: show.discipline,
            temperament: h.temperament,
            breedId: h.breedId ?? null,
            traitKeys: activeTraitKeys(traitModifiers),
          })
        : 0;
    // Owner ruling 2026-10-23 (Equoria-k1p62): traits contribute nothing to a
    // show score until they are reworked (only Heart's luck floor, Fragile's -1%,
    // Biddable's +3%, Competitive's +3%, Excitable's -3%, Brave's +3%, Confident's
    // cancelling of the Nervous penalty, Fearful's and Insecure's -3% with a Daring or
    // Competitive rider, Skittish's startle and Resilient's cancelling of one negative-trait penalty have been reworked so far),
    // and flags are traits (2026-10-19),
    // so the horse's flags no longer adjust the rider percents (the old
    // applyRiderCompatibility, Equoria-grys6, was deleted with the flag store,
    // Equoria-efs4j).
    // Temperament (R1, B6): +5 / 0 / -5 from the owner's matrix. Every horse has
    // one of the 12 (Equoria-576c0.5: the column is NOT NULL and every creation
    // path rolls it from the breed), so one that is not in the matrix is corrupt
    // data and fails loudly rather than being scored as 0. (Old contract, O5
    // interim: a null or unknown temperament scored 0 and was logged.) A legacy
    // discipline has no matrix row and was already logged above, so it contributes 0.
    let matrixTemperamentTerm = 0;
    if (weighted) {
      const percent = temperamentPercent(show.discipline, h.temperament);
      if (percent === null) {
        throw new Error(
          `[competitionScoring] show ${show.id ?? 'unknown'}: horse ${h.id ?? entry.horseId} has an unrecognized temperament ${JSON.stringify(h.temperament)}`,
        );
      }
      matrixTemperamentTerm = percent;
    }
    // Confident (Equoria-dmuf0, Q-DESK-513): an active Confident on a Nervous horse turns the
    // matrix's negative term into 0 in a ridden show. It replaces the term, adds none, and
    // leaves the stored temperament and every other temperament alone; conformation and
    // parade keep the matrix figure (Q-DESK-450).
    const temperamentTerm = confidentTemperamentPercent({
      temperament: h.temperament,
      percent: matrixTemperamentTerm,
      active: hasActiveConfident(traitModifiers),
      showType: show.showType,
    });

    // Health is a percent term (decision C).
    const healthPercent = weighted ? healthScorePercent(h, now) : 0;

    // C2: each modifier as a percent, summed, applied once.
    const riderPercent = (bonusPercent - penaltyPercent) * 100;
    // Fragile (Equoria-t2qhe): -1% in twelve strenuous disciplines of a ridden show, a
    // separate recorded term; conformation and parade never use normal traits (Q-DESK-450).
    const fragileRuleTerm = fragilePercent({
      discipline: show.discipline,
      active: hasActiveFragile(traitModifiers),
      showType: show.showType,
    });
    // Biddable (Equoria-hvvt5, Q-DESK-444): +3% in a ridden show where the matrix marks
    // Willing +1, a separate recorded term; conformation, parade and legacy disciplines get 0.
    const biddableTerm = biddablePercent({
      discipline: show.discipline,
      active: hasActiveBiddable(traitModifiers),
      showType: show.showType,
    });
    // Competitive (Equoria-8fvwf, Q-DESK-444): +3% in a ridden show only when the rider of
    // this entry's active assignment is Competitive; its own recorded term, never folded into
    // the rider's discipline affinity above. No trainer or groom is read; conformation and
    // parade get 0 (Q-DESK-450).
    const competitiveTerm = competitivePercent({
      discipline: show.discipline,
      active: hasActiveCompetitive(traitModifiers),
      rider: assignment?.rider ?? null,
      showType: show.showType,
    });
    // Excitable (Equoria-p0jtz, Q-DESK-444): -3% in eleven calm or precise disciplines, a
    // separate recorded term; only a ridden show carries it, never conformation or parade
    // (Q-DESK-450), and the temperament term above is left exactly as the matrix gives it.
    const excitableRuleTerm = excitablePercent({
      discipline: show.discipline,
      active: hasActiveExcitable(traitModifiers),
      showType: show.showType,
    });
    // Brave (Equoria-s5zpx, Q-DESK-513): +3% in a ridden show where the matrix marks Bold
    // +1, a separate recorded term; conformation, parade and legacy disciplines get 0.
    const braveTerm = bravePercent({
      discipline: show.discipline,
      active: hasActiveBrave(traitModifiers),
      showType: show.showType,
    });
    // Fearful (Equoria-04snf, Q-DESK-513): -3% in a ridden show when the rider of this entry's
    // active assignment is Daring or Competitive; 0 with an Intuitive or Methodical rider or
    // none. Its own recorded term, a negative-trait penalty Resilient may cancel below; no
    // trainer or groom is read, and conformation and parade get 0 (Q-DESK-450).
    const fearfulRuleTerm = fearfulPercent({
      discipline: show.discipline,
      active: hasActiveFearful(traitModifiers),
      rider: assignment?.rider ?? null,
      showType: show.showType,
    });
    // Insecure (Equoria-r9t0h, Q-DESK-513): -3% in a ridden show when the rider of this entry's
    // active assignment is Daring or Competitive; 0 with an Intuitive or Methodical rider or
    // none. Its own recorded term beside Fearful's, a negative-trait penalty Resilient may
    // cancel below; conformation and parade get 0 (Q-DESK-450).
    const insecureRuleTerm = insecurePercent({
      discipline: show.discipline,
      active: hasActiveInsecure(traitModifiers),
      rider: assignment?.rider ?? null,
      showType: show.showType,
    });
    // Skittish (Equoria-y1tql, Q-DESK-513): -5% when this entry's startle roll is below 0.20.
    const skittishRuleTerm = skittishPercent({
      discipline: show.discipline,
      active: hasActiveSkittish(traitModifiers),
      showType: show.showType,
      roll: startleRolls[entryIndex],
    });
    // Resilient (Equoria-2014i, Q-DESK-513): an active Resilient cancels one of this entry's
    // negative-trait penalties, the largest (ties to the lowest trait id); the rest stay. It
    // adds no term of its own and never touches the temperament term or the trait column;
    // conformation and parade carry no trait penalty (Q-DESK-450).
    const resilience = resilientCancellation({
      active: hasActiveResilient(traitModifiers),
      penalties: {
        fragile: fragileRuleTerm,
        excitable: excitableRuleTerm,
        fearful: fearfulRuleTerm,
        insecure: insecureRuleTerm,
        skittish: skittishRuleTerm,
      },
      showType: show.showType,
    });
    const fragileTerm = resilience.terms.fragile;
    const excitableTerm = resilience.terms.excitable;
    const fearfulTerm = resilience.terms.fearful;
    const insecureTerm = resilience.terms.insecure;
    const skittishTerm = resilience.terms.skittish;
    const percentTerms = [
      luckPercent,
      riderPercent,
      temperamentTerm,
      healthPercent,
      fragileTerm,
      biddableTerm,
      competitiveTerm,
      excitableTerm,
      braveTerm,
      fearfulTerm,
      insecureTerm,
      skittishTerm,
    ];
    const breakdown = {
      base,
      trainingPoints,
      tackPoints: tackBonus,
      riderItemPoints,
      rolledLuckPercent,
      luckPercent,
      riderPercent,
      // The matrix's figure before Confident, beside the term the score used (Equoria-dmuf0).
      matrixTemperamentPercent: matrixTemperamentTerm,
      temperamentPercent: temperamentTerm,
      healthPercent,
      fragilePercent: fragileTerm,
      biddablePercent: biddableTerm,
      competitivePercent: competitiveTerm,
      excitablePercent: excitableTerm,
      bravePercent: braveTerm,
      // Equoria-04snf: an active Fearful's -3% with a Daring or Competitive rider (0 when
      // Resilient cancelled it).
      fearfulPercent: fearfulTerm,
      // Equoria-r9t0h: an active Insecure's -3% with a Daring or Competitive rider (0 when
      // Resilient cancelled it).
      insecurePercent: insecureTerm,
      // Equoria-y1tql: an active Skittish's -5% startle (0 when it did not startle or
      // Resilient cancelled it).
      skittishPercent: skittishTerm,
      // The one negative-trait penalty Resilient cancelled ({ trait, percent }), or null
      // (Equoria-2014i); the trait's own term above records the 0 the score used.
      resilientCancelled: resilience.cancelled,
    };

    return {
      entry,
      score: applyPercentTerms(base + trainingPoints + tackBonus + riderItemPoints, percentTerms),
      assignment,
      breakdown,
    };
  });
  return scored;
}

/**
 * How many times a tie may be re-rolled before the ordering gives up. Only an
 * rng that keeps answering the same value (a test's fixed seam) gets near it:
 * with Math.random two horses tie on ten rounds in a row once in 10^10 shows.
 */
const maxTieBreakRounds = 50;

/**
 * Order tied horses by re-rolling the luck roll among them (owner ruling
 * 2026-10-22, Equoria-bvddn.22): each tied horse rolls again, the higher roll
 * places higher, and horses that roll the same re-roll among themselves until
 * the order is strict. The re-roll only orders the tie; the horses keep the
 * score they tied on, and every other horse keeps its place.
 *
 * The tied horses roll in horseId order, which only fixes which horse receives
 * which roll (so an injected rng reproduces the same outcome); it favours no
 * one.
 */
function orderTiedByLuckReroll(tied, rng, round = 0, onTieRoll = null) {
  if (tied.length < 2) {
    return tied;
  }
  if (round >= maxTieBreakRounds) {
    logger.error(
      `[competitionScoring] tie between horses ${tied.map(t => t.entry.horseId).join(', ')} still unbroken after ${maxTieBreakRounds} luck re-rolls (the rng keeps answering the same roll); kept in horseId order`,
    );
    return tied;
  }
  const rolls = new Map(tied.map(item => [item, rollLuckPercent(rng)]));
  if (onTieRoll) {
    for (const item of tied) {
      onTieRoll({ horseId: item.entry.horseId, round: round + 1, roll: rolls.get(item) });
    }
  }
  const byRoll = [...tied].sort((a, b) => rolls.get(b) - rolls.get(a));
  return groupsOfEqual(byRoll, item => rolls.get(item)).flatMap(group =>
    orderTiedByLuckReroll(group, rng, round + 1, onTieRoll),
  );
}

/** Split an already-sorted list into runs of equal key, in order. */
function groupsOfEqual(sorted, keyOf) {
  const groups = [];
  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (last && keyOf(last[0]) === keyOf(item)) {
      last.push(item);
    } else {
      groups.push([item]);
    }
  }
  return groups;
}

/**
 * Rank scored entries best first, with no shared placings: horses on the same
 * score are ordered by a luck re-roll among them (Equoria-bvddn.22).
 *
 * @param {Array<{entry: {horseId: number}, score: number}>} scored - scoreShowEntries output
 * @param {Function} [rng] - the luck RNG (default Math.random); the executor
 *   passes the same seam it scored with
 * @param {Function} [onTieRoll] - called with `{ horseId, round, roll }` for every
 *   tie re-roll, so a show can keep each roll in its records (Conformation, owner
 *   ruling Q-DESK-478)
 * @returns {Array} the same items, ranked
 */
export function rankScoredEntries(scored, rng = Math.random, onTieRoll = null) {
  const byScore = [...scored].sort((a, b) => b.score - a.score);
  return groupsOfEqual(byScore, item => item.score).flatMap(group =>
    group.length < 2
      ? group
      : orderTiedByLuckReroll(
          [...group].sort((a, b) => a.entry.horseId - b.entry.horseId),
          rng,
          0,
          onTieRoll,
        ),
  );
}

/**
 * Read a show's persisted scored ordering (Equoria-c7mx0, 2026-07-06 approved
 * decision). The ordering is written in the SAME atomic statement as the
 * 'executing' claim; when a crashed execution is re-driven, the executor
 * replays this array VERBATIM instead of re-scoring, so recovery pays exactly
 * the placements scored at the original claim.
 *
 * Returns the validated array, or null when the column is NULL (fresh claim,
 * or a stranding that predates the staging migration) or structurally invalid
 * (full JSONB shape guard per CONTRIBUTING.md; a ranking the scorer could not
 * have written, stagedRankingProblem, Equoria-wsopa; a member-count mismatch with
 * the current entries — e.g. an entrant GDPR-deleted between claim and
 * re-drive — also invalidates, falling back to fresh scoring of the surviving
 * roster rather than paying a stale one).
 *
 * @param {Object} show    - Show row (stagedOrdering read).
 * @param {Array}  entries - Current ShowEntry rows for the show.
 * @returns {Array<{horseId: number, userId: string, horseName: string|null, score: number, placement: number, riderId: number|null}>|null}
 */
export function readStagedOrdering(show, entries) {
  const so = show.stagedOrdering;
  if (so === null || so === undefined) {
    return null;
  }
  const invalid = reason => {
    logger.warn(
      `[competitionScoring] Show ${show.id}: stagedOrdering present but ${reason} — falling back to fresh scoring`,
    );
    return null;
  };
  if (!Array.isArray(so)) {
    return invalid('not an array');
  }
  if (so.length !== entries.length) {
    return invalid(`member count ${so.length} != current entry count ${entries.length}`);
  }
  // Equoria-wsopa: the ranking as a whole must be one the scorer could write.
  const problem = stagedRankingProblem(so);
  if (problem) {
    return invalid(problem);
  }
  const entryHorseIds = new Set(entries.map(e => e.horseId));
  for (const m of so) {
    if (!entryHorseIds.has(m.horseId)) {
      return invalid(`staged horseId ${m.horseId} is not among the current entries`);
    }
  }
  return so;
}

export default {
  scoreShowEntries,
  rankScoredEntries,
  readStagedOrdering,
};
