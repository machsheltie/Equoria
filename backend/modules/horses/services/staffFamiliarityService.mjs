/**
 * Horse–staff familiarity persistence (Equoria-40uae; owner rulings 2026-12-02
 * and Q-DESK-445, 2026-12-07). The rules are in staffFamiliarityRules.mjs; this
 * file reads and writes the pair stores:
 *   - groom: the one canonical groom–horse pair, groom_horse_synergies
 *     (GroomHorseSynergy, Equoria-car5d.3). Its synergyScore is the familiarity
 *     and its sessionsTogether the days the pair has gained. There is no second
 *     groom pair table or meter.
 *   - rider: horse_rider_relationships; trainer: horse_trainer_relationships.
 *
 * Who calls what:
 *   - openStaffFamiliarityTx: every path that assigns a rider or trainer to a
 *     horse, inside its own transaction. A new pair gets its starting score; a
 *     returning pair keeps its row and score (no start bonus again). A groom pair
 *     is opened by its first "groom horse" press instead (as the canonical pair
 *     always was), with the same starting-score rule.
 *   - accrueStaffFamiliarityTx: one day's gain for one pair, at most once per Eastern
 *     game day and only while the person is actively assigned.
 *       grooms: inside the player's daily "groom horse" press (groomCareService),
 *         as that press's one pair write. Grooms never work on their own (owner
 *         ruling 2026-10-20), so a groom pair grows on the days the player grooms,
 *         never by a job. For a foal the press is the day's enrichment (the groom
 *         does one of the activities the foal care schedule offers), and the press
 *         says so with foalEnrichment, which Playful reads (Equoria-rqyh2). The
 *         accrual checks that claim against the day's stored interaction and the
 *         schedule itself (Equoria-40uae.4).
 *       riders and trainers: accrueAssignedStaffFamiliarity, the nightly job
 *         (services/jobs/dailyStaffFamiliarityJob.mjs). It does not touch training.
 *   - getHorseStaffFamiliarity: the owner's read for the horse page.
 *
 * Never writes Horse.bondScore (the horse's global bond, which the press keeps
 * for the foal and badge rules) or anything else on the horse: familiarity is
 * the pair's own store.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { gameDayIndex } from '../../../utils/gameTime.mjs';
import { isFoalByBirthDate } from './foalAgeUtils.mjs';
import { foalEnrichmentDoneTx } from './foalCarePort.mjs';
import {
  activeTraitSet,
  dailyFamiliarityGain,
  familiarityRules,
  staffFamiliarityKinds,
  startingFamiliarityScore,
} from './staffFamiliarityRules.mjs';

/**
 * Where each kind's pair lives. `fields` names the store's columns for the
 * familiarity score, the days gained, and when the pair began; `startingScore`
 * is null where the store keeps no starting score (the groom pair keeps none).
 */
const tables = Object.freeze({
  groom: Object.freeze({
    relation: 'groomHorseSynergy',
    staffKey: 'groomId',
    staffModel: 'groom',
    assignment: 'groomAssignment',
    assignmentHorseKey: 'foalId',
    pairKey: 'groomIdHorseId',
    fields: Object.freeze({
      score: 'synergyScore',
      days: 'sessionsTogether',
      firstAssignedAt: 'createdAt',
      startingScore: null,
    }),
    // The canonical pair has always dated its last grooming here.
    claimStamp: now => ({ lastAssignedAt: now }),
  }),
  rider: Object.freeze({
    relation: 'horseRiderRelationship',
    staffKey: 'riderId',
    staffModel: 'rider',
    assignment: 'riderAssignment',
    assignmentHorseKey: 'horseId',
    pairKey: 'horseRiderPair',
    fields: Object.freeze({
      score: 'score',
      days: 'activeAssignmentDays',
      firstAssignedAt: 'firstAssignedAt',
      startingScore: 'startingScore',
    }),
    claimStamp: () => ({}),
  }),
  trainer: Object.freeze({
    relation: 'horseTrainerRelationship',
    staffKey: 'trainerId',
    staffModel: 'trainer',
    assignment: 'trainerAssignment',
    assignmentHorseKey: 'horseId',
    pairKey: 'horseTrainerPair',
    fields: Object.freeze({
      score: 'score',
      days: 'activeAssignmentDays',
      firstAssignedAt: 'firstAssignedAt',
      startingScore: 'startingScore',
    }),
    claimStamp: () => ({}),
  }),
});

