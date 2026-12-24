/**
 * conformationShowInputs.mjs (Equoria-k1p62.9)
 *
 * Reads every input of a Conformation Show score at the scheduled run and
 * freezes it into one plain object per entry (design 2.6, C-15/C-17). The
 * frozen entry is what the score, the stored score inputs and, when a horse's
 * core data is broken, the held class are built from: nothing read later can
 * change it (owner ruling Q-DESK-482: nobody gains grooming days or tack
 * changes from a delay).
 *
 * The reads are bounded by the number of statements, not entrants
 * (Equoria-cmw85.11): one query each for the grooming week, the foal days, the
 * born-in-game test, the familiarity pairs, the launch-day assignments, the
 * owners' clubs and the groom profiles an old entry needs. Read-only: nothing here writes or locks.
 *
 * The arithmetic is in ../rules/conformationShowRules.mjs, the age classes in
 * ../rules/conformationClassRules.mjs.
 */

import { groomingProductsOn } from '../../economy/index.mjs';
import { activeTraitSet } from '../../horses/index.mjs';
import {
  calendarDateDayIndex,
  gameDayIndex,
  startOfGameDayIndex,
} from '../../../utils/gameTime.mjs';
import { healthScorePercent } from '../rules/healthScoring.mjs';
import { conformationTackPoints } from '../rules/tackScoring.mjs';
import {
  assignmentActiveAtFamiliarityLaunch,
  brokenCoreInputs,
  conformationTemperamentPoints,
  familiarityPoints,
  foalHandlingPoints,
  groomFamiliarityLiveAt,
  movementScoreOrNull,
  overallConformationOrNull,
  readinessRule,
  scheduledRunDayIndex,
  showHandlingPoints,
  showHandlingRule,
  turnoutPoints,
  turnoutWindowDayIndexes,
} from '../rules/conformationShowRules.mjs';
import { conformationClassOnShowNight } from '../rules/conformationClassRules.mjs';
import { rollLuckPercent } from './competitionScoring.mjs';
import { clubIdsByOwnerTx } from './runOwnerClubs.mjs';

/** The horse fields a Conformation Show score reads. */
export const conformationScoringHorseSelect = Object.freeze({
  id: true,
  name: true,
  // The owner at the run (Equoria-vc855); no part of the score.
  userId: true,
  conformationScores: true,
  gaitScores: true,
  bondScore: true,
  temperament: true,
  breedId: true,
  // Only the horse's active (shown) traits can match a groom's trait item (Q-G6-FINAL).
  epigeneticModifiers: true,
  dateOfBirth: true,
  // The halter and lead rope places (Equoria-2ioxx, conformationTackPoints) and the
  // grooming products used on the horse (Equoria-gfgdh, groomingProductsOn).
  tack: true,
  // Health at the run (the one health mapping, horseHealthGrade).
  age: true,
  healthStatus: true,
  lastFedDate: true,
  hungerSince: true,
  lastVettedDate: true,
});

/**
 * The Show Handling an entry recorded when it was entered (Q-G6-FINAL: the
 * entry keeps its groom's contribution), or null for an entry from before
 * entries recorded it.
 * @param {unknown} snapshot - ShowEntry.groomSnapshot
 * @returns {{ points: number, temperament: number, breed: number, traits: number }|null}
 */
export function snapshotShowHandling(snapshot) {
  const handling = snapshot !== null && typeof snapshot === 'object' ? snapshot.showHandling : null;
  if (handling === null || typeof handling !== 'object') {
    return null;
  }
  const { points } = handling;
  if (
    typeof points !== 'number' ||
    !Number.isFinite(points) ||
    points < 0 ||
    points > showHandlingRule.max
  ) {
    return null;
  }
  return handling;
}

/**
 * The Show Handling of one horse with one groom, for the entry snapshot.
 * @param {unknown} items - the groom's growth items
 * @param {{ temperament: string, breedId: number|null, epigeneticModifiers: unknown }} horse
 */
export function showHandlingFor(items, horse) {
  return showHandlingPoints(items, {
    temperament: horse.temperament,
    breedId: horse.breedId ?? null,
    activeTraitKeys: [...activeTraitSet(horse.epigeneticModifiers)],
  });
}

/**
 * The Show Handling of an entry that did not record one (Q-G6-FINAL transition):
 * its groom's live growth items, or the neutral 17.5 when the groom has no
 * profile. One rule for the settlement fallback and the queue backfill
 * (Equoria-car5d.6). Nothing is drawn for a groom without a profile.
 * @param {unknown} items - the groom's live GroomGrowthProfile.items, or undefined
 * @param {{ temperament: string, breedId: number|null, epigeneticModifiers: unknown }} horse
 * @returns {{ showHandling: { points: number, temperament: number, breed: number, traits: number },
 *   source: 'liveProfile'|'neutral' }}
 */
export function liveShowHandling(items, horse) {
  if (items) {
    return { showHandling: showHandlingFor(items, horse), source: 'liveProfile' };
  }
  return {
    showHandling: { points: showHandlingRule.neutral, temperament: 0, breed: 0, traits: 0 },
    source: 'neutral',
  };
}

