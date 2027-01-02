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
 * Each event is opened in a short transaction of its own. The job holds one of the pool's three
 * connections for its lock, so a write that is blocked must not keep a second one: the database
 * ends it after statementLimitMs, the connection goes back, and the next night opens the event.
 *
 * The nightly job (services/jobs/majorEventsJob.mjs) calls this. Nothing opens while the first
 * Mondays are null.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { majorEventClosesAt, majorEventsOfWeek } from '../rules/majorEventRules.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';

/** The longest one statement of the opener may take, waiting for a lock included. */
const statementLimitMs = 5_000;
/**
 * `timeout` ends a transaction between statements only; one that waits for a lock is ended by the
 * statement limit. `maxWait` is the pool's own wait (dbPoolConfig.mjs), as for a plain query: a
 * busy minute must not cost the week an event.
 */
const openingTxOptions = { timeout: statementLimitMs, maxWait: 30_000 };

/** The first of "name", "name (2)", "name (3)" that no show holds. */
async function firstFreeName(tx, baseName) {
  const sameName = await tx.show.findMany({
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
async function openEventIfMissing(event, clock) {
  let refusal = null;
  for (;;) {
    let name;
    try {
      return await prisma.$transaction(async tx => {
        // Transaction-local (is_local = true), so it ends with this event.
        await tx.$queryRaw`SELECT set_config('statement_timeout', ${`${statementLimitMs}ms`}, true)`;
        const existing = await tx.show.findFirst({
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
        name = await firstFreeName(tx, event.name);
        if (refusal?.name === name) {
          // Neither the event nor the name is there, so looking again would never end.
          throw refusal.error;
        }

        // Read right before the write, not once for the week: an event that opens late still gets
        // its seven days. The write itself waits statementLimitMs at most.
        const openDate = clock();
        const closeDate = majorEventClosesAt(openDate);
        return tx.show.create({
          data: {
            prestigeEventClass: event.eventClass,
            prestigeOccurrenceKey: event.occurrenceKey,
            registryBreedId: event.registryBreedId ?? null,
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
            openDate,
            closeDate,
            runDate: closeDate,
            createdAt: openDate,
          },
        });
      }, openingTxOptions);
    } catch (error) {
      // Someone took the event or the name since the reads: look again.
      if (error.code !== 'P2002' || error === refusal?.error) {
        throw error;
      }
      refusal = { name, error };
    }
  }
}

/**
 * Open whichever of these events are not there yet, one by one. An event that cannot open does not
 * stop the others.
 *
 * @param {object[]} events - as majorEventsOfWeek or registryChampionshipOf gives them
 * @param {{ clock: () => Date, called: string }} options - called: what the error names them
 * @returns {Promise<object[]>} the shows this run opened
 * @throws {AggregateError} after the whole list was tried, naming every event that did not open
 */
export async function openMissingEvents(events, { clock, called }) {
  const opened = [];
  const failures = [];
  for (const event of events) {
    try {
      const show = await openEventIfMissing(event, clock);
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
      `${called} that did not open: ${failures.length} (${opened.length} opened). ${named}`,
    );
  }
  return opened;
}

/**
 * Open whichever of this game week's major events are not there yet. Safe to run at any time,
 * any number of times, and at once with another run. An event that cannot open does not stop
 * the others.
 *
 * The week is the one in which the run begins. Each event opens at its own moment and closes seven
 * game days after it.
 *
 * @param {{ now?: Date, firstMondays: { weekly: Date|null, invitational: Date|null } }} options -
 *   now: one fixed moment for the whole run, for tests; left out, the real clock is read for each
 *   event. firstMondays: the first Monday of Qualifiers and Championships, and of Invitationals;
 *   null for not set, and then that kind does not open
 * @returns {Promise<{ weekStart: Date, opened: object[] }>} the shows this run opened
 * @throws {AggregateError} after the whole list was tried, naming every event that did not open
 */
export async function openMajorEvents({ now, firstMondays }) {
  const clock = () => now ?? new Date();
  const weekStart = startOfShowWeek(clock());
  const events = majorEventsOfWeek(weekStart, firstMondays);
  return { weekStart, opened: await openMissingEvents(events, { clock, called: 'Major events' }) };
}
