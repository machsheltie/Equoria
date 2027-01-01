/**
 * conformationShowRun.mjs (Equoria-k1p62.9)
 *
 * One Conformation Show settlement, on executeConformationShow's transaction:
 * claim the show, freeze every entry's inputs at the run, then either settle
 * the show or, when a horse's core data is broken, hold it (owner ruling
 * Q-DESK-482).
 *
 * Horses compete only within their age class on the show night (conformationClassRules.mjs;
 * Equoria-ywt9y.1, owner rulings Q-DESK-880 and Q-DESK-991): places, ties, every award,
 * Prestige and the prize pot (Q-DESK-1058) are worked out inside each class.
 *
 * Settling scores each frozen entry (conformationShowScoring.mjs), orders
 * equal final scores by a fresh 1..10 luck re-roll among the tied horses, again
 * among any still tied, keeping every roll (Q-DESK-478), and awards ribbons,
 * title points and the breeding-value boost (live rewardTable) plus Horse
 * Points 10 / 5 / 3 and 1 to every other finisher, once, at settlement (bead
 * Equoria-k1p62.9; owner ruling R8). The top three players earn experience and, at a
 * show the game itself holds, its entry fees (conformationShowPayout.mjs;
 * Equoria-cjz1j.1, owner rulings Q-DESK-881 and Q-DESK-986). Every input, the
 * luck roll and the tie rolls are stored in CompetitionResult.scoreInputs (owner
 * and admins only).
 *
 * Holding (Q-DESK-482): every entry is recorded exactly as it stands on the run
 * night (the frozen entries, kept in Show.stagedOrdering while the show waits as
 * 'closed'). Each nightly run re-reads only the broken parts of the broken
 * horses: an admin repairs them from a saved record. When every one is whole
 * the show is published from the recorded state. A horse still broken 7 days
 * after the run is withdrawn: its fee goes back to the player who entered it
 * (the host never receives it), it gets no place or award and is not counted
 * in the field, and its result row records only the withdrawal.
 */

