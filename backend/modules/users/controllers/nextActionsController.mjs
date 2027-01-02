/**
 * NextActionsController (Task 23-4 / Equoria-oey96.28)
 *
 * GET /api/v1/next-actions
 * Returns a priority-ordered list of suggested next actions for the
 * authenticated user, sourced entirely from real persisted state.
 *
 * Priority contract implemented by this controller (1 = highest):
 *   1. claim-prize    — unclaimed competition prizes            (NOT emitted; out of scope for oey96.28)
 *   2. check-results  — a CompetitionResult the user entered (Equoria-snjio:
 *                       whoever owns the horse now) that still has `viewedAt` NULL
 *   3. train          — a horse whose training cooldown expired
 *   4. compete        — an OPEN show the user has an eligible horse for
 *   5. breed          — a Stallion, or a Mare off her breeding cooldown
 *   6. groom-foal      — a foal development record for a horse under 3 that has
 *                       not been groomed this Eastern game day
 *   7. visit-vet      — a horse in Bad displayed health (incl. vet findings)
 *      feed           — a horse in bad health (Equoria-cn6kt)
 *
 * Health gate (owner rulings 2026-10-22 Equoria-3tna6, 2026-10-23
 * Equoria-u0jop): bad health is the only consequence — a horse must be Fair or
 * better to train, breed or enter shows, so none of those is suggested for a
 * horse in Bad health. The gate is the one those actions apply:
 * utils/horseHealth.mjs hasBadHealth (was displayed health 'critical' only).
 *
 * Actions are emitted PER real entity (one train per trainable horse, one
 * breed per breedable horse, one visit-vet per Bad-health horse, one groom-foal
 * per foal under 3). `compete` is a single opportunity action for the
 * most-urgent open show the user can actually enter, and `check-results` is a
 * single aggregate action carrying the unviewed COUNT plus the most recent
 * unviewed result's show — the player goes to one results surface regardless
 * of how many results are waiting, so N cards would be N copies of one errand.
 *
 * Training gate (Equoria-k219j): `train` applies what the train call applies -
 * age, health, an assigned trainer (owner ruling 2026-10-26, Equoria-r8a6h) and
 * the cooldown - through the training module's own rules.
 *
 * The list is sorted by the priority above and capped at 10 actions other than
 * `visit-vet`: every horse that needs the vet is listed, in its place in the
 * order, and pushes nothing else out (Equoria-iua97). The emitted `priority` is
 * then renumbered to a contiguous 1..N rank (the Hub gold-accents the
 * priority===1 card).
 *
 * NOT emitted (deliberately, sourced-from-real-data rule — Constitution §2):
 *   - `claim-prize`  (spec priority 1): out of scope for Equoria-oey96.28;
 *     unimplemented, tracked in Equoria-1e6no (product question: are prizes
 *     auto-credited, or is there an unclaimed-prize state to source from?).
 *
 * `check-results` (spec priority 2) WAS in this list until 2026-09-21: it could
 * not be sourced because CompetitionResult had no viewed/seen column. The owner
 * approved that migration on 2026-09-21 (Equoria-oey96.28), so it is now emitted
 * from the real `CompetitionResult.viewedAt` column
 * (20260921120000_oey9628_add_competition_result_viewed_at). The write that
 * clears it is POST /api/v1/competition/results/viewed.
 *
 * Query budget: 5 round trips total (horses, their trainers, foals under 3, open
 * shows, and one array-form `$transaction` holding the unviewed-results count +
 * most-recent lookup) — no per-horse N+1. Eligibility matching runs in-memory over those
 * result sets.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { teamShowType } from '../../../constants/teamEvents.mjs';
import logger from '../../../utils/logger.mjs';
import {
  countActiveEntries,
  entryRuleHorseSelect,
  evaluateEntryRules,
  isLevelLimited,
  loadActiveAssignments,
} from '../../../utils/competitionEntryRules.mjs';
import { loadHorsesWithConformationGroom } from '../../grooms/index.mjs';
import {
  getHorseAgeDays,
  liveAgeBelowClauses,
  liveHorseAgeYears,
  liveHorseSex,
} from '../../../utils/horseAge.mjs';
import { gameDayBounds } from '../../../utils/gameTime.mjs';
import { maxActiveAgeYears, minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import {
  careBeneathRetirement,
  getDisplayedHealth,
  getFeedHealth,
  hasBadHealth,
  hungerFeedingPlan,
} from '../../../utils/horseHealth.mjs';
import {
  damBreedingCooldownEndsAt,
  loadPrestigeRanks,
  loadRegistryBreeds,
} from '../../horses/index.mjs';
import {
  resultsOfPlayer,
  listedResultIdsOfPlayer,
  myResultsOrder,
} from '../rules/playerResults.mjs';

// Story 23.4 priority table. 1 = highest.
const specPriority = Object.freeze({
  'claim-prize': 1,
  'check-results': 2,
  train: 3,
  compete: 4,
  breed: 5,
  'groom-foal': 6,
  'visit-vet': 7,
  // Equoria-cn6kt: feeding sits with the vet visit as care for a horse in bad health.
  feed: 7,
});

// Story 23.4 AC: "max 10 actions returned". Vet lines are not counted
// (Equoria-iua97): a horse that needs the vet is never dropped.
const maxActions = 10;

// The active ages for training / competing / breeding come from the one horse
// age policy (constants/horseAgePolicy.mjs: 3-20 inclusive; Equoria-2nacc). The
// horses schema stores `age` as an Int column.
const minActiveAge = minActiveAgeYears;

// Equoria-66qkj: the live Eastern age the training gate uses (liveHorseAgeYears:
// a pending birthday counts; a row with no stored age reads its dateOfBirth).
const isActiveAge = (h, now) => {
  const age = liveHorseAgeYears(h, now);
  return age >= minActiveAgeYears && age <= maxActiveAgeYears;
};

// The health gate breeding, training and show entry apply (Equoria-3tna6,
// Equoria-u0jop, Equoria-26egc): canonical care-derived displayed health is Bad
// (which also captures vet-finding overrides such as 'Injured').
const isInBadHealth = (h, now) => hasBadHealth(h, now);

/**
 * The open shows whose Prestige rank can be read, each with what it asks (Equoria-3siaj.3).
 * One that cannot be judged takes no entries, so it is left out and never costs the page.
 */