function tableFor(kind) {
  if (!Object.prototype.hasOwnProperty.call(tables, kind)) {
    throw new TypeError(`Unknown staff kind for familiarity: ${String(kind)}`);
  }
  return tables[kind];
}

function pairWhere(table, horseId, staffId) {
  return { [table.pairKey]: { horseId, [table.staffKey]: staffId } };
}

/** A stored score inside 0..100 (the database check keeps every pair there; the clamp guards the arithmetic). */
const boundedScore = value =>
  Math.min(familiarityRules.scoreMax, Math.max(familiarityRules.scoreMin, Number(value) || 0));

/** One stored pair row in the shape this module works with, whichever store it is from. */
function pairView(table, row) {
  return {
    id: row.id,
    score: boundedScore(row[table.fields.score]),
    days: row[table.fields.days],
    firstAssignedAt: row[table.fields.firstAssignedAt],
    lastAssignedAt: row.lastAssignedAt,
    lastAccruedGameDay: row.lastAccruedGameDay,
    lastDailyGain: row.lastDailyGain,
    lastDailyBreakdown: row.lastDailyBreakdown,
  };
}

async function readHorse(db, horseId) {
  return db.horse.findUnique({
    where: { id: horseId },
    select: {
      id: true,
      userId: true,
      temperament: true,
      epigeneticModifiers: true,
      dateOfBirth: true,
    },
  });
}

/** The best score among the horse's OTHER rider pairs, or null when there are none. */
async function bestPriorRiderScore(db, horseId, riderId) {
  const result = await db.horseRiderRelationship.aggregate({
    where: { horseId, riderId: { not: riderId } },
    _max: { score: true },
  });
  return result._max.score ?? null;
}

/**
 * Record that `staffId` is (again) assigned to the horse. Run inside the
 * assigning transaction, after the assignment row is written (for a groom, by the
 * first "groom horse" press of the pair).
 *
 * A genuinely new pair is created at its starting score (0, 5 for People Trusting,
 * 10 for an Adaptable horse's new rider after a prior rider pair reached 80). An
 * existing pair only gets its lastAssignedAt moved: the score, the day count and
 * any starting score are kept, and no start bonus is applied again.
 *
 * @param {object} tx - a Prisma transaction client
 * @param {{kind:'groom'|'rider'|'trainer', horseId:number, staffId:number, now?:Date}} input
 * @returns {Promise<object>} the stored pair row
 */
export async function openStaffFamiliarityTx(tx, { kind, horseId, staffId, now = new Date() }) {
  const table = tableFor(kind);
  const where = pairWhere(table, horseId, staffId);
  const existing = await tx[table.relation].findUnique({ where });
  if (existing) {
    return tx[table.relation].update({ where, data: { lastAssignedAt: now } });
  }
  const horse = await readHorse(tx, horseId);
  const start = startingFamiliarityScore({
    kind,
    activeTraits: activeTraitSet(horse?.epigeneticModifiers),
    bestPriorRiderScore: kind === 'rider' ? await bestPriorRiderScore(tx, horseId, staffId) : null,
  });
  const data = {
    horseId,
    [table.staffKey]: staffId,
    [table.fields.score]: start,
    lastAssignedAt: now,
  };
  if (table.fields.startingScore) {
    data[table.fields.startingScore] = start;
  }
  if (table.fields.firstAssignedAt !== 'createdAt') {
    data[table.fields.firstAssignedAt] = now;
  }
  // ON CONFLICT DO NOTHING: a concurrent first assignment of the same pair keeps
  // the row it wrote, and this call reads it back instead of failing.
  await tx[table.relation].createMany({ data: [data], skipDuplicates: true });
  return tx[table.relation].findUnique({ where });
}

/**
 * The day's gain as the 0..100 score can take it. At the ceiling (or floor) the
 * score moves by less than the rules' gain, so the recorded gain and the breakdown
 * both say so: the lines always add up to what the score actually did.
 */