import logger from '../../../utils/logger.mjs';
import { recordSettledResultTotals } from '../../../utils/monthlyTotals.mjs';
import { gameDayIndex, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { recordStaffShowsTx } from '../../../services/staffGrowthService.mjs';
import { refundWithdrawnEntryFeeInTx, settleShowFeeEscrowInTx } from '../shows/showEscrowTx.mjs';
import { recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import { clearStagedOrdering } from '../shows/showSettlementRecovery.mjs';
import { holdHorsesAndParentsTx, recordClassPrestigeTx } from '../../horses/index.mjs';
import { paidPlaceCount } from '../rules/competitionRewards.mjs';
import { runFactsOf, runOwnerOrEntrant } from '../rules/runOwner.mjs';
import { rankConformationClasses } from './conformationShowRanking.mjs';
import { breedingBoostCap } from './conformationShowScoring.mjs';
import { conformationClasses } from '../rules/conformationClassRules.mjs';
import {
  activeGroomsForLegacyEntries,
  applyConformationRewards,
  handlerSelect,
} from './conformationShowSettlement.mjs';
import {
  awardConformationExperienceInTx,
  conformationPotsTx,
  lockConformationPlayersTx,
  payConformationPrizesInTx,
  planConformationPrizes,
} from './conformationShowPayout.mjs';
import {
  conformationScoringHorseSelect,
  freezeConformationEntries,
  repairHeldEntries,
  withHeldClasses,
} from './conformationShowInputs.mjs';

/** Version of the stored score-input payload. */
export const conformationScoreInputsVersion = 'conformationShow-k1p62.9-v1';

/** The Show.stagedOrdering kind of a held Conformation class. */
export const conformationHoldKind = 'conformationHold';

/** Q-DESK-482: days a broken value may be restored before the horse is withdrawn. */
export const brokenDataRepairDays = 7;

/**
 * Thrown when the show was already settled, or another settlement claimed it
 * first (Equoria-08ln idempotency). Message and 400 status are the established
 * contract; the nightly executor reads this as "another run won", not a fault.
 */
export class ConformationShowAlreadySettledError extends Error {
  constructor(showId) {
    super('Show already executed');
    this.name = 'ConformationShowAlreadySettledError';
    this.statusCode = 400;
    this.showId = showId;
  }
}

/**
 * Thrown when a conformation show is asked to settle before its closeDate
 * (Equoria-mwjst). Owner ruling 2026-10-05: conformation shows run exactly 7
 * days from creation and are settled by the nightly show job, never early.
 */
export class ConformationShowNotDueError extends Error {
  constructor(showId, closeDate) {
    super(
      closeDate
        ? `Conformation show ${showId} is not due for settlement until ${new Date(closeDate).toISOString()}`
        : `Conformation show ${showId} has no closing date, so it is not due for settlement`,
    );
    this.name = 'ConformationShowNotDueError';
    this.statusCode = 409;
    this.showId = showId;
  }
}

/**
 * Thrown inside the settlement transaction when the show's entrants, read after the claim, are
 * not all among the players the run locked before it (Equoria-m1wpx). The transaction rolls
 * back, claim included, and the executor runs it again with the entrants it can now see.
 * Never reaches a caller unless every attempt met a new entrant.
 */
export class ConformationEntrantsChangedError extends Error {
  constructor(showId) {
    super(
      'A late entry came in just as this show was being settled. Please try settling it again.',
    );
    this.name = 'ConformationEntrantsChangedError';
    this.statusCode = 409;
    this.showId = showId;
  }
}

/**
 * Thrown when an entry has no groom at execution time (Equoria-axad9.1).
 * Entries record the groom they were entered with (owner ruling 2026-10-12),
 * so this is reachable only for an entry from before that column existed whose
 * horse also has no active assignment. Nothing is fabricated; the settlement
 * rolls back and the affected horses are named.
 */
export class ConformationGroomMissingError extends Error {
  constructor(horseIds) {
    super(
      `Conformation show cannot be executed: ${horseIds.length} entr${horseIds.length === 1 ? 'y has' : 'ies have'} no active groom assignment (horse id(s): ${horseIds.join(', ')}). A handler is required for every entry.`,
    );
    this.name = 'ConformationGroomMissingError';
    this.statusCode = 400;
    this.horseIds = horseIds;
  }
}

/** A stored groom snapshot read back as a groom; null unless it names a groom. */
export function groomFromSnapshot(raw) {
  const value = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  return value && Number.isInteger(value.id) ? value : null;
}

/** The held-class payload in Show.stagedOrdering, or null. */
export function readConformationHold(stagedOrdering) {
  const so = stagedOrdering;
  if (
    so === null ||
    typeof so !== 'object' ||
    so.kind !== conformationHoldKind ||
    !Array.isArray(so.entries)
  ) {
    return null;
  }
  return so;
}

/** Read the show's entries and resolve the groom presenting each one. */
async function resolvedEntries(tx, showId) {
  const entries = await tx.showEntry.findMany({
    where: { showId },
    select: {
      userId: true,
      feePaid: true,
      groomSnapshot: true,
      horse: { select: conformationScoringHorseSelect },
      groom: { select: handlerSelect },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  // Owner ruling 2026-10-12: the groom the horse was entered with presents it;
  // the snapshot stands in for a deleted groom row; only an entry from before
  // entries recorded their groom falls back to the horse's active groom.
  const activeGroomByHorseId = await activeGroomsForLegacyEntries(tx, entries);
  const resolved = entries.map(entry => ({
    entry,
    horse: entry.horse,
    groom:
      entry.groom ??
      groomFromSnapshot(entry.groomSnapshot) ??
      activeGroomByHorseId.get(entry.horse.id) ??
      null,
  }));
  const missing = resolved.filter(r => r.groom === null).map(r => r.horse.id);
  if (missing.length > 0) {
    logger.error(
      `[conformationShowRun] Show ${showId} has ${missing.length} entr(y/ies) with no active groom: ${missing.join(', ')}`,
    );
    throw new ConformationGroomMissingError(missing);
  }
  return resolved;
}

/** Store the frozen class and leave the show 'closed' until it can be published. */
async function holdClass(tx, show, hold) {
  await tx.show.update({
    where: { id: show.id },
    data: { status: 'closed', stagedOrdering: hold },
  });
  const broken = hold.entries.filter(f => f.broken.length > 0);
  logger.error(
    `[conformationShowRun] Show ${show.id} held: broken core data for horse(s) ${broken
      .map(f => `${f.horseId} (${f.broken.join(', ')})`)
      .join(
        '; ',
      )}. Restore each from a saved record before ${hold.withdrawAfter}, or the horse is withdrawn.`,
  );
  return { status: 'held', results: [] };
}

/** The stored score inputs of a scored entry (owner and admins only). */
function scoreInputsOf(f, scored, tieRolls) {
  const {
    horseName: _name,
    entrantUserId: _user,
    runOwnerUserId: _runOwner,
    runOwnerClubIds: _runOwnerClubs,
    feePaid: _fee,
    liveGroomId: _live,
    ageClass: _class,
    ...inputs
  } = f;
  return {
    version: conformationScoreInputsVersion,
    ...inputs,
    itemsPoints: scored.itemsPoints,
    presentation: scored.presentation,
    base: scored.base,
    finalScore: scored.finalScore,
    tieRolls,
  };
}

/**
 * Score, rank and pay out a show's classes from its frozen entries. The caller holds the User
 * row of every entrant and the show. `ranAt` is when the show ran, which for a held show is
 * days before `now`.
 * @returns {Promise<{ status: 'completed', results: Array<object>, staffNews: Array<object>,
 *   placings: Array<object> }>} `placings`: each class's top three, to be told after the commit
 */
async function settleClasses(tx, show, frozen, withdrawn, { ranAt, now, rng }) {
  const showId = show.id;
  const presentHorseIds = await holdHorsesAndParentsTx(
    tx,
    [...frozen, ...withdrawn].map(f => f.horseId),
  );
  const { classes, tieRolls } = rankConformationClasses(frozen, presentHorseIds, rng);
  const pots = await conformationPotsTx(
    tx,
    showId,
    classes.map(ranking => ranking.map(p => p.f)),
    withdrawn,
  );
  const prizes = planConformationPrizes(classes.map((placed, i) => ({ pot: pots[i], placed })));
  const placed = classes.flat().map(p => ({ ...p, prize: prizes.get(p.horse.id) }));
  const present = placed.filter(p => !p.horseGone);

  const rewarded = present.length
    ? await applyConformationRewards(tx, present, { boostCap: breedingBoostCap })
    : new Map();

  await tx.competitionResult.createMany({
    data: [
      ...present.map(({ f, calc, finalScore, placement, reward, entrantUserId, ...won }) => ({
        horseId: f.horseId,
        showId,
        entrantUserId,
        score: finalScore,
        placement,
        discipline: 'conformation',
        runDate: now,
        showName: show.name ?? `Show #${showId}`,
        prizeWon: won.prize,
        statGains: { ribbon: reward.ribbon, titlePoints: reward.titlePoints, ageClass: f.ageClass },
        horsePointsAwarded: won.horsePoints,
        scoreInputs: scoreInputsOf(f, calc, tieRolls.get(f.horseId) ?? []),
      })),
      ...withdrawn
        .filter(f => presentHorseIds.has(f.horseId))
        .map(f => ({
          horseId: f.horseId,
          showId,
          entrantUserId: f.entrantUserId,
          score: 0,
          placement: null,
          discipline: 'conformation',
          runDate: now,
          showName: show.name ?? `Show #${showId}`,
          prizeWon: null,
          horsePointsAwarded: 0,
          scoreInputs: {
            version: conformationScoreInputsVersion,
            withdrawn: true,
            broken: f.broken,
          },
        })),
    ],
  });

  // Equoria-jyf8c: the Prestige Event Ledger rows of the placed horses (a withdrawn
  // horse is not in the field), in this transaction; the rewards above hold the horses. Each
  // horse counts for its owner at the run, frozen then (Equoria-vc855), and its row keeps the
  // run facts (Equoria-o9d15, Equoria-ay5wq). The field is the class.
  for (const ranking of classes) {
    await recordClassPrestigeTx(tx, {
      show,
      field: ranking.map(p => ({
        horseId: p.f.horseId,
        ownerId: runOwnerOrEntrant(p.f, p.entrantUserId),
        ...runFactsOf(p.f, ranAt),
        placement: p.placement,
        horseGone: p.horseGone,
      })),
      settledAt: now,
    });
  }

  // Equoria-m1wpx: a top-three finish counts for the entrant in the week the results come in.
  const topThree = placed.filter(p => p.placement <= paidPlaceCount);
  for (const p of topThree) {
    await recordWeeklyTaskProgressTx(tx, {
      userId: p.entrantUserId,
      kind: 'topThreeFinish',
      showId,
      placing: p.placement,
      resultsAt: now,
    });
  }

  // Owner rulings 2026-10-28 (q160): each show a groom presents a horse in counts
  // toward its next star level. Only live groom rows; ascending ids (lock order). FOR NO KEY
  // UPDATE: a groom who has changed player since the entry may be at daily care, which holds
  // the growth profile wanted next and then refers to the groom (Equoria-83sgo).
  const liveIds = [...new Set(placed.map(p => p.f.liveGroomId).filter(Number.isInteger))];
  const stillThere = liveIds.length
    ? new Set(
        (await tx.groom.findMany({ where: { id: { in: liveIds } }, select: { id: true } })).map(
          g => g.id,
        ),
      )
    : new Set();
  const showsByGroom = new Map();
  for (const { f } of placed) {
    if (stillThere.has(f.liveGroomId)) {
      showsByGroom.set(f.liveGroomId, (showsByGroom.get(f.liveGroomId) ?? 0) + 1);
    }
  }
  // Equoria-dkqdz: a new star or a revealed item is news, written here; sent after the commit.
  const staffNews = [];
  for (const groomId of [...showsByGroom.keys()].sort((a, b) => a - b)) {
    await tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groomId} FOR NO KEY UPDATE`;
    staffNews.push(
      ...(await recordStaffShowsTx(tx, 'groom', groomId, showsByGroom.get(groomId))).news,
    );
  }

  await tx.show.update({ where: { id: showId }, data: { status: 'completed', executedAt: now } });
  await clearStagedOrdering(showId, tx);

  // Q-DESK-482: a withdrawn horse's fee goes back to its entrant before anyone else is paid.
  for (const f of withdrawn) {
    const feePaid = f.feePaid ?? 0;
    const refunded = await refundWithdrawnEntryFeeInTx(tx, {
      showId,
      userId: f.entrantUserId,
      amount: feePaid,
    });
    if (refunded !== feePaid) {
      // As a Parade's run does (Equoria-p23de): nothing moves, and the show stays held.
      throw new Error(
        `Show ${showId}: the fee escrow could not cover the ${feePaid}-coin fee of withdrawn horse ${f.horseId}`,
      );
    }
  }
  // Q-DESK-986: the game's own show pays the fees it still holds to each class's top three.
  await payConformationPrizesInTx(tx, show, placed);
  // Equoria-mwjst: the fees leave escrow on the SAME transaction as the results. A creator's or
  // club's show pays them there; a show that just paid its placings has none left.
  await settleShowFeeEscrowInTx(tx, showId);
  // Q-DESK-881. After the escrow account: it adds to the Monthly experience totals.
  await awardConformationExperienceInTx(tx, show, placed);

  // The Monthly boards LAST, after the escrow account (Equoria-mwjst.4 lock
  // order), with the Horse Points each horse won (added to the horse above). They count the
  // results written, so a horse that is gone adds nothing, as in a ridden show.
  await recordSettledResultTotals(
    tx,
    present.map(({ horse, placement, entrantUserId, horsePoints, prize }) => ({
      horseId: horse.id,
      ownerId: entrantUserId,
      placement,
      prize: prize ?? 0,
      discipline: 'conformation',
      horsePoints,
    })),
    now,
  );

  const results = present.map(({ horse, f, finalScore, placement, reward, horsePoints }) => {
    const after = rewarded.get(horse.id);
    return {
      horseId: horse.id,
      ageClass: f.ageClass,
      placement,
      score: finalScore,
      ribbon: reward.ribbon,
      titlePoints: reward.titlePoints,
      horsePoints,
      newTitle: after.newTitle,
      breedingValueBoost: after.breedingValueBoost,
    };
  });
  const placings = topThree.map(({ horse, f, entrantUserId, placement, prize }) => ({
    userId: entrantUserId,
    horseId: horse.id,
    horseName: f.horseName,
    placement,
    ageClass: conformationClasses.find(c => c.key === f.ageClass)?.name,
    prize: prize ?? 0,
  }));
  return { status: 'completed', results, staffNews, placings };
}

/**
 * Refuse to go on when the settlement would write a User row this run did not lock before the
 * claim: the coins, the experience and the weekly task count of a placing all do. A User row
 * taken after the show is claimed is the wrong order (Equoria-m1wpx): an entry holds the
 * entrant's row while it waits for the claimed show, and the settlement waits for that row.
 */
function assertEntrantsLocked(showId, entrantUserIds, lockedUserIds) {
  if (entrantUserIds.some(userId => userId && !lockedUserIds.has(userId))) {
    throw new ConformationEntrantsChangedError(showId);
  }
}

/** First run of a due, open show. */
async function runOpenShow(tx, show, { now, rng }) {
  // Lock order (Equoria-mwjst.1, Equoria-qc7cx): the User rows first (the creator and every
  // entrant: any of them may place and be paid, Equoria-cjz1j.1), ascending, then the show (the
  // claim), then the horses and the grooms, then the escrow, the Monthly totals last.
  // The entrants are read before the claim, so an entry committing between that read and the
  // claim is not among the rows locked. The entrants are read again once the claim is held (no
  // entry can commit after it), and a claim that covers an unlocked entrant rolls the run back
  // to start over: every entrant is locked before the show is claimed, or the run does not go on.
  const entrants = await tx.showEntry.findMany({
    where: { showId: show.id },
    select: { userId: true },
  });
  const lockedUserIds = await lockConformationPlayersTx(tx, [
    show.createdByUserId,
    ...entrants.map(entry => entry.userId),
  ]);
  const claim = await tx.show.updateMany({
    where: { id: show.id, status: 'open', showType: 'conformation', closeDate: { lte: now } },
    data: { status: 'executing' },
  });
  if (claim.count === 0) {
    const current = await tx.show.findUnique({
      where: { id: show.id },
      select: { status: true, closeDate: true },
    });
    if (current?.status === 'open') {
      throw new ConformationShowNotDueError(show.id, current.closeDate);
    }
    throw new ConformationShowAlreadySettledError(show.id);
  }
  const claimedEntrants = await tx.showEntry.findMany({
    where: { showId: show.id },
    select: { userId: true },
  });
  assertEntrantsLocked(
    show.id,
    claimedEntrants.map(entry => entry.userId),
    lockedUserIds,
  );
  const resolved = await resolvedEntries(tx, show.id);
  const frozen = await freezeConformationEntries(tx, show, resolved, { now, rng });
  if (frozen.some(f => f.broken.length > 0)) {
    return holdClass(tx, show, {
      kind: conformationHoldKind,
      version: conformationScoreInputsVersion,
      heldAt: now.toISOString(),
      withdrawAfter: sameGameClockDaysLater(now, brokenDataRepairDays).toISOString(),
      entries: frozen,
    });
  }
  return settleClasses(tx, show, frozen, [], { ranAt: now, now, rng });
}

/** A later nightly run of a held class (Q-DESK-482). */
async function runHeldShow(tx, show, { now, rng }) {
  const fastHold = readConformationHold(show.stagedOrdering);
  if (!fastHold) {
    throw new ConformationShowAlreadySettledError(show.id);
  }
  // Every User row this run may credit (the creator, an entrant whose fee a withdrawal returns,
  // and every entrant who may place) before the show row, ascending (Equoria-ifnhc).
  const lockedUserIds = await lockConformationPlayersTx(tx, [
    show.createdByUserId,
    ...fastHold.entries.map(f => f.entrantUserId),
  ]);
  const claim = await tx.show.updateMany({
    where: { id: show.id, status: 'closed', showType: 'conformation' },
    data: { status: 'executing' },
  });
  if (claim.count === 0) {
    throw new ConformationShowAlreadySettledError(show.id);
  }
  const row = await tx.show.findUnique({
    where: { id: show.id },
    select: { stagedOrdering: true },
  });
  const hold = readConformationHold(row?.stagedOrdering);
  if (!hold) {
    throw new ConformationShowAlreadySettledError(show.id);
  }
  // The hold read after the claim is the one the run settles: the players it records are locked.
  assertEntrantsLocked(
    show.id,
    hold.entries.map(f => f.entrantUserId),
    lockedUserIds,
  );
  const repaired = await repairHeldEntries(tx, hold.entries);
  const entries = await withHeldClasses(tx, show, repaired, now);
  const stillBroken = entries.filter(f => f.broken.length > 0);
  if (stillBroken.length > 0 && gameDayIndex(now) < gameDayIndex(new Date(hold.withdrawAfter))) {
    return holdClass(tx, show, { ...hold, entries });
  }
  // A deleted horse from a show held before there were classes: its class cannot be known, so
  // it is withdrawn, fee back, like a horse whose data nothing restores.
  const withdrawn = entries.filter(f => f.broken.length > 0 || !f.ageClass);
  if (withdrawn.length > 0) {
    logger.warn(
      `[conformationShowRun] Show ${show.id}: horse(s) ${withdrawn.map(f => f.horseId).join(', ')} withdrawn; their data could not be restored within ${brokenDataRepairDays} days`,
    );
  }
  return settleClasses(
    tx,
    show,
    entries.filter(f => !withdrawn.includes(f)),
    withdrawn,
    { ranAt: hold.heldAt, now, rng },
  );
}

/**
 * Run one conformation show on the caller's transaction: settle it, or hold it.
 * @param {object} tx
 * @param {object} show - the show row as read before the transaction
 * @param {{ now: Date, rng: () => number }} clock
 * @returns {Promise<{ status: 'completed'|'held', results: Array<object>,
 *   staffNews?: Array<object>, placings?: Array<object> }>}
 */
export async function runConformationShowTx(tx, show, { now, rng }) {
  if (show.status === 'closed') {
    return runHeldShow(tx, show, { now, rng });
  }
  return runOpenShow(tx, show, { now, rng });
}
