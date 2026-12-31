/**
 * competitionResultRecord.mjs (Equoria-q4uem.10)
 *
 * The one owner of a CompetitionResult row's shape: what the nightly executor
 * writes, and what the results reads hand to players. Owner ruling R6 (Stacey,
 * 2026-10-15): every result records the Horse Points its placement awarded and
 * the post-show stat gain, so a horse's show history is read back from the
 * record, never recomputed from today's tables. R4: reads are scoped DTOs built
 * here, never raw rows. R7: a stat gain is shown to the horse's owner only.
 *
 * This module records what was awarded; it never decides an award. The award
 * table and the stat roll stay in competitionAwards.mjs.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import {
  getResultFieldSizes,
  isResultOfPlayer,
  readStatGain,
  resultsOfPlayer,
  statGainsObject,
} from '../../users/index.mjs';
import { paradeRibbon } from '../rules/competitionRewards.mjs';
import { conformationClasses } from '../rules/conformationClassRules.mjs';
import { getSettledShowIds } from '../shows/showSettlementRecovery.mjs';

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export { readStatGain };

/**
 * The ribbon and title points stored on a conformation result, or null. `ageClass` is the
 * name of the class it was placed in, never the stored key; a result from before there were
 * classes has none (Equoria-ywt9y.2).
 *
 * @param {unknown} raw - CompetitionResult.statGains.
 * @returns {{ ribbon: string, titlePoints: number, ageClass?: string } | null}
 */
export function readConformationAward(raw) {
  const value = statGainsObject(raw);
  if (
    !isPlainObject(value) ||
    typeof value.ribbon !== 'string' ||
    !Number.isInteger(value.titlePoints)
  ) {
    return null;
  }
  const ageClass = conformationClasses.find(c => c.key === value.ageClass)?.name;
  return {
    ribbon: value.ribbon,
    titlePoints: value.titlePoints,
    ...(ageClass ? { ageClass } : {}),
  };
}

/**
 * The ribbon a Parade result won, from its recorded place (design P-18, P-20;
 * Equoria-k1p62.10), or null when it has no place. A Parade writes nothing to
 * `statGains` (P-16a), so its ribbon is read from the place, never stored.
 *
 * @param {unknown} placement - CompetitionResult.placement.
 * @returns {{ ribbon: string } | null}
 */
export function readParadeAward(placement) {
  const ribbon = paradeRibbon(toPlacement(placement));
  return ribbon ? { ribbon } : null;
}

/**
 * What a result recorded: a conformation result carries a ribbon award stored in
 * `statGains`, every other result a stat gain. A Parade result (and only a
 * Parade's) also carries `paradeAward`, its ribbon by place. Every results read
 * projects through this one function so they cannot drift apart.
 *
 * @param {string} discipline - CompetitionResult.discipline.
 * @param {unknown} statGains - CompetitionResult.statGains.
 * @param {{ showType?: string, placement?: unknown }} [show] - The show's type and the
 *   result's place (null when the show has not run).
 * @returns {{ statGain: { stat: string, gain: number } | null,
 *   conformationAward: { ribbon: string, titlePoints: number, ageClass?: string } | null,
 *   paradeAward?: { ribbon: string } | null }}
 */
export function readRecordedAwards(discipline, statGains, { showType, placement } = {}) {
  const isConformation = discipline === 'conformation';
  return {
    statGain: isConformation ? null : readStatGain(statGains),
    conformationAward: isConformation ? readConformationAward(statGains) : null,
    ...(showType === 'parade' ? { paradeAward: readParadeAward(placement) } : {}),
  };
}

const toNumberOrNull = value => (value === null || value === undefined ? null : Number(value));
const toIsoOrNull = value => (value ? new Date(value).toISOString() : null);

function toPlacement(raw) {
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Project one result row (scoped select, below) for a viewer.
 *
 * Two viewer flags, because a sold horse's result has two players
 * (Equoria-j52zs): `isViewerEntry` says the viewer entered the horse, so the
 * result and its prize are hers (owner ruling q256; the row highlight and the
 * prize card follow it), and `isViewerHorse` says she owns the horse now, so
 * she sees its stat gain (R7). A result with no recorded entrant is the horse
 * owner's entry (owner ruling Q-DESK-537 A, Equoria-rzuz7; the shared rule
 * `isResultOfPlayer`), though `ownerName` still names no one.
 *
 * @param {object} row - CompetitionResult with `entrantUserId`, `horse: { name, userId }` and `entrant: { username } | null`.
 * @param {string} viewerId - The authenticated player's id.
 * @returns {object} The player-facing result.
 */
