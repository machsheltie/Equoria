/**
 * entryEligibility.mjs (Equoria-576c0 B9)
 *
 * The one entry-eligibility check the ridden entry runs inside its entry
 * transaction (competitionRouteQueries.enterShowDeferredTx for
 * POST /api/v1/competition/enter; the duplicate POST /api/v1/shows/:id/enter
 * was removed, Equoria-xfzxz), so every read is atomic with the entry it
 * allows. The
 * rules themselves are utils/competitionEntryRules.mjs.
 */

import {
  entryRefusals,
  entryRuleHorseSelect,
  entryRefusalMessage,
  evaluateEntryRules,
  isLevelLimited,
  loadActiveAssignments,
  loadActiveDisciplineTypes,
  loadPrestigeRanks,
  paradeGroomRefusal,
  riderRefusal,
} from '../../../utils/competitionEntryRules.mjs';
import { holdReadyGroomTx, loadHorsesWithConformationGroom } from '../../grooms/index.mjs';
import { loadRegistryBreeds } from '../../horses/index.mjs';
import {
  horseLevelForShow,
  horseLevelSelect,
  lacksConformationLevel,
} from '../rules/competitionLevels.mjs';
import { rankRuleOf, showEntryRuleSelect } from '../rules/majorEventRules.mjs';

export { entryRefusals } from '../../../utils/competitionEntryRules.mjs';

/** Thrown inside the entry transaction; rolls the entry back. */
export class EntryRefusalError extends Error {
  constructor(code, message = entryRefusals[code].message, errors = null) {
    super(message);
    this.name = 'EntryRefusalError';
    this.code = code;
    this.status = entryRefusals[code].status;
    // The individual reasons, when the refusal has several (conformation rules).
    this.errors = errors;
  }
}

/**
 * What a show asks of a horse's Prestige rank and breed (rankRuleOf), and what the horse holds of
 * them: one answer for the entry and for the Conformation entry screen (Equoria-2xni0.6).
 *
 * @param {object} db - the prisma client or a tx client
 * @param {object} show - read with showEntryRuleSelect, showType and discipline
 * @param {number} horseId
 */
export async function readEventRule(db, show, horseId) {
  const rule = rankRuleOf(show);
  return {
    ...rule,
    ranksHeld:
      rule.rankNeeded === null
        ? []
        : (await loadPrestigeRanks(db, [horseId]))(horseId, rule.rankScope),
    breedHeld:
      rule.breedNeeded === undefined
        ? undefined
        : (await loadRegistryBreeds(db, [horseId]))(horseId),
  };
}

/**
 * readEventRule for the show being entered. The event class is read here, by the show's id: a caller's copy of the show may lack it, and a
 * Championship must never pass for an ordinary show. No lock is needed. A show's class and key
 * never change once it exists, nor does its breed, and ranks are only ever added, so a rank won at this very moment
 * can only be missed: the entry is refused before any coins move, and the next try sees it.
 */
async function readEnteredEventRule(tx, { showId, horseId }) {
  const event = await tx.show.findUnique({
    where: { id: showId },
    select: { showType: true, discipline: true, ...showEntryRuleSelect },
  });
  if (!event) {
    throw new Error('entryClosed');
  }
  return readEventRule(tx, event, horseId);
}

/**
 * Check a horse may enter a show. Run INSIDE the entry transaction with its
 * client, before any money moves. Throws EntryRefusalError; returns nothing.
 *
 * @param {object} tx - the entry transaction's Prisma client
 * @param {object} input
 * @param {{ showType?: string, discipline?: string, levelMin: number,
 *   levelMax: number }} input.show
 * @param {number} input.showId
 * @param {number} input.horseId
 * @param {string} input.userId - the entrant, who must own the horse (checked
 *   here, under the entrant's User row lock)
 * @param {Date} [input.now]
 */
