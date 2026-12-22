/**
 * The game's own weekly Conformation Shows (Equoria-f9wan).
 *
 * Owner rulings (Stacey):
 *   Q-DESK-879 (2026-12-18)  The game holds Conformation Shows on a fixed rhythm;
 *                            the monthly themes add extra ones.
 *   Q-DESK-976 (2026-12-21)  Two new shows open every week, so two are always
 *                            open; monthly theme extras come on top.
 *
 * A game week begins Monday 00:00 Eastern, the week every show count uses
 * (startOfShowWeek). Each week has two named shows. A run opens the ones that
 * week does not have yet, so a repeat opens nothing and a run that stopped after
 * the first show is finished by the next. `Show.name` is unique, so of two runs at
 * the same moment only one can open a given show; the other finds it and stops.
 *
 * A show takes entries for seven days on the Eastern clock and is settled by the
 * nightly show run after that. Seven game-clock days, not 168 hours: when the
 * clocks go back, 168 hours would close the pair an hour before the next opens.
 *
 * Like an event Parade it has no host and no club, so no hosting limit counts it,
 * and nothing is escrowed when it opens. Monthly theme extras (Equoria-4m2ca) are
 * separate shows with their own names; nothing here counts or replaces them.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameTimeZone, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';

/** Q-DESK-976: the two shows of a week, by the number players read in the name. */
const weeklyShowNumbers = Object.freeze(['One', 'Two']);

const entryDays = 7;

/**
 * No ruling sets a fee for these shows, and a show with no host burns the fees it
 * collects until placings pay coins (Equoria-cjz1j), so entry is free.
 */
const weeklyConformationShowEntryFee = 0;

/** A show the game itself holds: nobody hosts it and no club created it. */
const gameHeldConformation = Object.freeze({
  showType: 'conformation',
  hostUserId: null,
  createdByUserId: null,
  createdByClubId: null,
});

const weekDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

/** The names of the two shows of the week that began at `weekStart`. */
function weeklyShowNames(weekStart) {
  const weekOf = weekDateFormatter.format(weekStart);
  return weeklyShowNumbers.map(number => `Conformation Show ${number}, week of ${weekOf}`);
}

/**
 * Open one of the week's shows, unless the week already has it (whatever its
 * status: a show Stacey cancelled is not opened again).
 *
 * Players name their own shows, so the name may belong to a player's show. That
 * is not the game's show, and must not cost the week one: the game's then takes
 * the first free "name (2)", "name (3)", and is recognised by either.
 *
 * @returns {Promise<object|null>} the show opened, or null when it was there
 */
async function openShowIfMissing(baseName, now) {
  for (;;) {
    const sameName = await prisma.show.findMany({
      where: { OR: [{ name: baseName }, { name: { startsWith: `${baseName} (` } }] },
      select: {
        name: true,
        showType: true,
        hostUserId: true,
        createdByUserId: true,
        createdByClubId: true,
      },
    });
    const isGameHeld = show =>
      Object.entries(gameHeldConformation).every(([field, value]) => show[field] === value);
    if (sameName.some(isGameHeld)) {
      return null;
    }
    const taken = new Set(sameName.map(show => show.name));
    let name = baseName;
    for (let suffix = 2; taken.has(name); suffix += 1) {
      name = `${baseName} (${suffix})`;
    }

    const closeDate = sameGameClockDaysLater(now, entryDays);
    try {
      return await prisma.show.create({
        data: {
          ...gameHeldConformation,
          name,
          discipline: 'Conformation',
          levelMin: 1,
          levelMax: 999,
          entryFee: weeklyConformationShowEntryFee,
          prize: 0,
          runDate: closeDate,
          status: 'open',
          openDate: now,
          closeDate,
          createdAt: now,
          prizeEscrow: 0,
          feeEscrow: 0,
        },
      });
    } catch (error) {
      // Someone took the name since the read: look again. Every pass finds the
      // game's show or one more taken name, so this ends.
      if (error.code !== 'P2002') {
        throw error;
      }
    }
  }
}

/**
 * Open whichever of this game week's two Conformation Shows are not there yet.
 * Safe to run at any time, any number of times, and at once with another run.
 *
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ weekStart: Date, opened: object[] }>} the shows this run opened
 */
export async function openWeeklyConformationShows({ now = new Date() } = {}) {
  const weekStart = startOfShowWeek(now);
  const opened = [];
  for (const name of weeklyShowNames(weekStart)) {
    const show = await openShowIfMissing(name, now);
    if (show) {
      opened.push(show);
    }
  }
  return { weekStart, opened };
}
