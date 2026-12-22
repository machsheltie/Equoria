/**
 * The game opens the month's event Parades (Equoria-ni6lx).
 *
 * Owner ruling Q-DESK-968 B (2026-12-21): the game opens a fixed set of event Parades on
 * the 1st of each month once the theme is published; Stacey says how many, which
 * disciplines and the fee when she sets up the theme. The set is stored on the theme
 * (`paradeDisciplines`, one per Parade, and `paradeEntryFee`), so nothing is chosen here.
 * A theme published after the 1st opens its set when it is published.
 *
 * Once per theme: the theme row is locked, and `paradesOpenedAt` is written in the same
 * transaction as the Parades. Runs that overlap wait for each other and then find it set;
 * a run that fails leaves neither, so the next one opens the whole set. What later happens
 * to a Parade (renamed, cancelled) does not reopen it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey, gameTimeZone } from '../../../utils/gameTime.mjs';
import { createEventParade } from './eventParadeService.mjs';

const monthFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  year: 'numeric',
  month: 'long',
});

/**
 * A name for each Parade: the theme, the discipline and the month. Show names are unique
 * and players name their own shows, so a taken name (or a second Parade of the same
 * discipline) takes the first free "name (2)", "name (3)".
 */
async function nameParades(tx, theme, now) {
  const month = monthFormatter.format(now);
  const baseNames = theme.paradeDisciplines.map(
    discipline => `${theme.name} ${discipline} Parade, ${month}`,
  );
  const sameName = await tx.show.findMany({
    where: { OR: [...new Set(baseNames)].map(name => ({ name: { startsWith: name } })) },
    select: { name: true },
  });
  const taken = new Set(sameName.map(show => show.name));
  return baseNames.map(baseName => {
    let name = baseName;
    for (let suffix = 2; taken.has(name); suffix += 1) {
      name = `${baseName} (${suffix})`;
    }
    taken.add(name);
    return name;
  });
}

async function openSetTx(tx, monthKey, clock) {
  await tx.$queryRaw`SELECT "id" FROM "SeasonalTheme" WHERE "monthKey" = ${monthKey} FOR UPDATE`;
  const theme = await tx.seasonalTheme.findUnique({ where: { monthKey } });
  if (
    theme?.status !== 'published' ||
    theme.paradesOpenedAt !== null ||
    theme.paradeDisciplines.length === 0
  ) {
    return { monthKey, openedAt: theme?.paradesOpenedAt ?? null, opened: [] };
  }
  // Read once the lock is held: a wait may have crossed into the next month.
  const now = clock();
  if (gameMonthKey(now) !== monthKey) {
    return { monthKey, openedAt: null, opened: [] };
  }
  const names = await nameParades(tx, theme, now);
  const opened = [];
  for (const [index, discipline] of theme.paradeDisciplines.entries()) {
    opened.push(
      await createEventParade(
        { name: names[index], discipline, entryFee: theme.paradeEntryFee },
        { now, tx },
      ),
    );
  }
  await tx.seasonalTheme.update({ where: { id: theme.id }, data: { paradesOpenedAt: now } });
  return { monthKey, openedAt: now, opened };
}

/**
 * Open the current game month's Parades if its theme is published and they have not opened.
 * Safe to run at any time, any number of times, and at once with another run.
 *
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ monthKey: string, openedAt: Date|null, opened: object[] }>}
 *   `opened`: the Parades this run opened; `openedAt`: when the month's set opened, if it has
 */
export async function openThemeParades({ now: givenNow } = {}) {
  const clock = () => givenNow ?? new Date();
  const monthKey = gameMonthKey(clock());
  for (;;) {
    try {
      return await prisma.$transaction(tx => openSetTx(tx, monthKey, clock));
    } catch (error) {
      // A new show took one of the names since the read. Nothing was opened; every pass
      // finds one more taken name, so this ends.
      if (error.code !== 'P2002') {
        throw error;
      }
    }
  }
}
