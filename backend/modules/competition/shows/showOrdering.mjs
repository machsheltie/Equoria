/**
 * Scoring a show's entries into the ordering its payout replays (Equoria-c7mx0).
 *
 * Moved verbatim out of showExecutionService.mjs (Equoria-ehlbj) so the owner's
 * quarantine tools score through the same code the overnight executor does.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
import { rankScoredEntries, scoreShowEntries } from '../services/competitionScoring.mjs';
import { turnoutDaysByHorse } from '../services/conformationShowInputs.mjs';
import { scoreParadeEntries } from '../services/paradeShowScoring.mjs';

/**
 * The horse fields the ridden scorer (scoreShowEntries) reads: every stat a
 * discipline can weigh (Equoria-576c0 B4a), the temperament percent term (B6),
 * and, for epic Equoria-k1p62 (owner rulings 2026-10-23), the trained values
 * behind the training points, the tack behind the saddle/bridle points and the
 * health fields behind the health percent term. Of a horse's traits only an
 * active Heart (luck floor), an active Fragile (-1% in twelve strenuous
 * disciplines), an active Biddable (+3% where the matrix marks Willing
 * Positive), an active Competitive (+3% with a Competitive rider, read from
 * the active assignment below), an active Excitable (-3% in eleven calm or
 * precise disciplines of a ridden show), an active Brave (+3% where the matrix
 * marks Bold Positive), an active Confident (a Nervous horse's negative
 * temperament term becomes 0 in a ridden show), an active Fearful (-3% with a
 * Daring or Competitive rider, read from the active assignment below), an active
 * Insecure (-3% with a Daring or Competitive rider, the same assignment), an active
 * Skittish (a 20% chance of -5%, one startle roll per entry) and an active Resilient (the
 * entry's largest negative-trait penalty becomes 0) touch its own score; the rest are read only so a rider's hidden
 * trait items can match them (owner ruling q331).
 */
export const scoringHorseSelect = {
  id: true,
  name: true,
  userId: true,
  speed: true,
  stamina: true,
  agility: true,
  balance: true,
  precision: true,
  strength: true,
  intelligence: true,
  flexibility: true,
  obedience: true,
  focus: true,
  temperament: true,
  // A rider's hidden breed and trait items read the breed and the shown traits (q331).
  breedId: true,
  epigeneticModifiers: true,
  // A Parade reads conformation and gaits instead of discipline stats (Equoria-bb4i2).
  conformationScores: true,
  gaitScores: true,
  disciplineScores: true,
  tack: true,
  age: true,
  healthStatus: true,
  lastFedDate: true,
  hungerSince: true,
  lastVettedDate: true,
};

/**
 * Score a show's entries and rank them into the ordering its payout replays
 * (Equoria-c7mx0). The active RiderAssignment per entry is resolved here, in
 * one query (Equoria-5bkh): it drives both the score's rider modifier and,
 * through the staged riderId, the rider's competition stats after payout.
 *
 * @returns {Promise<Array<{horseId: number, userId: string, horseName: string|null, score: number, placement: number, riderId: number|null}>>}
 */
export async function scoreOrdering(show, entries, scoreRng, now) {
  const horseIds = entries.map(e => e.horseId);
  const riderAssignments = horseIds.length
    ? await prisma.riderAssignment.findMany({
        where: { horseId: { in: horseIds }, isActive: true },
        include: { rider: true },
      })
    : [];
  const assignmentByHorseId = new Map(riderAssignments.map(ra => [ra.horseId, ra]));

  if (show.showType === 'parade') {
    return paradeOrdering(show, entries, assignmentByHorseId, scoreRng, now);
  }

  // The riders' hidden growth items (owner ruling q331). A rider hired before growth
  // existed gets its profile drawn here, as every other reader does.
  const riderItemsByRiderId = new Map();
  for (const riderId of new Set(riderAssignments.map(ra => ra.riderId))) {
    const { items } = await prisma.$transaction(tx => ensureGrowthProfileTx(tx, 'rider', riderId));
    riderItemsByRiderId.set(riderId, items);
  }

  // Score (extracted verbatim to competitionScoring.mjs) + rank. Equal scores
  // are separated by a luck re-roll among the tied horses (owner ruling
  // 2026-10-22, Equoria-bvddn.22): no shared placings, no split prizes.
  const scored = scoreShowEntries({
    show,
    entries,
    assignmentByHorseId,
    riderItemsByRiderId,
    now,
    ...(scoreRng ? { rng: scoreRng } : {}),
  });
  return rankScoredEntries(scored, scoreRng ?? Math.random).map(
    ({ entry, score, assignment, breakdown }, i) => ({
      horseId: entry.horseId,
      userId: entry.userId,
      horseName: entry.horse?.name ?? null,
      score,
      placement: i + 1,
      riderId: assignment?.riderId ?? null,
      // Every input of the score, kept for staff to audit (Equoria-4q02c).
      scoreInputs: breakdown,
    }),
  );
}

/** Room to wait for an entry still committing on the show row, and for a pooled connection. */
const stagingTxOptions = { timeout: 30000, maxWait: 10000 };