export function toResultView(row, viewerId) {
  const isViewerEntry = isResultOfPlayer(row, viewerId);
  const isViewerHorse = Boolean(viewerId) && row.horse?.userId === viewerId;
  const { statGain, ...recordedAwards } = readRecordedAwards(row.discipline, row.statGains, {
    showType: row.show?.showType,
    placement: row.placement,
  });
  return {
    resultId: row.id,
    horseId: row.horseId,
    horseName: row.horse?.name ?? null,
    // Equoria-6p8ql (owner ruling q256): name the player who entered the horse,
    // never the current owner after a sale; show none when entrantUserId is absent.
    ownerName: row.entrant?.username ?? null,
    isViewerEntry,
    isViewerHorse,
    placement: toPlacement(row.placement),
    score: Number(row.score),
    prizeWon: toNumberOrNull(row.prizeWon),
    runDate: toIsoOrNull(row.runDate),
    horsePointsAwarded: row.horsePointsAwarded ?? null,
    statGain: isViewerHorse ? statGain : null,
    // conformationAward, and paradeAward on a Parade result.
    ...recordedAwards,
  };
}

/** Youngest class first; a result with no class after them. */
function classOrder({ conformationAward }) {
  const i = conformationClasses.findIndex(c => c.name === conformationAward?.ageClass);
  return i === -1 ? conformationClasses.length : i;
}

/** By class, then placement ascending (unplaced last), then score descending. */
function byClassThenPlacement(a, b) {
  const classes = classOrder(a) - classOrder(b);
  if (classes !== 0) {
    return classes;
  }
  const pa = a.placement ?? Number.POSITIVE_INFINITY;
  const pb = b.placement ?? Number.POSITIVE_INFINITY;
  return pa === pb ? b.score - a.score : pa - pb;
}

const resultSelect = {
  id: true,
  horseId: true,
  placement: true,
  score: true,
  prizeWon: true,
  runDate: true,
  discipline: true,
  statGains: true,
  horsePointsAwarded: true,
  entrantUserId: true,
  horse: { select: { name: true, userId: true } },
  entrant: { select: { username: true } },
  // A Parade result reads its ribbon from its place (P-18).
  show: { select: { showType: true } },
};

/**
 * The most results one show's list returns (Equoria-cmw85.12, moved here by
 * Equoria-0aej5): the top of the field by placement. A show can have any number
 * of entrants; no player needs more than this in one view. The cut is made by placement
 * before the classes are put in order, so every class of a Conformation Show keeps its
 * best places (Equoria-ywt9y.2).
 */
export const showResultsLimit = 100;

/**
 * The top of the field, or of every class: placement ascending (unplaced last), score
 * descending, id breaking ties so the cut is stable.
 */
const topOfField = [
  { placement: { sort: 'asc', nulls: 'last' } },
  { score: 'desc' },
  { id: 'asc' },
];

/**
 * The viewer's own results in a show that its list (`listed`) leaves out, at most
 * `showResultsLimit` of them, and how many there are (Equoria-hzq6b). Whose a result is
 * follows `resultsOfPlayer`: the player who entered the horse.
 */
async function getOtherResultsOfViewer(showId, viewerId, listed) {
  if (listed.length < showResultsLimit) {
    return { results: [], total: 0 };
  }
  const where = {
    ...resultsOfPlayer(viewerId),
    showId,
    id: { notIn: listed.map(row => row.id) },
  };
  const [rows, total] = await Promise.all([
    prisma.competitionResult.findMany({
      where,
      select: resultSelect,
      orderBy: topOfField,
      take: showResultsLimit,
    }),
    prisma.competitionResult.count({ where }),
  ]);
  return {
    results: rows.map(row => toResultView(row, viewerId)).sort(byClassThenPlacement),
    total,
  };
}

const showSelect = {
  id: true,
  name: true,
  discipline: true,
  showType: true,
  status: true,
  runDate: true,
  executedAt: true,
  prize: true,
};

/**
 * The results of one show for one viewer: GET /competition/show/:showId/results.
 * A show that does not exist answers with `show: null` and no results (the
 * route's long-standing 200 + [] contract).
 *
 * The results stay hidden from everyone until every placing is paid, then show all
 * together (owner ruling Q-DESK-1053 A, Equoria-54vp8). Until then a show that is running
 * or only partly paid answers as a closed show with no results yet. The settled check
 * comes first: a settled show stays settled, so the rows read after it are complete.
 *
 * A settled show also says how many horses were placed in it (`totalEntries`; `count` is the
 * length of the list) and gives the viewer's own results outside the list
 * (`yourOtherResults`, Equoria-hzq6b). Any other answer carries neither.
 *
 * @param {number} showId
 * @param {string} viewerId - req.user.id; never taken from the client.
 * @returns {Promise<{ success: true, showId: number, count: number, show: object|null, results: object[],
 *   totalEntries?: number, yourOtherResults?: { results: object[], total: number } }>}
 */
