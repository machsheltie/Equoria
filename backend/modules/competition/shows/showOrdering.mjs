/**
 * Scoring a show's entries into the ordering its payout replays (Equoria-c7mx0).
 *
 * Moved verbatim out of showExecutionService.mjs (Equoria-ehlbj) so the owner's
 * quarantine tools score through the same code the overnight executor does.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
import { rankScoredEntries, scoreShowEntries } from '../services/competitionScoring.mjs';
import { turnoutDaysByHorse } from '../services/conformationShowInputs.mjs';
import { runOwnersTx } from '../services/runOwnerClubs.mjs';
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
 * The run facts of a field already saved on its show, by horse, or null unless the owner of
 * every horse was saved. Each horse's facts are taken as they are: what is missing stays
 * missing. The saved value may be null, a held class or damaged.
 */
function savedRunFacts(stagedOrdering, horseIds) {
  const saved = new Map();
  for (const staged of Array.isArray(stagedOrdering) ? stagedOrdering : []) {
    if (staged?.runOwnerUserId !== undefined) {
      const { runOwnerUserId, runOwnerClubIds, ranAt } = staged;
      saved.set(staged.horseId, { runOwnerUserId, runOwnerClubIds, ranAt });
    }
  }
  return horseIds.every(id => saved.has(id)) ? saved : null;
}

/** The run facts of a field that runs now: its owners, their clubs, and the time. */
async function readRunFactsTx(tx, horseIds, now) {
  const owners = await runOwnersTx(tx, horseIds);
  return new Map(
    [...owners].map(([horseId, owner]) => [horseId, { ...owner, ranAt: now.toISOString() }]),
  );
}

/**
 * Save a freshly scored ordering on its show, with the owner of each horse at the run
 * (Equoria-vc855; rules/runOwner.mjs), that player's clubs (Equoria-ay5wq) and the time of the
 * run (Equoria-o9d15), in one transaction.
 *
 * The guarded show update comes first: it proves the show is still in `from`, holds its row
 * and closes its entries. The owners and their clubs are then read in ONE statement
 * (runOwnersTx), so they are true of one instant: a sale committed by then counts for the
 * buyer, a sale still open counts for the seller. That read takes no row lock, so it never waits
 * for a sale and no sale waits for it: the only lock held here is the show row, which a sale
 * never takes.
 *
 * The show may already hold an ordering that this one replaces, because its entries turned out
 * different or a crashed run has lost one. It is read here, under the claim. If it holds the
 * run's owner of every horse, each horse keeps what was saved then (a held Parade that lost an
 * entry ran days ago); otherwise the whole field is read again, never a mix of two moments.
 *
 * @param {number} showId
 * @param {Array<object>} ordering - scoreOrdering's result
 * @param {{ from: string, claimedAt?: Date, claim?: object, now: Date }} options `from` is the status the show
 *   must have; `claimedAt`, when given, the claim it must still be under, so a run that lost its
 *   claim to the reaper never overwrites the next run's ordering (Equoria-4m2ca.6); `claim` the
 *   columns a claim writes with the ordering; `now` the time of this run
 * @returns {Promise<Array<object>|null>} the ordering as saved, or null when the show has left
 *   `from` or that claim (nothing is written)
 */
export async function stageScoredOrdering(showId, ordering, { from, claimedAt, claim = {}, now }) {
  return prisma.$transaction(async tx => {
    const held = await tx.show.updateMany({
      where: { id: showId, status: from, ...(claimedAt ? { claimedAt } : {}) },
      data: { status: from, ...claim },
    });
    if (held.count !== 1) {
      return null;
    }
    const horseIds = ordering.map(staged => staged.horseId);
    const replaced = await tx.show.findUnique({
      where: { id: showId },
      select: { stagedOrdering: true },
    });
    const factsByHorseId =
      savedRunFacts(replaced.stagedOrdering, horseIds) ?? (await readRunFactsTx(tx, horseIds, now));
    const stagedOrdering = ordering.map(staged => ({
      ...staged,
      ...factsByHorseId.get(staged.horseId),
    }));
    await tx.show.update({ where: { id: showId }, data: { stagedOrdering } });
    return stagedOrdering;
  }, stagingTxOptions);
}

/**
 * The entries a claimed show settles, and the ordering to pay (Equoria-fzmiy).
 *
 * The ordering staged by the claim was scored from the entries read BEFORE it.
 * An entry transaction already inside the entry window when the show closed
 * can commit after that read and before the claim: its status-scoped guard
 * (Equoria-8pb6w) still saw 'open', so its fee was taken and its row created,
 * yet the snapshot never held it. Once the claim has committed that guard
 * refuses every later entry, so the entries read now are the final set. When
 * they differ from the staged ordering, the final set is scored and its
 * ordering replaces the staged one (nothing is paid until the 'completed'
 * write that follows, so no placement has been settled yet).
 *
 * @returns {Promise<{ entries: Array, stagedOrdering: Array }|null>} null when this run lost its
 *   claim while it scored them: nothing is saved, and the caller must settle nothing
 */
export async function finalEntriesAndOrdering(show, claimedOrdering, scoreRng, now) {
  const finalEntries = await prisma.showEntry.findMany({
    where: { showId: show.id },
    select: { horseId: true },
  });
  const claimedHorseIds = new Set(claimedOrdering.map(s => s.horseId));
  const unchanged =
    finalEntries.length === claimedOrdering.length &&
    finalEntries.every(e => claimedHorseIds.has(e.horseId));
  if (unchanged) {
    return { entries: show.entries, stagedOrdering: claimedOrdering };
  }

  const entries = await prisma.showEntry.findMany({
    where: { showId: show.id },
    include: { horse: { select: scoringHorseSelect } },
  });
  const scored = await scoreOrdering(show, entries, scoreRng, now);
  const stagedOrdering = await stageScoredOrdering(show.id, scored, {
    from: 'executing',
    claimedAt: now,
    now,
  });
  if (!stagedOrdering) {
    logger.warn(
      `[showOrdering] Show ${show.id}: this run lost its claim while it scored the final entries; it settles nothing`,
    );
    return null;
  }
  logger.warn(
    `[showOrdering] Show ${show.id}: entries changed between the read and the claim (${claimedOrdering.length} -> ${entries.length}); scored the final set`,
  );
  return { entries, stagedOrdering };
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
