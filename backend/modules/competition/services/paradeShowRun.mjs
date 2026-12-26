/**
 * paradeShowRun.mjs (Equoria-h80q4; design 2.5 and 3.4, owner ruling Q-DESK-482)
 *
 * The broken-data procedure of a Parade, the same as Conformation's
 * (conformationShowRun.mjs): a Parade is never scored on an invented value and is
 * never quarantined as an unscorable show.
 *
 * Hold: when a horse's core data (temperament, conformation, gaits) is broken on the run
 * night, every entry is recorded exactly as it stands (the horse's scoring fields, the
 * rider assigned that night, the groomed days in the window) in Show.stagedOrdering and
 * the show waits as 'closed'.
 *
 * Repair: each nightly run re-reads only the broken parts of the broken horses; an admin
 * restores them from a saved record. Nothing else is re-read, so nobody gains extra
 * grooming days, tack changes or anything else from the delay.
 *
 * Withdrawal: a horse still broken 7 game days after the run is withdrawn. Its entry fee
 * goes back to the player who entered it (the host never receives it), it gets no place
 * or award, it is not counted in the field, and its result row records only the
 * withdrawal (none is written for a horse that is gone). Every other horse is scored from the
 * recorded state and the show goes on through the ordinary payout, which pays the places as
 * recorded: the share of a placed horse deleted during the hold goes to its entrant.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { gameDayIndex, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { lockUserRowsTx, refundWithdrawnEntryFeeInTx } from '../shows/showEscrowTx.mjs';
import { paradeOrderingFromInputs, scoringHorseSelect } from '../shows/showOrdering.mjs';
import { brokenCoreInputs } from '../rules/conformationShowRules.mjs';
import { turnoutDaysByHorse } from './conformationShowInputs.mjs';
import { runOwnersTx } from './runOwnerClubs.mjs';
import { paradeScoreInputsVersion } from './paradeShowScoring.mjs';
import { rollLuckPercent } from './competitionScoring.mjs';
import { brokenDataRepairDays } from './conformationShowRun.mjs';
import { lockPresentHorsesTx } from './conformationShowSettlement.mjs';

/** The Show.stagedOrdering kind of a held Parade. */
export const paradeHoldKind = 'paradeHold';

const txOptions = { timeout: 30000 };

/** The horse column each broken part is read from. */
const horseFieldOfPart = {
  temperament: 'temperament',
  conformation: 'conformationScores',
  gaits: 'gaitScores',
};

/** The held-Parade payload in Show.stagedOrdering, or null. */
export function readParadeHold(stagedOrdering) {
  const so = stagedOrdering;
  if (
    so === null ||
    typeof so !== 'object' ||
    so.kind !== paradeHoldKind ||
    !Array.isArray(so.entries)
  ) {
    return null;
  }
  return so;
}

/** True when any entry's horse has broken core data (the show must be held, not scored). */
export function paradeHasBrokenEntry(entries) {
  return entries.some(entry => brokenCoreInputs(entry.horse).length > 0);
}

const asJson = value => JSON.parse(JSON.stringify(value));

/** Held (status 'closed') Parades with a saved run-night record, optionally narrowed to show ids. */
export async function findHeldParades(showIds) {
  const held = await prisma.show.findMany({
    where: {
      status: 'closed',
      showType: 'parade',
      ...(showIds && showIds.length > 0 ? { id: { in: showIds } } : {}),
    },
  });
  return held.filter(show => readParadeHold(show.stagedOrdering));
}

/**
 * The run-night step of a Parade: when a horse's core data is broken, hold the class.
 * @returns {Promise<boolean>} true when the show was held (or another run claimed it), so
 *   nothing is scored tonight
 */
export async function holdParadeIfBroken(show, { now, scoreRng }) {
  if (show.showType !== 'parade' || !paradeHasBrokenEntry(show.entries)) {
    return false;
  }
  if (!(await holdBrokenParade(show, { now, scoreRng }))) {
    logger.info(
      `Skipping show ${show.id} (${show.name}) — already claimed by a concurrent executor`,
    );
  }
  return true;
}

/**
 * Hold a due, open Parade whose entries include broken core data: claim it 'open' -> 'closed'
 * and record every entry as it stands. The entries are read again once the claim is held (an
 * entry in flight at the close cannot commit after it), so the record is the final field.
 * @returns {Promise<boolean>} false when another run claimed the show first
 */