function boundedDay(score, { gain, breakdown }) {
  const next = boundedScore(score + gain);
  const applied = next - score;
  if (applied === gain) {
    return { gain, breakdown };
  }
  return {
    gain: applied,
    breakdown: [
      ...breakdown,
      { key: 'dailyLimit', label: 'Top of the scale', points: applied - gain },
    ],
  };
}

/** Whether a foal enrichment would change this pair's day at all (today only Playful does). */
function enrichmentChangesDay(ruleInput) {
  const withEnrichment = dailyFamiliarityGain({ ...ruleInput, foalEnrichment: true });
  const without = dailyFamiliarityGain({ ...ruleInput, foalEnrichment: false });
  return (
    withEnrichment.gain !== without.gain ||
    JSON.stringify(withEnrichment.breakdown) !== JSON.stringify(without.breakdown)
  );
}

/**
 * One day's familiarity for one pair, at most once per Eastern game day and only
 * while the person is actively assigned to the horse. Idempotent: a second call on
 * the same game day changes nothing. The claim is a guarded update (the row must
 * still show the day count and last accrual it was computed from), so two callers
 * in flight accrue once. The claim is the pair's only write and its last step.
 *
 * A pair with no row yet (a groom before the first grooming together, or an
 * assignment that predates familiarity) is opened here, dated from the assignment.
 *
 * foalEnrichment (groom only): the caller's claim that this day the assigned groom did
 * one of the foal care schedule's activities with the horse, in the same transaction
 * (the "groom horse" press for a foal). The claim is never taken on trust: it counts
 * only while the horse is under 3 on the game clock at `now` and, whenever it would
 * change the day (Playful, Equoria-rqyh2), only if this groom's interaction that game
 * day is an activity the foal care schedule offers the horse that day
 * (foalEnrichmentDoneTx, Equoria-40uae.4). The day is still accrued once, so the bonus
 * can come at most once a day per pair.
 *
 * @param {object} tx - a Prisma transaction client
 * @param {{kind:'groom'|'rider'|'trainer', horseId:number, staffId:number, now?:Date,
 *   foalEnrichment?:boolean}} input
 * @returns {Promise<{accrued:boolean, reason?:string, gain?:number, score?:number,
 *   activeAssignmentDays?:number, breakdown?:object[]}>}
 * @throws {Error} when an enrichment claim would change the day (an active Playful foal)
 *   and the app never registered the foal care schedule (foalCarePort.mjs, Equoria-masgo)
 */
export async function accrueStaffFamiliarityTx(
  tx,
  { kind, horseId, staffId, now = new Date(), foalEnrichment = false },
) {
  const table = tableFor(kind);
  const assignment = await tx[table.assignment].findFirst({
    where: { [table.assignmentHorseKey]: horseId, [table.staffKey]: staffId, isActive: true },
    orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    select: { startDate: true },
  });
  if (!assignment) {
    return { accrued: false, reason: 'notAssigned' };
  }
  const where = pairWhere(table, horseId, staffId);
  const stored =
    (await tx[table.relation].findUnique({ where })) ??
    (await openStaffFamiliarityTx(tx, {
      kind,
      horseId,
      staffId,
      now: assignment.startDate ?? now,
    }));
  const row = pairView(table, stored);

  const today = gameDayIndex(now);
  if (row.lastAccruedGameDay !== null && row.lastAccruedGameDay >= today) {
    return { accrued: false, reason: 'alreadyAccruedToday' };
  }

  const [horse, staff] = await Promise.all([
    readHorse(tx, horseId),
    tx[table.staffModel].findUnique({ where: { id: staffId }, select: { personality: true } }),
  ]);
  const ruleInput = {
    kind,
    staffPersonality: staff?.personality ?? null,
    horseTemperament: horse?.temperament ?? null,
    activeTraits: activeTraitSet(horse?.epigeneticModifiers),
    dayNumber: row.days + 1,
  };
  const enrichmentClaimed =
    kind === 'groom' &&
    foalEnrichment === true &&
    isFoalByBirthDate(horse?.dateOfBirth ?? null, now);
  const { gain, breakdown } = boundedDay(
    row.score,
    dailyFamiliarityGain({
      ...ruleInput,
      // True only once verified. Where an enrichment would not change the day, false
      // gives the same day, so the check (and the schedule port) is not needed there.
      foalEnrichment:
        enrichmentClaimed &&
        enrichmentChangesDay(ruleInput) &&
        (await foalEnrichmentDoneTx(tx, {
          horseId,
          groomId: staffId,
          dateOfBirth: horse.dateOfBirth,
          now,
        })),
    }),
  );
  const score = row.score + gain;
  const activeAssignmentDays = row.days + 1;

  const claimed = await tx[table.relation].updateMany({
    where: {
      id: row.id,
      [table.fields.days]: row.days,
      OR: [{ lastAccruedGameDay: null }, { lastAccruedGameDay: { lt: today } }],
    },
    data: {
      [table.fields.score]: score,
      [table.fields.days]: activeAssignmentDays,
      lastAccruedGameDay: today,
      lastDailyGain: gain,
      lastDailyBreakdown: breakdown,
      ...table.claimStamp(now),
    },
  });
  if (claimed.count !== 1) {
    return { accrued: false, reason: 'alreadyAccruedToday' };
  }
  return { accrued: true, gain, score, activeAssignmentDays, breakdown };
}

