/**
 * Opens the week's Qualifiers, Championships and Prestige Invitationals (Equoria-3siaj.5).
 *
 * What a week holds, the fees, the names and the dates are the rules file's
 * (majorEventRules.mjs, with Stacey's rulings). This file only stores the shows.
 *
 * An event is known by its class, its occurrence key and its lowest level, never by its name:
 * staff may rename a show. The database refuses a second row for the same key and level, so a
 * repeat run opens nothing, a run that stopped halfway is finished by the next, and of two runs
 * at the same moment only one opens a given event.
 *
 * Like the weekly Conformation Shows, an event has no host, no creator and no club, so no
 * hosting limit counts it, and nothing is held in escrow when it opens.
 *
 * The nightly job (services/jobs/majorEventsJob.mjs) calls this. Nothing opens while the first
 * Mondays are null.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { majorEventClosesAt, majorEventsOfWeek } from '../rules/majorEventRules.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';

/** The first of "name", "name (2)", "name (3)" that no show holds. */
async function firstFreeName(baseName) {
  const sameName = await prisma.show.findMany({
    where: { OR: [{ name: baseName }, { name: { startsWith: `${baseName} (` } }] },
    select: { name: true },
  });
  const taken = new Set(sameName.map(show => show.name));
  let name = baseName;
  for (let suffix = 2; taken.has(name); suffix += 1) {
    name = `${baseName} (${suffix})`;
  }
  return name;
}

/**
 * Open one event, unless it is there already (whatever its name or status: an event Stacey
 * cancelled is not opened again).
 *
 * @returns {Promise<object|null>} the show opened, or null when it was there
 */
async function openEventIfMissing(event, now) {
  let refusal = null;
  for (;;) {
    const existing = await prisma.show.findFirst({
      where: {
        prestigeEventClass: event.eventClass,
        prestigeOccurrenceKey: event.occurrenceKey,
        levelMin: event.levelMin,
      },
      select: { id: true },
    });
    if (existing) {
      return null;
    }
    const name = await firstFreeName(event.name);
    if (refusal?.name === name) {
      // Neither the event nor the name is there, so looking again would never end.
      throw refusal.error;
    }

    const closeDate = majorEventClosesAt(now);
    try {
      return await prisma.show.create({
        data: {
          prestigeEventClass: event.eventClass,
          prestigeOccurrenceKey: event.occurrenceKey,
          name,
          showType: event.showType,
          discipline: event.discipline,
          levelMin: event.levelMin,
          levelMax: event.levelMax,
          entryFee: event.entryFee,
          prize: 0,
          prizeEscrow: 0,
          feeEscrow: 0,
          hostUserId: null,
          createdByUserId: null,
          createdByClubId: null,
          status: 'open',
          openDate: now,
          closeDate,
          runDate: closeDate,
          createdAt: now,
        },
      });
    } catch (error) {
      // Someone took the event or the name since the reads: look again.
      if (error.code !== 'P2002') {
        throw error;
      }
      refusal = { name, error };
    }
  }
}

/**
 * Open whichever of this game week's major events are not there yet. Safe to run at any time,
 * any number of times, and at once with another run. An event that cannot open does not stop
 * the others.
 *
 * @param {{ now?: Date, firstMondays: { weekly: Date|null, invitational: Date|null } }} options -
 *   firstMondays: the first Monday of Qualifiers and Championships, and of Invitationals; null
 *   for not set, and then that kind does not open
 * @returns {Promise<{ weekStart: Date, opened: object[] }>} the shows this run opened
 * @throws {AggregateError} after the whole list was tried, naming every event that did not open
 */
export async function openMajorEvents({ now = new Date(), firstMondays }) {
  const weekStart = startOfShowWeek(now);
  const opened = [];
  const failures = [];
  for (const event of majorEventsOfWeek(weekStart, firstMondays)) {
    try {
      const show = await openEventIfMissing(event, now);
      if (show) {
        opened.push(show);
      }
    } catch (error) {
      failures.push({ name: event.name, error });
    }
  }
  if (failures.length > 0) {
    const named = failures.map(({ name, error }) => `${name}: ${error.message}`).join('; ');
    throw new AggregateError(
      failures.map(({ error }) => error),
      `Major events that did not open: ${failures.length} (${opened.length} opened). ${named}`,
    );
  }
  return { weekStart, opened };
}