export async function holdBrokenParade(show, { now, scoreRng = Math.random }) {
  return prisma.$transaction(async tx => {
    const claim = await tx.show.updateMany({
      where: { id: show.id, status: 'open', showType: 'parade', closeDate: { lte: now } },
      data: { status: 'closed' },
    });
    if (claim.count !== 1) {
      return false;
    }
    const entries = await tx.showEntry.findMany({
      where: { showId: show.id },
      include: { horse: { select: scoringHorseSelect } },
      orderBy: { id: 'asc' },
    });
    const horseIds = entries.map(e => e.horseId);
    const assignments = horseIds.length
      ? await tx.riderAssignment.findMany({
          where: { horseId: { in: horseIds }, isActive: true },
          include: { rider: true },
        })
      : [];
    const assignmentByHorseId = new Map(assignments.map(a => [a.horseId, a]));
    const groomedDays = await turnoutDaysByHorse(tx, horseIds, show.closeDate);
    const owners = await runOwnersTx(tx, horseIds);
    const frozen = entries.map(entry => {
      // Equoria-ay5wq: tonight's owner and that player's clubs, read together. The owner is
      // saved with the horse, in place of the one read with the entries a moment earlier.
      const { runOwnerUserId, runOwnerClubIds } = owners.get(entry.horseId);
      return {
        horseId: entry.horseId,
        entrantUserId: entry.userId,
        runOwnerClubIds,
        feePaid: entry.feePaid,
        horse: asJson({ ...entry.horse, userId: runOwnerUserId }),
        assignment: assignmentByHorseId.has(entry.horseId)
          ? asJson(assignmentByHorseId.get(entry.horseId))
          : null,
        groomedDays: groomedDays.get(entry.horseId)?.size ?? 0,
        // Luck is rolled at the scheduled run and frozen here (design C-8, C-15), never re-rolled.
        luckPercent: rollLuckPercent(scoreRng),
        broken: brokenCoreInputs(entry.horse),
      };
    });
    await tx.show.update({
      where: { id: show.id },
      data: {
        stagedOrdering: {
          kind: paradeHoldKind,
          version: paradeScoreInputsVersion,
          heldAt: now.toISOString(),
          withdrawAfter: sameGameClockDaysLater(now, brokenDataRepairDays).toISOString(),
          entries: frozen,
        },
      },
    });
    const broken = frozen.filter(f => f.broken.length > 0);
    logger.error(
      `[paradeShowRun] Show ${show.id} held: broken core data for horse(s) ${broken
        .map(f => `${f.horseId} (${f.broken.join(', ')})`)
        .join(
          '; ',
        )}. Restore each from a saved record before ${sameGameClockDaysLater(now, brokenDataRepairDays).toISOString()}, or the horse is withdrawn.`,
    );
    return true;
  }, txOptions);
}

/**
 * Take the parts of a broken horse that its row now holds whole, from the saved record (the
 * row). A part still broken stays broken; nothing is invented.
 */
async function repairHeldEntries(tx, frozen) {
  const brokenIds = frozen.filter(f => f.broken.length > 0).map(f => f.horseId);
  if (brokenIds.length === 0) {
    return frozen;
  }
  const rows = await tx.horse.findMany({
    where: { id: { in: brokenIds } },
    select: { id: true, temperament: true, conformationScores: true, gaitScores: true },
  });
  const byId = new Map(rows.map(r => [r.id, r]));
  return frozen.map(f => {
    const row = byId.get(f.horseId);
    if (f.broken.length === 0 || !row) {
      return f;
    }
    const stillBroken = new Set(brokenCoreInputs(row));
    const restored = f.broken.filter(part => !stillBroken.has(part));
    if (restored.length === 0) {
      return f;
    }
    const horse = { ...f.horse };
    for (const part of restored) {
      horse[horseFieldOfPart[part]] = asJson(row[horseFieldOfPart[part]]);
    }
    return {
      ...f,
      horse,
      broken: f.broken.filter(part => stillBroken.has(part)),
      repaired: [...(f.repaired ?? []), ...restored],
    };
  });
}

/**
 * A later nightly run of a held Parade. Repairs what a saved record restores; holds again
 * while a horse is broken inside the 7 days; otherwise withdraws the still-broken horses
 * (fee back, no award, off the entry list) and stages the ordering of the others, scored
 * from the recorded run-night state, leaving the show 'executing' for the ordinary payout.
 *
 * @returns {Promise<{ status: 'skipped'|'held'|'ready', ordering?: Array<object> }>}
 */