export async function getShowResultsView(showId, viewerId) {
  const settled = (await getSettledShowIds([showId])).includes(showId);
  const [show, rows] = await Promise.all([
    prisma.show.findUnique({ where: { id: showId }, select: showSelect }),
    settled
      ? prisma.competitionResult.findMany({
          where: { showId },
          select: resultSelect,
          orderBy: topOfField,
          take: showResultsLimit,
        })
      : [],
  ]);
  const [fieldSizes, yourOtherResults] = settled
    ? await Promise.all([
        getResultFieldSizes([showId]),
        getOtherResultsOfViewer(showId, viewerId, rows),
      ])
    : [];
  const isSettling = !settled && ['executing', 'completed'].includes(show?.status);
  const results = rows.map(row => toResultView(row, viewerId)).sort(byClassThenPlacement);
  return {
    success: true,
    showId,
    results,
    count: results.length,
    ...(settled ? { totalEntries: fieldSizes.ofShow(showId), yourOtherResults } : {}),
    // A cancelled show answers as if it did not exist (Equoria-mm47a, P-25m).
    show:
      show && show.status !== 'cancelled'
        ? {
            id: show.id,
            name: show.name,
            discipline: show.discipline,
            showType: show.showType,
            ...toPlayerShowStatus(isSettling ? 'closed' : show.status),
            scheduledRunDate: toIsoOrNull(show.runDate),
            executedAt: settled ? toIsoOrNull(show.executedAt) : null,
            prize: show.prize,
          }
        : null,
  };
}

const horseShowSelect = {
  id: true,
  name: true,
  discipline: true,
  showType: true,
  status: true,
  runDate: true,
};

/**
 * What a player is told about a show the reaper quarantined after three failed
 * executions (owner ruling q30, Equoria-c7mx0.1): its results are delayed. The
 * stored word never reaches a player; the label is authored text.
 */
export const resultsDelayedStatus = 'resultsDelayed';
export const resultsDelayedLabel = 'Results delayed';

/**
 * The player-facing status of a show: `quarantined` reads as resultsDelayed
 * (with its label); every other status passes through untouched.
 *
 * @param {string} status - Show.status
 * @returns {{ status: string, statusLabel?: string }}
 */
export function toPlayerShowStatus(status) {
  return status === 'quarantined'
    ? { status: resultsDelayedStatus, statusLabel: resultsDelayedLabel }
    : { status };
}

/** Where a show stands for one horse: the result row decides "completed". */
function horseShowStatus(show, result) {
  if (result || show.status === 'completed') {
    return 'completed';
  }
  if (show.status === 'quarantined') {
    return resultsDelayedStatus;
  }
  return show.status === 'executing' ? 'running' : 'upcoming';
}

/**
 * One row of a horse's show list (owner ruling R7). `show` comes from the
 * entry or, for a result with no entry row left, from the result itself.
 *
 * @param {object} show - Show (horseShowSelect).
 * @param {object|null} result - The horse's CompetitionResult for that show.
 * @returns {object}
 */
export function toHorseShowRow(show, result) {
  return {
    showId: show.id,
    showName: show.name ?? result?.showName ?? null,
    competitionType: { showType: show.showType, discipline: show.discipline },
    status: horseShowStatus(show, result),
    ...(!result && show.status === 'quarantined' ? { statusLabel: resultsDelayedLabel } : {}),
    date: toIsoOrNull(result?.runDate ?? show.runDate),
    placement: result ? toPlacement(result.placement) : null,
    horsePointsAwarded: result?.horsePointsAwarded ?? null,
    winnings: result ? toNumberOrNull(result.prizeWon) : null,
    ...(result
      ? readRecordedAwards(result.discipline, result.statGains, {
          showType: show.showType,
          placement: result.placement,
        })
      : readRecordedAwards(null, null, { showType: show.showType, placement: null })),
  };
}

/**
 * Every show a horse was entered in, run and unrun, newest first (owner ruling
 * R7). The caller must already have proved the viewer owns the horse: the rows
 * include the stat gain, which is the owner's to see.
 *
 * Entries and results are read with narrow selects and merged in memory (a
 * horse's lifetime of shows is small), then paged.
 *
 * A show that still holds its staged ordering has placements left to pay
 * (Equoria-54vp8). It is listed without its result, as running (or as results
 * delayed while it is held for staff), until the last one is paid. The horse's
 * own owner is the exception: this horse's result was paid and announced to them
 * when it was written, so their list carries it at once. The reads share one
 * snapshot, so a show that settles between them is not half seen.
 *
 * @param {number} horseId
 * @param {{ skip: number, take: number }} page
 * @param {{ includeUnsettled?: boolean, client?: object }} [options] includeUnsettled:
 *   true only when the caller has proved the viewer owns the horse; client: a Prisma client
 * @returns {Promise<{ rows: object[], total: number }>}
 */