/** The rider and trainer pairs the nightly job accrues: active, on the owner's staff. */
async function assignedPairs(kind) {
  const table = tableFor(kind);
  const rows = await prisma[table.assignment].findMany({
    where: { isActive: true, [table.staffModel]: { retired: false } },
    select: {
      [table.assignmentHorseKey]: true,
      [table.staffKey]: true,
      horse: { select: { userId: true } },
      [table.staffModel]: { select: { userId: true } },
    },
    orderBy: { id: 'asc' },
  });
  const seen = new Set();
  const pairs = [];
  for (const row of rows) {
    const horseId = row[table.assignmentHorseKey];
    const staffId = row[table.staffKey];
    const ownerId = row.horse?.userId ?? null;
    const key = `${horseId}:${staffId}`;
    if (ownerId && row[table.staffModel]?.userId === ownerId && !seen.has(key)) {
      seen.add(key);
      pairs.push({ horseId, staffId });
    }
  }
  return pairs;
}

/**
 * The nightly accrual for riders and trainers: every active pair on the horse
 * owner's staff gains its day once, each pair in its own transaction. A re-run on
 * the same game day accrues nothing. Grooms are not here: a groom pair grows only
 * when the player grooms (groomCareService.groomHorse).
 *
 * Each kind is isolated from the other: if reading one kind's assigned pairs
 * fails (a pool timeout, a dropped connection), the other kind still gains its
 * day. Once both kinds have run, a kind whose pairs could not be read fails the
 * pass: it throws an error naming that kind, so the cron run log and the
 * cron-health page say 'error' for the night (as incrementWeeklyCareerWeeks
 * does, Equoria-puj1e.5). The other kind's pairs are already committed, each in
 * its own transaction, so the throw undoes nothing.
 *
 * @param {{now?:Date}} [options]
 * @returns {Promise<{gameDay:number, errors:number, rider:object, trainer:object}>}
 *   top-level `errors` is the total failed pairs across rider and trainer (kept by
 *   CronJobMonitor.summarizeResult in the heartbeat and CronRunLog); counts per kind:
 *   `{ accrued, skipped, failed, pairsUnread }`
 * @throws {Error} when either kind's pairs could not be read
 */
