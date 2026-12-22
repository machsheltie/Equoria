/**
 * The game's own weekly Conformation Shows (Equoria-f9wan).
 *
 * Owner rulings (Stacey):
 *   Q-DESK-879 (2026-12-18)  The game holds Conformation Shows on a fixed rhythm;
 *                            the monthly themes add extra ones.
 *   Q-DESK-976 (2026-12-21)  Two new shows open every week, so two are always
 *                            open; monthly theme extras come on top.
 *   Q-DESK-1054 (2026-12-22) Each costs 100 EQ a horse, and all the fees go back out
 *                            as prizes split 50/30/20.
 *   Q-DESK-801               A show's fee never changes, so one that opened free stays free.
 *
 * A game week begins Monday 00:00 Eastern, the week every show count uses
 * (startOfShowWeek). Each week has two shows, and `Show.weeklyConformationSlot`
 * says which one a row is ('2026-12-21/1'). A run opens the ones that week does not
 * have yet, so a repeat opens nothing and a run that stopped after the first show is
 * finished by the next. The slot, not the name, is what a show is known by: staff may
 * rename a show. It is unique, so of two runs at the same moment only one can open a
 * given show; the other finds it and stops.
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
import { gameDateKey, gameTimeZone, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';

/** Q-DESK-976: the two shows of a week, by the number players read in the name. */
const weeklyShowNumbers = Object.freeze(['One', 'Two']);

const entryDays = 7;

/**
 * Q-DESK-1054: 100 EQ a horse. The entry holds it in the show's escrow, and the
 * settlement pays everything held back out to the placings (conformationShowPayout.mjs).
 */
const weeklyConformationShowEntryFee = 100;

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

/** The two shows of the week that began at `weekStart`: the slot and the name of each. */
function weeklyShows(weekStart) {
  const weekOf = weekDateFormatter.format(weekStart);
  return weeklyShowNumbers.map((number, index) => ({
    slot: `${gameDateKey(weekStart)}/${index + 1}`,
    baseName: `Conformation Show ${number}, week of ${weekOf}`,
  }));
}

/**
 * A weekly show with no slot: during a deploy the server before the column may still
 * open one, after the migration has filled in the rest. It is this week's show when
 * the game holds it, it has the name (checked by the caller) and it opened this week.
 */
function isWeeklyShowWithoutSlot(show, weekStart) {
  return (
    show.weeklyConformationSlot === null &&
    Object.entries(gameHeldConformation).every(([field, value]) => show[field] === value) &&
    show.openDate !== null &&
    startOfShowWeek(show.openDate).getTime() === weekStart.getTime()
  );
}

/**
 * Open one of the week's shows, unless the week already has it (whatever its name
 * or status: a show Stacey cancelled is not opened again).
 *
 * Players name their own shows, so the name may belong to a player's show. That
 * is not the game's show, and must not cost the week one: the game's then takes
 * the first free "name (2)", "name (3)".
 *
 * @returns {Promise<object|null>} the show opened, or null when it was there
 */
async function openShowIfMissing({ slot, baseName }, weekStart, now) {
  for (;;) {
    const opened = await prisma.show.findUnique({
      where: { weeklyConformationSlot: slot },
      select: { id: true },
    });
    if (opened) {
      return null;
    }
    const sameName = await prisma.show.findMany({
      where: { OR: [{ name: baseName }, { name: { startsWith: `${baseName} (` } }] },
      select: {
        id: true,
        name: true,
        showType: true,
        hostUserId: true,
        createdByUserId: true,
        createdByClubId: true,
        openDate: true,
        weeklyConformationSlot: true,
      },
      orderBy: { id: 'asc' },
    });
    const withoutSlot = sameName.find(show => isWeeklyShowWithoutSlot(show, weekStart));
    const taken = new Set(sameName.map(show => show.name));
    let name = baseName;
    for (let suffix = 2; taken.has(name); suffix += 1) {
      name = `${baseName} (${suffix})`;
    }

    const closeDate = sameGameClockDaysLater(now, entryDays);
    try {
      if (withoutSlot) {
        await prisma.show.updateMany({
          where: { id: withoutSlot.id, weeklyConformationSlot: null },
          data: { weeklyConformationSlot: slot },
        });
        continue; // The next pass finds it by its slot.
      }
      return await prisma.show.create({
        data: {
          ...gameHeldConformation,
          weeklyConformationSlot: slot,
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
      // Someone took the slot or the name since the reads: look again. Every pass
      // finds the week's show or one more taken name, so this ends.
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
  for (const weeklyShow of weeklyShows(weekStart)) {
    const show = await openShowIfMissing(weeklyShow, weekStart, now);
    if (show) {
      opened.push(show);
    }
  }
  return { weekStart, opened };
}
