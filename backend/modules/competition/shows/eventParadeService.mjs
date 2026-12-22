/**
 * Game-run Parades of a month's seasonal event (Equoria-3s28k).
 *
 * Owner rulings (Stacey):
 *   Q-DESK-487 (2026-12-07)  Parades are only created by the game itself as part
 *                            of its seasonal events, and by clubs. The game pays
 *                            out 100% of the entry fees, split 50/30/20.
 *   Q-DESK-524 (2026-12-08)  Stacey sets the entry fee for each month's event
 *                            Parades when she sets up that month's theme, so the
 *                            fee is an input here and is never defaulted.
 *   Q-DESK-968 (2026-12-21)  The game opens the set itself on the 1st of the month
 *                            once the theme is published (themeParadeService.mjs).
 *   Q-DESK-525 (2026-12-08)  A field of fewer than three shares the whole pot in
 *                            50:30:20 proportions (planPlacementPayouts).
 *   Q-DESK-588               A month whose theme is not published opens no theme
 *                            shows, so this refuses without one.
 *
 * An event Parade has no host and no club (createdByUserId and createdByClubId
 * stay empty), carries no prize of its own (the pot is the fees, moved into the
 * prize at the run: moveGameParadeFeesToPotInTx), and escrows nothing at creation,
 * so no coin leaves any player. It is not a player's or a club's show, so no
 * hosting limit counts it. It runs exactly 7 days after creation, as every show.
 *
 * Nothing here is reachable by a player. Its caller is themeParadeService.mjs, which
 * opens the set stored on the month's theme.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { msPerWeek } from '../../../constants/time.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { isKnownDiscipline } from '../rules/disciplineRules.mjs';
import { maxHorseLevel } from '../rules/competitionLevels.mjs';

/** An event Parade creation that was refused; nothing was changed. */
export class EventParadeRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EventParadeRefusal';
    this.code = code;
  }
}

/**
 * Create one Parade of the current month's seasonal event.
 *
 * @param {{ name: string, discipline: string, level?: number, entryFee: number,
 *   description?: string }} input
 * @param {{ now?: Date, tx?: object }} [options] `tx`: create it in the caller's transaction
 * @returns {Promise<object>} the created show
 */
export async function createEventParade(input, { now = new Date(), tx: callerTx } = {}) {
  const { name, discipline, level, entryFee, description } = input;
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    throw new EventParadeRefusal('invalidEventParade', 'Parade name must be at least 2 characters');
  }
  if (!discipline || !isKnownDiscipline(discipline)) {
    throw new EventParadeRefusal('invalidEventParade', 'Invalid discipline');
  }
  // Stacey sets it with the theme (Q-DESK-524): there is no default.
  if (!Number.isInteger(entryFee) || entryFee < 0 || entryFee > 100_000) {
    throw new EventParadeRefusal('invalidEventParade', 'Entry fee must be 0–100,000 EQ');
  }
  let levelMin = 1;
  let levelMax = 999;
  if (level !== undefined && level !== null) {
    if (!Number.isInteger(level) || level < 1 || level > maxHorseLevel) {
      throw new EventParadeRefusal(
        'invalidEventParade',
        `Level must be an integer between 1 and ${maxHorseLevel}`,
      );
    }
    levelMin = level;
    levelMax = level;
  }

  const closeDate = new Date(now.getTime() + msPerWeek);
  const create = async tx => {
    const theme = await tx.seasonalTheme.findUnique({
      where: { monthKey: gameMonthKey(now) },
      select: { status: true },
    });
    if (theme?.status !== 'published') {
      throw new EventParadeRefusal(
        'themeNotPublished',
        "This month's theme is not published, so it opens no Parades.",
      );
    }
    return tx.show.create({
      data: {
        name: name.trim(),
        discipline,
        showType: 'parade',
        entryFee,
        description: description ?? null,
        levelMin,
        levelMax,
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
  };
  return callerTx ? create(callerTx) : prisma.$transaction(create);
}