export async function runHeldParade(showId, { now, scoreRng }) {
  return prisma.$transaction(async tx => {
    const peek = await tx.show.findUnique({ where: { id: showId } });
    const fastHold = peek?.status === 'closed' ? readParadeHold(peek.stagedOrdering) : null;
    if (!fastHold) {
      return { status: 'skipped' };
    }
    // Every User row this run may credit, before the show row, ascending (Equoria-ifnhc).
    await lockUserRowsTx(
      tx,
      [
        peek.createdByUserId,
        ...fastHold.entries.filter(f => f.broken.length > 0).map(f => f.entrantUserId),
      ].filter(Boolean),
    );
    const claim = await tx.show.updateMany({
      where: { id: showId, status: 'closed', showType: 'parade' },
      data: { status: 'executing' },
    });
    if (claim.count !== 1) {
      return { status: 'skipped' };
    }
    const show = await tx.show.findUnique({ where: { id: showId } });
    const hold = readParadeHold(show.stagedOrdering);
    if (!hold) {
      return { status: 'skipped' };
    }

    const entries = await repairHeldEntries(tx, hold.entries);
    const stillBroken = entries.filter(f => f.broken.length > 0);
    if (stillBroken.length > 0 && gameDayIndex(now) < gameDayIndex(new Date(hold.withdrawAfter))) {
      await tx.show.update({
        where: { id: showId },
        data: { status: 'closed', stagedOrdering: { ...hold, entries } },
      });
      return { status: 'held' };
    }

    const kept = entries.filter(f => f.broken.length === 0);
    if (stillBroken.length > 0) {
      logger.warn(
        `[paradeShowRun] Show ${showId}: horse(s) ${stillBroken.map(f => f.horseId).join(', ')} withdrawn; no saved record restored their data within ${brokenDataRepairDays} days`,
      );
    }
    const repairedByHorseId = new Map(
      kept.filter(f => f.repaired).map(f => [f.horseId, f.repaired]),
    );
    // Equoria-vc855, Equoria-ay5wq, Equoria-o9d15: the owner, that player's clubs and the time of
    // the run night, as the hold recorded them. A hold from before the clubs were saved has none.
    const runFactsByHorseId = new Map(
      kept.map(f => [
        f.horseId,
        {
          runOwnerUserId: f.horse.userId ?? null,
          runOwnerClubIds: f.runOwnerClubIds,
          ranAt: hold.heldAt,
        },
      ]),
    );
    const ordering = paradeOrderingFromInputs({
      show,
      entries: kept.map(f => ({ horseId: f.horseId, userId: f.entrantUserId, horse: f.horse })),
      assignmentByHorseId: new Map(
        kept.filter(f => f.assignment).map(f => [f.horseId, f.assignment]),
      ),
      groomedDaysByHorseId: new Map(kept.map(f => [f.horseId, f.groomedDays])),
      luckPercentByHorseId: new Map(kept.map(f => [f.horseId, f.luckPercent])),
      scoreRng,
      // The health the horse had on the run night (C-15), never the state read later.
      now: new Date(hold.heldAt),
    }).map(staged => ({
      ...staged,
      // These places are final, whoever is gone at the next run (Equoria-p23de, recordedRanking).
      recorded: true,
      ...runFactsByHorseId.get(staged.horseId),
      ...(repairedByHorseId.has(staged.horseId)
        ? {
            scoreInputs: { ...staged.scoreInputs, repaired: repairedByHorseId.get(staged.horseId) },
          }
        : {}),
    }));

    if (stillBroken.length > 0) {
      // A horse deleted during the hold can have no result row; its fee still goes back.
      const presentHorseIds = await lockPresentHorsesTx(
        tx,
        stillBroken.map(f => f.horseId),
      );
      const present = stillBroken.filter(f => presentHorseIds.has(f.horseId));
      await tx.competitionResult.createMany({
        data: present.map(f => ({
          horseId: f.horseId,
          showId,
          entrantUserId: f.entrantUserId,
          score: 0,
          placement: null,
          discipline: show.discipline,
          runDate: now,
          showName: show.name ?? `Show #${showId}`,
          prizeWon: null,
          horsePointsAwarded: 0,
          scoreInputs: { version: paradeScoreInputsVersion, withdrawn: true, broken: f.broken },
        })),
      });
      // The fee goes back to its owner from the show's held fees; the withdrawn entry leaves
      // the class, so the payout, the field and any replay see only the horses scored.
      for (const f of stillBroken) {
        const refunded = await refundWithdrawnEntryFeeInTx(tx, {
          showId,
          userId: f.entrantUserId,
          amount: f.feePaid,
        });
        if (refunded !== f.feePaid) {
          // As the owner's cancel does: nothing moves, and the Parade stays held.
          throw new Error(
            `Show ${showId}: the fee escrow could not cover the ${f.feePaid}-coin fee of withdrawn horse ${f.horseId}`,
          );
        }
      }
      await tx.showEntry.deleteMany({
        where: { showId, horseId: { in: stillBroken.map(f => f.horseId) } },
      });
    }
    await tx.show.update({
      where: { id: showId },
      data: { stagedOrdering: ordering, claimedAt: now },
    });
    return { status: 'ready', ordering };
  }, txOptions);
}

/**
 * A later nightly run of a held Parade (Equoria-h80q4, Q-DESK-482): repair from a saved
 * record, hold again, or withdraw the horses no record restores, then pay out the rest from
 * the ordering scored on the recorded run-night state. `settleClaimed` is the executor's
 * ordinary payout (passed in so this module never imports the executor).
 */
export async function settleHeldParade(show, { now, scoreRng, statGainRng }, settleClaimed) {
  const run = await runHeldParade(show.id, { now, scoreRng });
  if (run.status !== 'ready') {
    return { executed: false, failures: [] };
  }
  const claimed = await prisma.show.findUnique({
    where: { id: show.id },
    include: { entries: { include: { horse: { select: scoringHorseSelect } } } },
  });
  return settleClaimed(claimed, run.ordering, { now, scoreRng, statGainRng, recorded: true });
}