function showsWithRankRule(shows, rankRuleOf) {
  return shows.flatMap(show => {
    try {
      return [{ show, ...rankRuleOf(show) }];
    } catch (rankErr) {
      logger.warn('nextActionsController: show left out, its rank rule cannot be read', {
        showId: show.id,
        error: rankErr.message,
      });
      return [];
    }
  });
}

/**
 * A level-limited Conformation Show cannot judge a horse whose conformation
 * scores are missing or incomplete, and `horseLevelForShow` throws for one
 * (Equoria-ldebz). Home passes such a horse over. Every other unreadable row
 * still fails loudly, scores that were never read (undefined) included.
 */
function lacksConformationLevel(overallConformationOrNull, show, horse) {
  return (
    show.showType === 'conformation' &&
    isLevelLimited(show) &&
    horse.conformationScores !== undefined &&
    overallConformationOrNull(horse.conformationScores) === null
  );
}

const isRested = (h, now) => !h.trainingCooldown || new Date(h.trainingCooldown) <= now;

/**
 * GET /api/v1/next-actions
 * Auth required (req.user set by authenticate middleware)
 *
 * @param {object} req
 * @param {object} res
 * @param {object} rules - handed in by the app layer because this module cannot
 *   import them: the competition module's level read (horseLevelForShow,
 *   horseLevelSelect; Equoria-eb13w) and its complete-scores check
 *   (overallConformationOrNull; Equoria-ldebz), its rank read (rankRuleOf, showEventSelect;
 *   Equoria-3siaj.3), its entry window (entryWindowWhere; Equoria-z3xhx) and the training
 *   module's refusals (trainingRefusalReason, horseIdsWithTrainer; Equoria-k219j).
 */