/**
 * Save a freshly scored ordering on its show, with the owner of each horse at the run
 * (Equoria-vc855; rules/runOwner.mjs), in one transaction.
 *
 * The guarded show update comes first: it proves the show is still in `from`, holds its row
 * and closes its entries. The owners are then read in ONE statement, so they are the owners
 * at one instant: a sale committed by then counts for the buyer, a sale still open counts
 * for the seller. That read takes no row lock, so it never waits for a sale and no sale waits
 * for it: the only lock held here is the show row, which a sale never takes.
 *
 * `claimedOrdering` is the ordering this one replaces when a claimed show's entries turned out
 * different. If it already holds the run's owner of every horse, those are kept (a held
 * Parade that lost an entry ran days ago); otherwise the whole field is read again, never a
 * mix of two moments.
 *
 * @param {number} showId
 * @param {Array<object>} ordering - scoreOrdering's result
 * @param {{ from: string, claim?: object, claimedOrdering?: Array<object> }} options `from` is
 *   the status the show must have; `claim` the columns a claim writes with the ordering
 * @returns {Promise<Array<object>|null>} the ordering as saved, or null when the show has left
 *   `from` (nothing is written)
 */
export async function stageScoredOrdering(
  showId,
  ordering,
  { from, claim = {}, claimedOrdering = [] },
) {
  return prisma.$transaction(async tx => {
    const held = await tx.show.updateMany({
      where: { id: showId, status: from },
      data: { status: from, ...claim },
    });
    if (held.count !== 1) {
      return null;
    }
    const saved = new Map(
      claimedOrdering
        .filter(staged => staged.runOwnerUserId !== undefined)
        .map(staged => [staged.horseId, staged.runOwnerUserId]),
    );
    const horseIds = ordering.map(staged => staged.horseId);
    const ownerByHorseId = horseIds.every(id => saved.has(id))
      ? saved
      : new Map(
          (
            await tx.horse.findMany({
              where: { id: { in: horseIds } },
              select: { id: true, userId: true },
            })
          ).map(horse => [horse.id, horse.userId]),
        );
    const stagedOrdering = ordering.map(staged => ({
      ...staged,
      runOwnerUserId: ownerByHorseId.get(staged.horseId) ?? null,
    }));
    await tx.show.update({ where: { id: showId }, data: { stagedOrdering } });
    return stagedOrdering;
  }, stagingTxOptions);
}

/** Claim an open show with the ordering an earlier claim staged, as it stands; null when lost. */
export async function claimReplay(showId, stagedOrdering, claim) {
  const claimed = await prisma.show.updateMany({
    where: { id: showId, status: 'open' },
    data: { ...claim, stagedOrdering },
  });
  return claimed.count === 1 ? stagedOrdering : null;
}

/**
 * A Parade's ordering (Equoria-bb4i2): its own scorer, never scoreShowEntries, so no
 * rider growth item, riding tack, training value or horse trait reaches it (Q-DESK-450,
 * Q-DESK-549, Q-DESK-625). The rider assigned on run night counts (Q-DESK-627) and is
 * staged as riderId, so the Parade counts toward that rider's growth like any ridden
 * show (Q-DESK-626). Each tie re-roll is stored with the entry's inputs (design C-17).
 */
async function paradeOrdering(show, entries, assignmentByHorseId, scoreRng, now) {
  const groomedDays = await turnoutDaysByHorse(
    prisma,
    entries.map(e => e.horseId),
    show.closeDate,
  );
  return paradeOrderingFromInputs({
    show,
    entries,
    assignmentByHorseId,
    groomedDaysByHorseId: new Map([...groomedDays].map(([horseId, days]) => [horseId, days.size])),
    scoreRng,
    now,
  });
}

/**
 * Score and rank a Parade from inputs already read: the live ones above, or the ones a held
 * class froze on its run night (Equoria-h80q4, Q-DESK-482).
 */
export function paradeOrderingFromInputs({
  show,
  entries,
  assignmentByHorseId,
  groomedDaysByHorseId,
  luckPercentByHorseId,
  scoreRng,
  now,
}) {
  const scored = scoreParadeEntries({
    show,
    entries,
    assignmentByHorseId,
    groomedDaysByHorseId,
    luckPercentByHorseId,
    now,
    ...(scoreRng ? { rng: scoreRng } : {}),
  });
  const tieRolls = new Map();
  const ranked = rankScoredEntries(scored, scoreRng ?? Math.random, ({ horseId, round, roll }) => {
    if (!tieRolls.has(horseId)) {
      tieRolls.set(horseId, []);
    }
    tieRolls.get(horseId).push({ round, roll });
  });
  return ranked.map(({ entry, score, assignment, breakdown }, i) => ({
    horseId: entry.horseId,
    userId: entry.userId,
    horseName: entry.horse?.name ?? null,
    score,
    placement: i + 1,
    riderId: assignment?.riderId ?? null,
    scoreInputs: { ...breakdown, tieRolls: tieRolls.get(entry.horseId) ?? [] },
  }));
}