export async function checkEntryEligibility(
  tx,
  { show, showId, horseId, userId, now = new Date() },
) {
  // The 3-type limit (B10) counts the horse's entries, so two concurrent
  // entries for new types must not both read the same count. A guarded no-op
  // update of the owner's User row takes its row lock: every entry for the
  // horse (only its owner can enter it) serializes here, and the paid path's
  // later User debit is already under this lock. No horse lock here: the entry
  // locks its show next (enterShowTx), and no place for the horse fits both of
  // the others: a settlement takes the show, then the horse; the owner's
  // time-back takes the horses, then the shows (Equoria-puj1e.5.2). After the show
  // the entry takes the horse in the one mode neither of them blocks (holdEntryStaffTx).
  const serialized = await tx.user.updateMany({
    where: { id: userId },
    data: { money: { increment: 0 } },
  });
  if (serialized.count !== 1) {
    throw new Error(`Entrant ${userId} not found`);
  }
  // Equoria-mwjst: ownership is decided here, under that lock, not by the
  // request's earlier read. A sale always writes the seller's User row (its
  // credit, even at price 0) before it moves the horse, so a sale and this
  // entry are ordered by the same lock: a horse sold first reads as not ours
  // and is refused; one entered first is sold with its entry already paid by
  // the player who owned it.
  const owned = await tx.horse.findFirst({ where: { id: horseId, userId }, select: { id: true } });
  if (!owned) {
    throw new EntryRefusalError('horseNotFound');
  }
  const existing = await tx.showEntry.findFirst({
    where: { showId, horseId },
    select: { id: true },
  });
  const ridden = show.showType !== 'conformation';
  const assignment = ridden ? (await loadActiveAssignments(tx, [horseId])).get(horseId) : null;
  const activeTypes = (await loadActiveDisciplineTypes(tx, [horseId])).get(horseId);
  const groomReady =
    show.showType === 'parade' &&
    (await loadHorsesWithConformationGroom(tx, [horseId], userId)).has(horseId);
  const { rankNeeded, rankRequirement, ranksHeld, breedNeeded, breedRequirement, breedHeld } =
    await readEnteredEventRule(tx, { showId, horseId });
  // The horse, and with it the level (Equoria-eb13w), is read LAST, in one row. A
  // settlement may raise a stat right after: the entry then stands as one made just
  // before the gain (a horse that outgrows a show it entered stays in). Until this read
  // the horse's active types can only shrink (its entries queue on the User row), so
  // what they allowed is still allowed now. Read before them, an old level could pair
  // with a type the same settlement freed, which no single moment allowed.
  const select = ridden
    ? { ...entryRuleHorseSelect, ...horseLevelSelect }
    : isLevelLimited(show)
      ? { conformationScores: true }
      : null;
  const horse = select ? await tx.horse.findUnique({ where: { id: horseId }, select }) : null;
  const unscored = horse !== null && lacksConformationLevel(show, horse);
  const horseLevel = horse && !unscored ? horseLevelForShow(show, horse) : null;
  const ruleCode = evaluateEntryRules({
    show,
    horse,
    assignment,
    alreadyEntered: existing !== null,
    activeTypes,
    userId,
    groomReady,
    horseLevel,
    judgeLevel: !unscored,
    rankNeeded,
    ranksHeld,
    breedNeeded,
    breedHeld,
    now,
  });
  const code = ruleCode ?? (unscored ? 'conformationScoresIncomplete' : null);
  if (code) {
    throw new EntryRefusalError(
      code,
      entryRefusalMessage(code, {
        activeTypes,
        show,
        horseLevel,
        rankRequirement,
        breedRequirement,
      }),
    );
  }
}

/**
 * Keep the horse's rider and groom until the entry commits, and decide the rider and
 * Parade groom rules (owner ruling Q-DESK-549) again now that they cannot change
 * (Equoria-6y89o, Equoria-n92w8). checkEntryEligibility only reads them, before the
 * show row is locked. Call this with the User and show rows held and before any money
 * moves; it throws the same refusals.
 *
 * The HORSE row (FOR KEY SHARE) holds the rider and orders a groom being replaced: for
 * a rider, assigning, replacing, unassigning, letting go, an unpaid week and retirement
 * all lock the horse FOR UPDATE before they end anything. For a groom only assigning and
 * replacing do. Taking a groom off, letting one go and a groom's retirement lock the
 * groom's own row and never the horse, so the groom's own lock is needed as well. The
 * horse comes before the groom, as the assignments and the settlements take them. A sale
 * meets the entry at the seller's User row. A Conformation Show has no rider; prepareEntry
 * (checkConformationEntryInTx) then reads its groom under this lock and the groom's own.
 *
 * Not locked, on purpose:
 * - The rider's row: ridden results hold the show-fee account and then take the rider,
 *   and this entry takes that account next. They would deadlock.
 * - The horse more strongly: FOR SHARE would wait for the horses the Owner's time-back
 *   holds, while it waits for this show.
 *
 * Two rare moments stay open. Each ends as if the rider had left just after a valid entry:
 * - An unpaid week and a retirement list a rider's horses before they lock them, so an
 *   assignment made in between ends without its horse locked.
 * - A 21st birthday, a foaling or the undo of a time-back ends a retired horse's staff under
 *   a weaker horse lock. The entry has already refused a horse of 21, so only a birthday or
 *   an undo in mid-entry fits. The undo takes the groom's row first, so a Parade keeps its
 *   groom.
 *
 * @param {object} tx - the entry transaction's Prisma client
 * @param {{ show: { showType?: string }, horseId: number, userId: string }} input
 */
export async function holdEntryStaffTx(tx, { show, horseId, userId }) {
  await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR KEY SHARE`;
  if (show.showType !== 'conformation') {
    const assignment = (await loadActiveAssignments(tx, [horseId])).get(horseId);
    const riderCode = riderRefusal(assignment, userId);
    if (riderCode) {
      throw new EntryRefusalError(riderCode);
    }
  }
  if (show.showType !== 'parade') {
    return;
  }
  const code = paradeGroomRefusal(show, await holdReadyGroomTx(tx, { horseId, userId }));
  if (code) {
    throw new EntryRefusalError(code);
  }
}

/**
 * Send an EntryRefusalError as `{ success: false, code, message }` with its
 * status. Returns true when it handled the error.
 */
export function sendEntryRefusal(res, error) {
  if (!(error instanceof EntryRefusalError)) {
    return false;
  }
  res.status(error.status).json({
    success: false,
    code: error.code,
    message: error.message,
    ...(error.errors ? { errors: error.errors } : {}),
  });
  return true;
}