function distinctDaysByHorse(rows, keep) {
  const days = new Map();
  for (const { foalId, timestamp } of rows) {
    const day = gameDayIndex(timestamp);
    if (keep(foalId, day)) {
      if (!days.has(foalId)) {
        days.set(foalId, new Set());
      }
      days.get(foalId).add(day);
    }
  }
  return days;
}

/**
 * The days each horse was groomed in the Turnout week (Q-DESK-479): distinct
 * Eastern dates in the 7 before the scheduled run with any "Groom horse" press
 * for that horse, by any groom.
 */
export async function turnoutDaysByHorse(tx, horseIds, closeDate) {
  const { firstDayIndex, lastDayIndex } = turnoutWindowDayIndexes(closeDate);
  const rows = await tx.groomInteraction.findMany({
    where: {
      foalId: { in: horseIds },
      timestamp: {
        gte: startOfGameDayIndex(firstDayIndex),
        lt: startOfGameDayIndex(lastDayIndex + 1),
      },
    },
    select: { foalId: true, timestamp: true },
  });
  return distinctDaysByHorse(rows, () => true);
}

/**
 * The groomed days among each in-game foal's first 21 days of life (Q-DESK-480):
 * birth date is day 1. One statement: a day's margin on each side in SQL, the
 * exact Eastern dates in JS.
 */
async function foalDaysByHorse(tx, horses) {
  if (horses.length === 0) {
    return new Map();
  }
  const ids = horses.map(h => h.id);
  const birthDay = new Map(horses.map(h => [h.id, calendarDateDayIndex(h.dateOfBirth)]));
  const rows = await tx.$queryRaw`
    SELECT gi."foalId", gi."timestamp"
    FROM "groom_interactions" gi
    JOIN "horses" h ON h."id" = gi."foalId"
    WHERE gi."foalId" = ANY(${ids})
      AND gi."timestamp" >= (h."dateOfBirth"::timestamp - interval '1 day')
      AND gi."timestamp" < (h."dateOfBirth"::timestamp + interval '23 days')`;
  return distinctDaysByHorse(rows, (foalId, day) => {
    const first = birthDay.get(foalId);
    return day >= first && day < first + readinessRule.foalDays;
  });
}

const pairKey = (groomId, horseId) => `${groomId}:${horseId}`;

/**
 * Read and freeze every input of every entry at the run (design 2.6).
 *
 * @param {object} tx - the settlement transaction
 * @param {{ closeDate: Date }} show
 * @param {Array<{ entry: { userId: string, feePaid: number, groomSnapshot: unknown,
 *   groom: object|null }, horse: object, groom: { id: number } }>} resolved - each entry
 *   with its horse (conformationScoringHorseSelect) and the groom presenting it
 * @param {{ now: Date, rng: () => number }} clock
 * @returns {Promise<Array<object>>} the frozen entries, in the order given
 */
