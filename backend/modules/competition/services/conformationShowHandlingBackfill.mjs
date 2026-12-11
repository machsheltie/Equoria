/**
 * conformationShowHandlingBackfill.mjs (Equoria-car5d.6)
 *
 * Gives every queued Conformation Show entry that has not recorded its Show
 * Handling the approved value, before Groom.showHandlingSkill's column is dropped
 * (owner ruling 2026-12-04, Q-G6-FINAL: "backfill queued entries from live
 * groom/profile with 17.5 neutral fallback").
 *
 * An entry made before Equoria-k1p62.9 carries an old-format snapshot ({ id, name,
 * showHandlingSkill, personality }) or none at all. Each one gets the snapshot a new
 * entry takes (conformationGroomSnapshot): the groom that presents it, as settlement
 * resolves it (the entry's groom, else the groom its snapshot names, else, for an
 * entry from before entries recorded their groom, the horse's active groom), and the
 * Show Handling from that groom's live growth items, hidden and revealed alike, or
 * the neutral 17.5 when the groom has no profile (liveShowHandling: the one rule the
 * settlement fallback uses too; nothing is drawn).
 *
 * Left unchanged: an entry that already recorded its Show Handling, every entry of a
 * show that is completed, held (its inputs are already frozen) or executing, and an
 * entry with no groom to resolve (settlement refuses that show as before; a snapshot
 * without a groom would hide it from the active-groom fallback). No fee, result,
 * luck roll or growth profile is touched.
 *
 * Idempotent: a second run finds nothing to change. One transaction per show, which
 * first locks the show row (FOR NO KEY UPDATE, the lock settlement's claim takes) and
 * re-reads its status, so a show settled meanwhile is skipped.
 */

import { liveShowHandling, snapshotShowHandling } from './conformationShowInputs.mjs';
import { groomFromSnapshot } from './conformationShowRun.mjs';
import { conformationGroomSnapshot } from './conformationShowService.mjs';
import { activeGroomsForLegacyEntries, handlerSelect } from './conformationShowSettlement.mjs';

/** Shows whose entries are still waiting for their first scoring run. */
export const queuedShowStatuses = Object.freeze(['open', 'quarantined']);

const horseSelect = Object.freeze({
  id: true,
  temperament: true,
  breedId: true,
  epigeneticModifiers: true,
});

async function backfillShowTx(tx, showId, { dryRun }) {
  const counts = { updated: 0, alreadyRecorded: 0, noGroom: 0, neutral: 0 };
  const locked = await tx.$queryRaw`
    SELECT "status"::text AS "status" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
  if (locked.length !== 1 || !queuedShowStatuses.includes(locked[0].status)) {
    return { ...counts, skippedShow: true };
  }
  const entries = await tx.showEntry.findMany({
    where: { showId },
    select: {
      id: true,
      groomSnapshot: true,
      horse: { select: horseSelect },
      groom: { select: handlerSelect },
    },
    orderBy: { id: 'asc' },
  });
  const pending = entries.filter(entry => !snapshotShowHandling(entry.groomSnapshot));
  counts.alreadyRecorded = entries.length - pending.length;
  if (pending.length === 0) {
    return counts;
  }
  const activeGroomByHorseId = await activeGroomsForLegacyEntries(tx, pending);
  const resolved = pending.map(entry => ({
    entry,
    groom:
      entry.groom ??
      groomFromSnapshot(entry.groomSnapshot) ??
      activeGroomByHorseId.get(entry.horse.id) ??
      null,
  }));
  const groomIds = [...new Set(resolved.map(r => r.groom?.id).filter(Number.isInteger))];
  const profiles = groomIds.length
    ? await tx.groomGrowthProfile.findMany({
        where: { groomId: { in: groomIds } },
        select: { groomId: true, items: true },
      })
    : [];
  const itemsByGroomId = new Map(profiles.map(p => [p.groomId, p.items]));

  for (const { entry, groom } of resolved) {
    if (!groom) {
      counts.noGroom += 1;
      continue;
    }
    const { showHandling, source } = liveShowHandling(itemsByGroomId.get(groom.id), entry.horse);
    if (source === 'neutral') {
      counts.neutral += 1;
    }
    counts.updated += 1;
    if (!dryRun) {
      await tx.showEntry.update({
        where: { id: entry.id },
        data: { groomSnapshot: conformationGroomSnapshot(groom, showHandling) },
      });
    }
  }
  return counts;
}

/**
 * Backfill the Show Handling of every queued Conformation entry that lacks one.
 *
 * @param {object} db - a Prisma client
 * @param {{ showIds?: number[]|null, dryRun?: boolean }} [options] - limit to these
 *   shows; report without writing
 * @returns {Promise<{ shows: number, updated: number, alreadyRecorded: number,
 *   noGroom: number, neutral: number }>}
 */
export async function backfillQueuedConformationShowHandling(
  db,
  { showIds = null, dryRun = false } = {},
) {
  const shows = await db.show.findMany({
    where: {
      showType: 'conformation',
      status: { in: [...queuedShowStatuses] },
      ...(showIds ? { id: { in: showIds } } : {}),
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const summary = { shows: 0, updated: 0, alreadyRecorded: 0, noGroom: 0, neutral: 0 };
  for (const { id } of shows) {
    const counts = await db.$transaction(tx => backfillShowTx(tx, id, { dryRun }), {
      timeout: 30000,
    });
    if (counts.skippedShow) {
      continue;
    }
    summary.shows += 1;
    for (const key of ['updated', 'alreadyRecorded', 'noGroom', 'neutral']) {
      summary[key] += counts[key];
    }
  }
  return summary;
}
