/**
 * Conformation Shows with paid entries, for the payout suites (Equoria-cjz1j.1).
 *
 * The shows are the game's own unless a creator is given: no host, no creator, no
 * club. Entries go through the real entry transaction (enterShowDeferredTx with the
 * conformation rules), so a show built here holds exactly the coins its entrants
 * paid. Every row is the suite's own; `cleanup()` removes it and fails loud.
 *
 * The shared SystemAccount rows are never read for an exact balance (other suites
 * move them at the same time): what one show put in and took out is read from its
 * ledger rows.
 */

import { expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  cleanupTestData,
  createTestHorse,
  createTestShow,
  createTestUser,
} from '../../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { careForHealth } from '../../../../__tests__/helpers/healthFixture.mjs';
import { settleScheduledPrunes } from '../../../../utils/notificationService.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { enterShowDeferredTx } from '../../services/competitionRouteQueries.mjs';
import { checkConformationEntryInTx } from '../../services/conformationShowService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);

export const regions = score =>
  Object.fromEntries(
    ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline'].map(r => [
      r,
      score,
    ]),
  );

/** The luck source of every run: +6% for each horse, so the conformation decides the order. */
export const evenLuck = () => 0.5;

/** The conformation of the first, second, third ... horse of a field, far enough apart for that. */
const fieldScores = [95, 80, 65, 50, 35];

export function createConformationPayoutFixtures(prefix) {
  const tag = randomBytes(4).toString('hex');
  const userIds = [];
  const groomIds = [];
  const showIds = [];
  let seq = 0;

  async function makePlayer(money = 1000, overrides = {}) {
    seq += 1;
    const { user } = await createTestUser({
      username: `${prefix}-u${seq}-${tag}`,
      email: `${prefix}-u${seq}-${tag}@example.com`,
      money,
      xp: 0,
      level: 1,
      ...overrides,
    });
    userIds.push(user.id);
    return user;
  }

  /** A groom on `player`'s staff, assigned to `horse` long enough to present it. */
  async function assignGroom(player, horse) {
    seq += 1;
    const groom = await prisma.groom.create({
      data: { name: `${prefix}-g${seq}-${tag}`, personality: 'gentle', userId: player.id },
    });
    groomIds.push(groom.id);
    await prisma.groomAssignment.create({
      data: {
        groomId: groom.id,
        foalId: horse.id,
        userId: player.id,
        isActive: true,
        startDate: new Date(Date.now() - 5 * dayMs),
      },
    });
    return groom;
  }

  /** A horse and the groom that presents it, owned by `owner` (a new player when not given). */
  async function makeEntrant({ score = 70, money = 1000, owner = null, horse: extra = {} } = {}) {
    const player = owner ?? (await makePlayer(money));
    seq += 1;
    const horse = await createTestHorse({
      name: `${prefix}-h${seq}-${tag}`,
      userId: player.id,
      conformationScores: regions(score),
      gaitScores: { walk: 70, trot: 68, canter: 74, gallop: 66, gaiting: null },
      temperament: 'Calm',
      bondScore: 50,
      horseXp: 0,
      titlePoints: 0,
      breedingValueBoost: 0,
      ...careForHealth('Good'),
      ...extra,
    });
    return { owner: player, horse, groom: await assignGroom(player, horse) };
  }

  /** An open Conformation Show; the game's own unless `overrides` names a creator. */
  async function makeShow(entryFee, overrides = {}) {
    const openDate = new Date(Date.now() - 60 * 60 * 1000);
    const closeDate = new Date(openDate.getTime() + 7 * dayMs);
    const show = await createTestShow({
      name: `${prefix}-show`,
      discipline: 'Conformation',
      showType: 'conformation',
      status: 'open',
      entryFee,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      openDate,
      closeDate,
      runDate: closeDate,
      hostUserId: null,
      createdByUserId: null,
      createdByClubId: null,
      ...overrides,
    });
    showIds.push(show.id);
    return show;
  }

  /** Enter through the real entry transaction: the fee is taken and held, the groom recorded. */
  function enter(show, { owner, horse, groom }) {
    return enterShowDeferredTx({
      show,
      showId: show.id,
      horseId: horse.id,
      userId: owner.id,
      prepareEntry: tx =>
        checkConformationEntryInTx(tx, {
          horseId: horse.id,
          groomId: groom.id,
          userId: owner.id,
        }),
    });
  }

  /** The week is over: the show closed at noon yesterday, so it is due tonight. */
  async function close(show) {
    const today = gameDayIndex(new Date());
    await prisma.show.update({
      where: { id: show.id },
      data: {
        openDate: noonOf(today - 8),
        closeDate: noonOf(today - 1),
        runDate: noonOf(today - 1),
      },
    });
  }

  /** A due show with `count` paid entrants, best conformation first. */
  async function makeDueShow(count, entryFee, overrides = {}) {
    const show = await makeShow(entryFee, overrides);
    const entrants = [];
    for (let i = 0; i < count; i += 1) {
      const entrant = await makeEntrant({ score: fieldScores[i] });
      await enter(show, entrant);
      entrants.push(entrant);
    }
    expect((await readShow(show.id)).feeEscrow).toBe(count * entryFee);
    await close(show);
    return { show, entrants };
  }

  async function cleanup() {
    await settleScheduledPrunes();
    const tracker = createCleanupTracker();
    tracker.add(
      () => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }),
      'notifications',
    );
    tracker.add(
      () => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }),
      'results',
    );
    tracker.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
    tracker.add(
      () => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }),
      'transactions',
    );
    tracker.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xp');
    tracker.add(() => cleanupTestData(), 'players, horses and shows');
    await tracker.run();
  }

  return { makePlayer, assignGroom, makeEntrant, makeShow, enter, close, makeDueShow, cleanup };
}