export async function freezeConformationEntries(tx, show, resolved, { now, rng }) {
  const horseIds = resolved.map(r => r.horse.id);
  const groomIds = [...new Set(resolved.map(r => r.groom.id).filter(Number.isInteger))];

  const legacyGroomIds = [
    ...new Set(
      resolved.filter(r => !snapshotShowHandling(r.entry.groomSnapshot)).map(r => r.groom.id),
    ),
  ].filter(Number.isInteger);
  const profiles = legacyGroomIds.length
    ? await tx.groomGrowthProfile.findMany({
        where: { groomId: { in: legacyGroomIds } },
        select: { groomId: true, items: true },
      })
    : [];
  const itemsByGroomId = new Map(profiles.map(p => [p.groomId, p.items]));

  const turnoutDays = await turnoutDaysByHorse(tx, horseIds, show.closeDate);
  const bornHere = new Set(
    (
      await tx.breedingRecord.findMany({
        where: { foalId: { in: horseIds } },
        select: { foalId: true },
      })
    ).map(r => r.foalId),
  );
  const foalDays = await foalDaysByHorse(
    tx,
    resolved.map(r => r.horse).filter(h => bornHere.has(h.id) && h.dateOfBirth),
  );
  const pairs = await tx.groomHorseSynergy.findMany({
    where: { horseId: { in: horseIds }, groomId: { in: groomIds } },
    select: { groomId: true, horseId: true, synergyScore: true },
  });
  const familiarityByPair = new Map(
    pairs.map(p => [pairKey(p.groomId, p.horseId), p.synergyScore]),
  );
  const launchAssignments = await tx.groomAssignment.findMany({
    where: {
      foalId: { in: horseIds },
      groomId: { in: groomIds },
      startDate: { lte: groomFamiliarityLiveAt },
      OR: [{ endDate: null }, { endDate: { gt: groomFamiliarityLiveAt } }],
    },
    select: { foalId: true, groomId: true, startDate: true, endDate: true },
  });
  const togetherAtLaunch = new Set(
    launchAssignments
      .filter(assignmentActiveAtFamiliarityLaunch)
      .map(a => pairKey(a.groomId, a.foalId)),
  );

  const clubIdsByOwner = await clubIdsByOwnerTx(
    tx,
    resolved.map(r => r.horse.userId),
  );

  // Fixed by the show, so a late run counts the same grooming products (Q-DESK-975).
  const showNight = scheduledRunDayIndex(show.closeDate);

  return resolved.map(({ entry, horse, groom }) => {
    let showHandling = snapshotShowHandling(entry.groomSnapshot);
    let showHandlingSource = 'entry';
    if (!showHandling) {
      // Q-G6-FINAL transition: an entry from before entries recorded their
      // Show Handling uses its groom's live profile, or the neutral 17.5.
      ({ showHandling, source: showHandlingSource } = liveShowHandling(
        itemsByGroomId.get(groom.id),
        horse,
      ));
    }
    const days = turnoutDays.get(horse.id)?.size ?? 0;
    const familiarity = familiarityByPair.get(pairKey(groom.id, horse.id)) ?? 0;
    const alreadyTogether = togetherAtLaunch.has(pairKey(groom.id, horse.id));
    const bornInGame = bornHere.has(horse.id);
    const groomedFoalDays = foalDays.get(horse.id)?.size ?? 0;
    return {
      horseId: horse.id,
      horseName: horse.name ?? null,
      entrantUserId: entry.userId,
      // Read under the claim, before any wait on a horse row; a held class keeps it.
      runOwnerUserId: horse.userId ?? null,
      runOwnerClubIds: clubIdsByOwner.get(horse.userId) ?? [],
      ageClass: conformationClassOnShowNight(horse, show.closeDate, now).key,
      feePaid: entry.feePaid ?? 0,
      groomId: groom.id ?? null,
      liveGroomId: entry.groom?.id ?? null,
      broken: brokenCoreInputs(horse),
      conformation: overallConformationOrNull(horse.conformationScores),
      movement: movementScoreOrNull(horse.gaitScores),
      temperamentPoints: conformationTemperamentPoints(horse.temperament),
      bond: horse.bondScore ?? 0,
      showHandling: { ...showHandling, source: showHandlingSource },
      turnout: { days, points: turnoutPoints(days) },
      readiness: {
        familiarity,
        alreadyTogether,
        familiarityPoints: familiarityPoints({ familiarity, alreadyTogether }),
        bornInGame,
        groomedFoalDays,
        foalPoints: foalHandlingPoints({ bornInGame, groomedFoalDays }),
      },
      items: groomingProductsOn(horse.tack, showNight),
      tackPoints: conformationTackPoints(horse.tack),
      healthPercent: healthScorePercent(horse, now),
      luckPercent: rollLuckPercent(rng),
    };
  });
}

/**
 * Re-read the core data of a held class's broken horses (Q-DESK-482). An admin
 * repairs a broken value only from a saved record; whatever the horse row now
 * holds for those parts is taken into the frozen entry. Nothing else of the
 * entry is re-read.
 *
 * @param {object} tx
 * @param {Array<object>} frozen - the held class's frozen entries
 * @returns {Promise<Array<object>>} the entries, repaired where the horse now has whole data
 */
export async function repairHeldEntries(tx, frozen) {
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
    const horse = byId.get(f.horseId);
    if (f.broken.length === 0 || !horse) {
      return f;
    }
    // Only the parts that were broken are taken from the row; the rest stays frozen.
    const live = {
      temperament: conformationTemperamentPoints(horse.temperament),
      conformation: overallConformationOrNull(horse.conformationScores),
      gaits: movementScoreOrNull(horse.gaitScores),
    };
    const stillBroken = f.broken.filter(part => live[part] === null);
    if (stillBroken.length > 0) {
      return { ...f, broken: stillBroken };
    }
    return {
      ...f,
      broken: [],
      repaired: [...f.broken],
      temperamentPoints: f.broken.includes('temperament') ? live.temperament : f.temperamentPoints,
      conformation: f.broken.includes('conformation') ? live.conformation : f.conformation,
      movement: f.broken.includes('gaits') ? live.gaits : f.movement,
    };
  });
}

/**
 * The entries of a held show, each with its age class (Equoria-ywt9y.1). A show held before
 * there were classes saved none: its horses get the class of the same show night. A horse
 * deleted since has no birth date left to read, so it stays without one.
 *
 * @param {object} tx
 * @param {{ closeDate: Date }} show
 * @param {Array<object>} frozen - the held show's frozen entries
 * @param {Date} now
 * @returns {Promise<Array<object>>}
 */
export async function withHeldClasses(tx, show, frozen, now) {
  const unclassed = frozen.filter(f => !f.ageClass).map(f => f.horseId);
  if (unclassed.length === 0) {
    return frozen;
  }
  const rows = await tx.horse.findMany({
    where: { id: { in: unclassed } },
    select: { id: true, age: true, dateOfBirth: true },
  });
  const classByHorse = new Map(
    rows.map(h => [h.id, conformationClassOnShowNight(h, show.closeDate, now).key]),
  );
  return frozen.map(f =>
    f.ageClass ? f : { ...f, ageClass: classByHorse.get(f.horseId) ?? null },
  );
}