export async function accrueAssignedStaffFamiliarity({ now = new Date() } = {}) {
  const summary = { gameDay: gameDayIndex(now), errors: 0 };
  for (const kind of ['rider', 'trainer']) {
    const counts = { accrued: 0, skipped: 0, failed: 0, pairsUnread: false };
    summary[kind] = counts;
    let pairs;
    try {
      pairs = await assignedPairs(kind);
    } catch (error) {
      // One kind's failure must not stop the other kind's day, so it is held
      // until both kinds have run and then fails the pass (below). Every pair of
      // this kind misses the day: no admin route runs this job by hand, and the
      // next night's run gives the next day only.
      counts.pairsUnread = true;
      logger.error(
        `[staffFamiliarity] ${kind} pairs could not be read; no ${kind} pair accrued: ${error?.message}`,
      );
      continue;
    }
    for (const { horseId, staffId } of pairs) {
      try {
        const result = await prisma.$transaction(tx =>
          accrueStaffFamiliarityTx(tx, { kind, horseId, staffId, now }),
        );
        counts[result.accrued ? 'accrued' : 'skipped'] += 1;
      } catch (error) {
        // One pair's failure must not stop every other horse's day. It is logged
        // as an error and counted in counts.failed and top-level summary.errors
        // (which CronJobMonitor.summarizeResult persists to CronRunLog.errorsCount
        // and summary.errors); when a kind also fails to read, the counts are in
        // the thrown error's message. The job runs once a day and no admin route
        // runs it by hand, so a failed pair misses that day.
        counts.failed += 1;
        summary.errors += 1;
        logger.error(
          `[staffFamiliarity] ${kind} pair horse ${horseId} / staff ${staffId} did not accrue: ${error?.message}`,
        );
      }
    }
  }
  const unread = ['rider', 'trainer'].filter(kind => summary[kind].pairsUnread);
  if (unread.length > 0) {
    const counts = ({ accrued, skipped, failed }) =>
      `${accrued} accrued, ${skipped} skipped, ${failed} failed`;
    throw new Error(
      `[staffFamiliarity] ${unread.join(' and ')} pairs could not be read; the pass is incomplete ` +
        `(rider: ${summary.rider.pairsUnread ? 'unread' : counts(summary.rider)}; ` +
        `trainer: ${summary.trainer.pairsUnread ? 'unread' : counts(summary.trainer)})`,
    );
  }
  return summary;
}

const staffNameSelect = Object.freeze({
  groom: { id: true, name: true },
  rider: { id: true, firstName: true, lastName: true },
  trainer: { id: true, firstName: true, lastName: true },
});

function staffName(kind, staff) {
  if (!staff) {
    return null;
  }
  return kind === 'groom' ? staff.name : `${staff.firstName} ${staff.lastName}`.trim();
}

const breakdownKeys = new Set([
  'timeTogether',
  'insecureFirstDays',
  'personalityMatch',
  'personalityClash',
  'excitable', // Equoria-p0jtz: an active Excitable horse with an Energetic groom.
  'brave', // Equoria-s5zpx: an active Brave horse with an Energetic groom or a Daring rider.
  'skittish', // Equoria-y1tql: Skittish with an Energetic or Patient groom or a Daring rider.
  // Equoria-dmuf0: an active Confident horse takes one point off a staff-personality clash.
  'confident',
  'affectionate',
  // Equoria-rqyh2: an active Playful foal's enrichment day with its groom.
  'playful',
  'adaptable',
  'resilient',
  'aloof',
  'fearful', // Equoria-04snf: an active Fearful horse's still-clashing groom day, capped at +1.
  'dailyLimit',
]);

/**
 * What a player reads of a day's breakdown: each line's authored label (and its key,
 * for the code), never its points. Owner ruling Q-DESK-505 (2026-12-07, Equoria-tj2j9)
 * with q164: words, not numbers. The points stay in the stored row and the rules.
 */
const playerLines = breakdown => breakdown.map(({ key, label }) => ({ key, label }));

/**
 * The lines that say whether a groom's personality suits the horse. Owner rulings
 * Q-DESK-505 (2026-12-07) and Q-DESK-546 A (2026-12-09, Equoria-07ymp): a groom's
 * fit shows only once the groom's stars reveal it, and no star level reveals the
 * personality fit itself, so a groom's row never carries these two lines. A rider or
 * trainer row keeps them (the ruling is about grooms). The stored breakdown and the
 * day's points are untouched.
 */
const groomFitLineKeys = new Set(['personalityMatch', 'personalityClash']);
const playerLinesFor = (kind, breakdown) =>
  playerLines(
    kind === 'groom' ? breakdown.filter(({ key }) => !groomFitLineKeys.has(key)) : breakdown,
  );

/** A stored breakdown, reduced to the known lines and their three fields. */
function storedBreakdown(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      entry =>
        entry !== null &&
        typeof entry === 'object' &&
        breakdownKeys.has(entry.key) &&
        typeof entry.label === 'string' &&
        Number.isInteger(entry.points),
    )
    .map(entry => ({ key: entry.key, label: entry.label, points: entry.points }));
}