export async function getNextActions(req, res, rules) {
  const { horseLevelForShow, horseLevelSelect, trainingRefusalReason, horseIdsWithTrainer } = rules;
  const { rankRuleOf, showEventSelect, overallConformationOrNull, entryWindowWhere } = rules;
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const now = new Date();
    const actions = [];

    // Query 1 — user's horses with the fields every action type needs.
    const horses = await prisma.horse.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        age: true,
        healthStatus: true,
        trainingCooldown: true,
        lastBredDate: true,
        inFoalSinceDate: true,
        sex: true,
        // Displayed health (the bad-health gate, Equoria-3tna6).
        lastFedDate: true,
        hungerSince: true,
        lastVettedDate: true,
        // The entry rules (Equoria-576c0 B9): dateOfBirth, healthStatus, gaitScores.
        ...entryRuleHorseSelect,
        // The show's level range (Equoria-eb13w).
        ...horseLevelSelect,
        conformationScores: true,
      },
    });

    // Query 2 — foal development records of horses under 3 (game age).
    //
    // Equoria-fr2kg Q11 (owner ruling 2026-10-22): no isActive filter — the
    // legacy FoalDevelopment.isActive column never turns false. A horse is a
    // foal while its game age is under 3 (minActiveAge).
    //
    // Equoria-08luj (owner ruling 2026-10-26, q67): the home reminder lists only
    // horses not yet groomed today (Eastern game day), so a foal with a groom
    // interaction today is left out.
    //
    // 21R-PROD-BUG-1 (Equoria-j8s2): the FoalDevelopment model has a `foal`
    // relation (named `FoalDevelopmentFoal` via foalId FK); it does NOT have a
    // `horse` relation. Output `horseId` is sourced from `foalId` because that
    // is the canonical FK to horses.id. The defensive catch keeps the hub
    // usable on a transient foal-query error rather than failing the whole
    // response; real errors are still logged.
    let activeFoals = [];
    const today = gameDayBounds(now);
    try {
      activeFoals = await prisma.foalDevelopment.findMany({
        where: {
          foal: {
            userId,
            // Equoria-66qkj: under 3 on the live Eastern age.
            OR: liveAgeBelowClauses(minActiveAge, now),
            groomInteractions: { none: { timestamp: { gte: today.start, lt: today.end } } },
          },
        },
        select: { foalId: true, foal: { select: { name: true, dateOfBirth: true } } },
      });
    } catch (foalErr) {
      logger.warn('nextActionsController: foalDevelopment query failed', {
        userId,
        error: foalErr.message,
      });
    }

    // Query 3 — currently-open shows (Equoria-oey96.28: `compete` is now gated
    // on a real open show the user can enter, making the header contract true).
    // The set is naturally bounded by the 7-day entry window + nightly
    // execution cron; ordered by closeDate asc so the most-urgent show wins.
    let openShows = [];
    try {
      openShows = await prisma.show.findMany({
        // Ridden and conformation shows (Equoria-576c0.2): a conformation show is
        // offered only for a horse with a groom ready to handle it (below). Never a club
        // team event: a horse enters it with a team (Equoria-t6jpd.8). The window lets an
        // undated show through, which takes no entries, so a closing date is asked for too.
        where: {
          ...entryWindowWhere(now),
          closeDate: { gt: now },
          showType: { not: teamShowType },
        },
        select: {
          id: true,
          name: true,
          discipline: true,
          showType: true,
          closeDate: true,
          levelMin: true,
          levelMax: true,
          ...showEventSelect,
        },
        orderBy: { closeDate: 'asc' },
      });
    } catch (showErr) {
      logger.warn('nextActionsController: open-shows query failed', {
        userId,
        error: showErr.message,
      });
    }

    // Query 4 — unviewed competition results (Equoria-oey96.28). A result
    // belongs to the player who entered the show, whoever owns the horse now
    // (owner ruling q256 / Equoria-r9q06; Equoria-snjio: this read used the
    // horse's current owner, so a buyer was told to check the seller's results).
    // A row with no recorded entrant falls back to the horse's owner, the
    // COALESCE(entrantUserId, horse.userId) the leaderboards use. One rule
    // (resultsOfPlayer, Equoria-jea5a) also scopes My Results and the write that
    // clears the notice (markUserResultsViewed), so this counts only results My
    // Results lists, and opening them clears it. The array
    // form of `$transaction` is a single
    // read-only round trip (the same posture the retryable-transaction sentinel
    // records for read-only array-form sites — a 503-vs-500 on a hub read is not
    // meaningful, so it is deliberately not wrapped). The defensive catch keeps
    // the hub usable on a transient failure, as the foal and show queries do.
    let unviewedResultCount = 0;
    let mostRecentUnviewed = null;
    try {
      // Only the results My Results lists (the player's newest
      // myResultsListLimit) count: the results page marks viewed just the shows
      // it lists, so an older unviewed result past that bound could never be
      // cleared and the card would never go away (Codex REVISE on jea5a).
      const listedIds = await listedResultIdsOfPlayer(prisma, userId);
      const unviewedOfPlayer = {
        viewedAt: null,
        id: { in: listedIds },
        ...resultsOfPlayer(userId),
      };
      const [count, mostRecent] = await prisma.$transaction([
        prisma.competitionResult.count({ where: unviewedOfPlayer }),
        prisma.competitionResult.findFirst({
          where: unviewedOfPlayer,
          orderBy: myResultsOrder,
          select: { showId: true, showName: true, runDate: true },
        }),
      ]);
      unviewedResultCount = count;
      mostRecentUnviewed = mostRecent;
    } catch (resultErr) {
      logger.warn('nextActionsController: unviewed-results query failed', {
        userId,
        error: resultErr.message,
      });
    }

    // ── check-results (priority 2) — one aggregate action ────────────────────
    if (unviewedResultCount > 0 && mostRecentUnviewed) {
      actions.push({
        type: 'check-results',
        priority: specPriority['check-results'],
        metadata: {
          count: unviewedResultCount,
          showId: mostRecentUnviewed.showId,
          showName: mostRecentUnviewed.showName,
          // Normalised to a controller-owned Date for the same cross-realm
          // serialisation reason as `train`'s cooldownEndsAt below.
          runDate: mostRecentUnviewed.runDate ? new Date(mostRecentUnviewed.runDate) : null,
        },
      });
    }

    // ── train (priority 3) — one per trainable horse ─────────────────────────
    // The train call's own refusals (Equoria-k219j): age, health, a trainer.
    const withTrainer = await horseIdsWithTrainer(horses.map(h => h.id));
    for (const h of horses) {
      if (
        isRested(h, now) &&
        withTrainer.has(h.id) &&
        trainingRefusalReason(h, liveHorseAgeYears(h, now)) === null
      ) {
        actions.push({
          type: 'train',
          priority: specPriority.train,
          horseId: h.id,
          horseName: h.name,
          // Normalise to a controller-owned Date so it serialises to an ISO
          // string in every runtime (a raw Prisma DateTime can cross-realm to
          // `{}` under the VM-modules test loader).
          metadata: { cooldownEndsAt: h.trainingCooldown ? new Date(h.trainingCooldown) : null },
        });
      }
    }

    // ── compete (priority 4) — the most-urgent open show the user can enter ───
    // The entry transaction's own rules (utils/competitionEntryRules,
    // Equoria-576c0 B9): age 3-20 from dateOfBirth, an eligible rider, Gaited
    // needs gaiting, the show's level range, Prestige rank and breed, not already entered,
    // Fair or better health. XP never gates entry (R9).
    if (horses.length > 0 && openShows.length > 0) {
      const horseIds = horses.map(h => h.id);
      const judged = showsWithRankRule(openShows, rankRuleOf);
      const anyRank = judged.some(({ rankNeeded }) => rankNeeded !== null);
      const anyBreed = judged.some(({ breedNeeded }) => breedNeeded !== undefined);
      const [assignments, activeEntries, groomReady, entries, ranksHeldBy, breedHeldBy] =
        await Promise.all([
          loadActiveAssignments(prisma, horseIds),
          countActiveEntries(prisma, horseIds),
          loadHorsesWithConformationGroom(prisma, horseIds, userId),
          prisma.showEntry.findMany({
            where: { horseId: { in: horseIds }, showId: { in: openShows.map(s => s.id) } },
            select: { showId: true, horseId: true },
          }),
          loadPrestigeRanks(prisma, anyRank ? horseIds : []),
          loadRegistryBreeds(prisma, anyBreed ? horseIds : []),
        ]);
      const entered = new Set(entries.map(e => `${e.showId}:${e.horseId}`));
      for (const { show, rankNeeded, rankScope, breedNeeded } of judged) {
        const eligible = horses.find(h => {
          if (isInBadHealth(h, now)) {
            return false;
          }
          if (show.showType === 'conformation' && !groomReady.has(h.id)) {
            return false;
          }
          if (lacksConformationLevel(overallConformationOrNull, show, h)) {
            logger.warn(
              'nextActionsController: horse passed over for a limited Conformation Show, incomplete conformation scores',
              { showId: show.id, horseId: h.id },
            );
            return false;
          }
          return (
            evaluateEntryRules({
              show,
              horse: h,
              assignment: assignments.get(h.id),
              alreadyEntered: entered.has(`${show.id}:${h.id}`),
              activeTypes: activeEntries.get(h.id).types,
              userId,
              groomReady: groomReady.has(h.id),
              horseLevel: horseLevelForShow(show, h),
              rankNeeded,
              ranksHeld: ranksHeldBy(h.id, rankScope),
              breedNeeded,
              breedHeld: breedHeldBy(h.id),
              now,
            }) === null
          );
        });
        if (eligible) {
          actions.push({
            type: 'compete',
            priority: specPriority.compete,
            horseId: eligible.id,
            horseName: eligible.name,
            metadata: {
              showId: show.id,
              showName: show.name,
              discipline: show.discipline,
              closeDate: show.closeDate ? new Date(show.closeDate) : null,
            },
          });
          break; // one compete suggestion — the soonest-closing enterable show
        }
      }
    }

    // ── breed (priority 5) — one per Stallion, and per open Mare off cooldown ─
    // The breeding guard's own rules (Equoria-kha18; Equoria-kvire / BF-06
    // 2026-12-04): only a mare has a cooldown, 7 Eastern game days after
    // foaling (`lastBredDate`), and an in-foal mare cannot be bred. A breed
    // action is only offered once eligible, so its cooldownEndsAt is always null.
    for (const h of horses) {
      const sex = liveHorseSex(h, now)?.toLowerCase();
      if (
        (sex === 'mare' || sex === 'stallion') &&
        isActiveAge(h, now) &&
        !isInBadHealth(h, now) &&
        !h.inFoalSinceDate
      ) {
        if (damBreedingCooldownEndsAt(h, now) === null) {
          actions.push({
            type: 'breed',
            priority: specPriority.breed,
            horseId: h.id,
            horseName: h.name,
            metadata: { cooldownEndsAt: null },
          });
        }
      }
    }

    // ── groom-foal (priority 6) — one per foal under 3 ───────────────────────
    for (const foalDev of activeFoals) {
      const foalAge = foalDev.foal?.dateOfBirth
        ? getHorseAgeDays(foalDev.foal.dateOfBirth, now)
        : null;
      actions.push({
        type: 'groom-foal',
        priority: specPriority['groom-foal'],
        horseId: foalDev.foalId,
        horseName: foalDev.foal?.name,
        metadata: { foalAge },
      });
    }

    // ── visit-vet + feed (priority 7) — care for Bad-health horses ───────────
    // Owner rulings 2026-10-22 (Equoria-cn6kt) & 2026-10-23 (Equoria-1re40):
    // a horse in Bad displayed health (which includes vet-finding overrides
    // such as 'Injured') gets a vet visit and, if still feedable today, feed.
    // A retired mare still in foal is evaluated on her underlying care to match
    // vetController.mjs; non-in-foal retired horses stay excluded.
    for (const h of horses) {
      const careTarget = h.inFoalSinceDate ? careBeneathRetirement(h) : h;
      const displayedHealth = getDisplayedHealth(careTarget, now);
      const badHealth = displayedHealth === 'Bad';
      if (badHealth) {
        // q28 (owner 2026-10-23): the hub line adds "and fed" when the horse is
        // hungry (hunger Fair or Bad). Equoria-26egc: emit canonical displayedHealth
        // rather than stale raw Horse.healthStatus.
        const hungry = ['Fair', 'Bad'].includes(getFeedHealth(careTarget, now));
        actions.push({
          type: 'visit-vet',
          priority: specPriority['visit-vet'],
          horseId: h.id,
          horseName: h.name,
          metadata: { healthStatus: displayedHealth, displayedHealth, needsFeeding: hungry },
        });
      }
      if (badHealth && hungerFeedingPlan(h, now).canFeed) {
        actions.push({
          type: 'feed',
          priority: specPriority.feed,
          horseId: h.id,
          horseName: h.name,
          metadata: { displayedHealth: 'Bad' },
        });
      }
    }

    // Sort by spec priority ascending (V8 Array.sort is stable — insertion order
    // is preserved within a priority), cap everything but the vet lines at 10,
    // then renumber the emitted priority to a contiguous 1..N rank.
    actions.sort((a, b) => a.priority - b.priority);
    let others = 0;
    const topActions = actions
      .filter(action => action.type === 'visit-vet' || others++ < maxActions)
      .map((action, index) => ({ ...action, priority: index + 1 }));

    return res.status(200).json({
      success: true,
      data: { actions: topActions },
    });
  } catch (error) {
    logger.error('NextActionsController.getNextActions error:', error);
    return res.status(500).json({ success: false, message: 'Failed to fetch next actions' });
  }
}