export async function getHorseShowResults(
  horseId,
  { skip, take },
  { includeUnsettled = false, client = prisma } = {},
) {
  const { entries, results, settlingIds } = await client.$transaction(
    async tx => {
      const entries = await tx.showEntry.findMany({
        where: { horseId },
        select: { show: { select: horseShowSelect } },
      });
      const results = await tx.competitionResult.findMany({
        where: { horseId },
        select: {
          showId: true,
          showName: true,
          placement: true,
          discipline: true,
          runDate: true,
          prizeWon: true,
          statGains: true,
          horsePointsAwarded: true,
          show: { select: horseShowSelect },
        },
      });
      const showIds = [...entries.map(e => e.show.id), ...results.map(r => r.showId)];
      const settling = await tx.show.findMany({
        where: { id: { in: [...new Set(showIds)] }, stagedOrdering: { not: Prisma.DbNull } },
        select: { id: true },
      });
      return { entries, results, settlingIds: new Set(settling.map(s => s.id)) };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );

  const resultByShow = new Map(
    results.filter(r => includeUnsettled || !settlingIds.has(r.showId)).map(r => [r.showId, r]),
  );
  const showsById = new Map(entries.map(e => [e.show.id, e.show]));
  for (const r of results) {
    if (!showsById.has(r.showId)) {
      showsById.set(r.showId, r.show);
    }
  }

  const rows = [...showsById.values()]
    // A show the owner cancelled disappears from the list (Equoria-mm47a, P-25m).
    .filter(show => show.status !== 'cancelled' || resultByShow.has(show.id))
    .map(show =>
      settlingIds.has(show.id) && show.status === 'completed' && !resultByShow.has(show.id)
        ? toHorseShowRow({ ...show, status: 'executing' }, null)
        : toHorseShowRow(show, resultByShow.get(show.id) ?? null),
    )
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.showId - a.showId);
  return { rows: rows.slice(skip, skip + take), total: rows.length };
}

/**
 * The competitionResult.create data for one replayed ridden placement.
 * `create` stays the first write of the per-entry transaction, so the
 * @@unique([showId, horseId]) constraint remains the idempotency token.
 *
 * @param {object} input
 * @param {{ id: number, name: string, discipline: string }} input.show
 * @param {{ horseId: number, score: number, placement: number }} input.staged
 * @param {number} input.prize - Prize paid for this placement.
 * @param {Date} input.now - Settlement time (the result's run date).
 * @returns {object} Prisma create data.
 */
export function buildRiddenResultRow({ show, staged, prize, now }) {
  return {
    score: staged.score,
    placement: staged.placement,
    discipline: show.discipline,
    runDate: now,
    showName: show.name,
    prizeWon: prize,
    horseId: staged.horseId,
    showId: show.id,
    // Equoria-r9q06 (owner ruling q256): the player who entered keeps the result.
    entrantUserId: staged.userId,
    // Staff-only audit record (Equoria-4q02c); absent on orderings staged before it.
    ...(isPlainObject(staged.scoreInputs) ? { scoreInputs: staged.scoreInputs } : {}),
  };
}

/**
 * Record what a placement awarded on its (already created) result row, inside
 * the same per-entry transaction as the award itself.
 *
 * - `horsePointsAwarded` is the Horse Points the award table paid.
 * - `statGains` is written only when a stat really rose (`statGainApplied`).
 *   A roll that hit today's 100 ceiling raised nothing, so nothing is recorded
 *   and the column keeps its NULL default.
 *
 * @param {object} db - The per-entry `$transaction` client.
 * @param {{ showId: number, horseId: number }} key - The result row.
 * @param {{ awards: { horseXp: number }, statGain: { stat: string, gain: number } | null,
 *   statGainApplied: boolean }} progression - awardPlacementProgression's return value.
 * @returns {Promise<void>}
 */
export async function recordProgressionOnResult(db, { showId, horseId }, progression) {
  const { awards, statGain, statGainApplied } = progression;
  await db.competitionResult.update({
    where: { showIdHorseId: { showId, horseId } },
    data: {
      horsePointsAwarded: awards.horseXp,
      ...(statGainApplied && statGain
        ? { statGains: { stat: statGain.stat, gain: statGain.gain } }
        : {}),
    },
  });
}