/**
 * The horse's familiarity with every person it has been assigned, for its owner.
 * `today` is the day's accrual once it happened ({ accrued: true, gain, breakdown }),
 * where each breakdown line is { key, label } with no points (Q-DESK-505, q164),
 * what today will bring while the person is assigned and the day has not accrued
 * yet ({ accrued: false, ... }), or null for a person no longer assigned. Only
 * active (revealed, not dormant) traits ever appear, by their authored name.
 *
 * @param {number} horseId
 * @param {Date} [now]
 * @param {object} [db]
 * @param {{groomMayBeGroomedToday?:boolean}} [options] false hides the groom's preview
 *   (the day's "groom horse" would be refused); the already-accrued day still shows
 * @returns {Promise<{horseId:number, relationships:object[]}|null>} null when the horse does not exist
 */
export async function getHorseStaffFamiliarity(
  horseId,
  now = new Date(),
  db = prisma,
  { groomMayBeGroomedToday = true } = {},
) {
  const horse = await readHorse(db, horseId);
  if (!horse) {
    return null;
  }
  const activeTraits = activeTraitSet(horse.epigeneticModifiers);
  const today = gameDayIndex(now);
  const relationships = [];
  for (const kind of staffFamiliarityKinds) {
    const table = tableFor(kind);
    const [rows, assignments] = await Promise.all([
      db[table.relation].findMany({
        where: { horseId },
        include: {
          [table.staffModel]: { select: { ...staffNameSelect[kind], personality: true } },
        },
        orderBy: [{ lastAssignedAt: 'desc' }, { id: 'asc' }],
      }),
      db[table.assignment].findMany({
        where: { [table.assignmentHorseKey]: horseId, isActive: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { [table.staffKey]: true, [table.staffModel]: { select: { userId: true } } },
      }),
    ]);
    const assigned = new Set(assignments.map(a => a[table.staffKey]));
    // Who still has a day to come: a person on the owner's staff. A groom pair
    // grows only through "groom horse", which works with the horse's primary groom
    // (its oldest active assignment on the owner's staff), so only that groom.
    const onOwnersStaff = assignments
      .filter(a => horse.userId && a[table.staffModel]?.userId === horse.userId)
      .map(a => a[table.staffKey]);
    // The groom's preview is only a promise on a day "groom horse" would be
    // accepted; the caller asks the care service's own verdict (groomMayBeGroomedToday)
    // so this module never copies its rules.
    const accruing = new Set(
      kind === 'groom' ? (groomMayBeGroomedToday ? onOwnersStaff.slice(0, 1) : []) : onOwnersStaff,
    );
    for (const stored of rows) {
      const staffId = stored[table.staffKey];
      const staff = stored[table.staffModel];
      const row = pairView(table, stored);
      const isAssigned = assigned.has(staffId);
      const accruesToday = accruing.has(staffId);
      let todayView = null;
      if (row.lastAccruedGameDay === today) {
        todayView = {
          accrued: true,
          gain: row.lastDailyGain,
          breakdown: playerLinesFor(kind, storedBreakdown(row.lastDailyBreakdown)),
        };
      } else if (accruesToday) {
        const coming = boundedDay(
          row.score,
          dailyFamiliarityGain({
            kind,
            staffPersonality: staff?.personality ?? null,
            horseTemperament: horse.temperament,
            activeTraits,
            dayNumber: row.days + 1,
            // A foal's "groom horse" is always one of the day's scheduled activities
            // (the care service refuses a foal's press without one), so the groom's
            // day for a foal is an enrichment day.
            foalEnrichment: kind === 'groom' && isFoalByBirthDate(horse.dateOfBirth, now),
          }),
        );
        todayView = {
          accrued: false,
          gain: coming.gain,
          breakdown: playerLinesFor(kind, coming.breakdown),
        };
      }
      relationships.push({
        staffType: kind,
        staff: { id: staffId, name: staffName(kind, staff) },
        isAssigned,
        score: row.score,
        activeAssignmentDays: row.days,
        firstAssignedAt: row.firstAssignedAt.toISOString(),
        lastAssignedAt: row.lastAssignedAt.toISOString(),
        today: todayView,
      });
    }
  }
  return { horseId: horse.id, relationships };
}