export const readShow = showId => prisma.show.findUnique({ where: { id: showId } });

export const resultsOf = showId =>
  prisma.competitionResult.findMany({ where: { showId }, orderBy: { placement: 'asc' } });

/** The prize recorded on each result, best place first; null stays null. */
export const prizesOf = async showId =>
  (await resultsOf(showId)).map(r => (r.prizeWon === null ? null : Number(r.prizeWon)));

export async function moneyOf(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  return Number(row.money);
}

export async function winningsOf(horseId) {
  const row = await prisma.horse.findUnique({
    where: { id: horseId },
    select: { totalEarnings: true },
  });
  return Number(row.totalEarnings);
}

/** What the player's experience stands at, and the amount of each event that made it. */
export async function experienceOf(userId) {
  const { xp } = await prisma.user.findUnique({ where: { id: userId }, select: { xp: true } });
  const events = await prisma.xpEvent.findMany({ where: { userId }, select: { amount: true } });
  return { xp, events: events.map(e => e.amount).sort((a, b) => b - a) };
}

/** Experience of exactly these awards, one event each. */
export const experience = (...amounts) => ({
  xp: amounts.reduce((sum, a) => sum + a, 0),
  events: amounts,
});

/** The amounts of one show's ledger rows of a category, for one player or for all. */
export async function ledgerOf(showId, category, userId = undefined) {
  const rows = await prisma.userTransaction.findMany({
    where: { userId, category, metadata: { path: ['showId'], equals: showId } },
    select: { amount: true },
  });
  return rows.map(r => r.amount).sort((a, b) => b - a);
}

/** The player's coins won this month, as the Monthly board reads them. */
export async function monthlyEarningsOf(playerId) {
  const rows = await prisma.playerMonthlyTotal.findMany({
    where: { playerId, category: 'earnings' },
    select: { value: true },
  });
  return rows.reduce((sum, r) => sum + r.value, 0);
}

/** Every coin the show held has left it. */
export async function expectNothingHeld(showId) {
  expect(await readShow(showId)).toMatchObject({
    status: 'completed',
    feeEscrow: 0,
    prizeEscrow: 0,
  });
}
