/**
 * Player-hosted and club shows driven by the real executor to a half-settled state, for the
 * vanished-placing suites (Equoria-0mnse, Equoria-74dda): a horse's lifetime winnings at the Int
 * maximum make its settlement overflow inside Postgres and roll back. Every row is the suite's
 * own; cleanUpShows removes them.
 */
import { expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createShow } from '../../shows/showController.mjs';
import { createClubShow } from '../../shows/clubShowService.mjs';
import { enterCompetitionShow } from '../../controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../../shows/showExecutionService.mjs';
import { createEscrowedShowRow } from './escrowedShowRow.mjs';
import { createTestHorse } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../../__tests__/helpers/releaseShowEscrow.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from '../../../../__tests__/helpers/eligibleCompetitor.mjs';

const prefix = 'TestFixture-0mnsev';
const uid = () => randomBytes(5).toString('hex');
export const intMax = 2147483647;
const entryFee = 100; // three entrants; a regular show's prize is 10x the fee
const startMoney = 5000;

const userIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
const showIds = [];
const clubIds = [];

/** Remove every row the suite made. */
export async function cleanUpShows() {
  const cleanup = createCleanupTracker();
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(
    () => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }),
    'competitionResult',
  );
  cleanup.add(
    () => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }),
    'showEntry',
  );
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(
    () => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }),
    'groomAssignment',
  );
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(
    () => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }),
    'clubMembership',
  );
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(
    () => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }),
    'userTransaction',
  );
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xpEvent');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}

function fakeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

export const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);

export async function escrowAccountBalance() {
  const row = await prisma.systemAccount.findUnique({
    where: { name: 'showEscrow' },
    select: { balance: true },
  });
  return Number(row?.balance ?? 0);
}

async function makeUser(money = startMoney) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Vanished',
      lastName: 'Share',
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

/** Every stat Dressage scores, so far apart between entrants that luck cannot change the order. */
export const dressageStats = value => ({ precision: value, flexibility: value, obedience: value });

export async function makeEntrant({ owner: existing = null, ...horseData } = {}) {
  const owner = existing ?? (await makeUser());
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: owner.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      ...horseData,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, riderIds);
  return { owner, horse };
}

async function makeEntrants(count) {
  const entrants = [];
  for (let i = 0; i < count; i += 1) {
    entrants.push(await makeEntrant());
  }
  return entrants;
}

async function enterAll(showId, entrants) {
  for (const entrant of entrants) {
    const res = fakeRes();
    await enterCompetitionShow(
      { user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId } },
      res,
    );
    expect(res.statusCode).toBe(201);
  }
  await prisma.show.update({
    where: { id: showId },
    data: { closeDate: new Date(Date.now() - 3_600_000) },
  });
}

/**
 * A regular player-hosted show (prize 10 x fee, held in escrow) with three paid entrants. With
 * `fee` 0 it is a real free show: no fee, no prize, nothing in escrow.
 */
export async function buildRegularShow(entrantCount = 3, givenEntrants = null, fee = entryFee) {
  const host = await makeUser();
  const res = fakeRes();
  await createShow(
    {
      user: { id: host.id },
      // No level (Equoria-eb13w: a level is now checked at entry, and these
      // suites enter horses of any score).
      body: { name: `${prefix}-reg-${uid()}`, discipline: 'Dressage', entryFee: fee },
    },
    res,
  );
  expect(res.statusCode).toBe(201);
  const show = res.body.data.show;
  showIds.push(show.id);
  const entrants = givenEntrants ?? (await makeEntrants(entrantCount));
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(Date.now() - 60_000) },
  });
  await enterAll(show.id, entrants);
  return { showId: show.id, entrants, others: [host], prize: show.prize, club: null };
}

/** A club show (1,000 from the treasury, held in escrow) with three paid entrants. */
async function buildClubShow(entrantCount = 3) {
  const president = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'vanished share club',
      leaderId: president.id,
      treasuryBalance: 10_000,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.create({
    data: { clubId: club.id, userId: president.id, role: 'president' },
  });
  const show = await createClubShow({
    clubId: club.id,
    userId: president.id,
    name: `${prefix}-club-${uid()}`,
    discipline: 'Dressage',
    entryFee,
  });
  showIds.push(show.id);
  const entrants = await makeEntrants(entrantCount);
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(Date.now() - 60_000) },
  });
  await enterAll(show.id, entrants);
  return { showId: show.id, entrants, others: [president], prize: show.prize, club };
}

/**
 * A due show made as a row, for what the real creators never make: a prize that is not ten times
 * the fee, or a game-run Parade (`showType: 'parade'`, no host) of any month. No entry fee.
 */
export async function buildShowRow({ entrantCount, prize = 0, showType = 'ridden' }) {
  const isParade = showType === 'parade';
  const host = isParade ? null : await makeUser();
  const due = new Date(Date.now() - 3_600_000);
  const show = await createEscrowedShowRow(prisma, {
    name: `${prefix}-row-${uid()}`,
    discipline: 'Dressage',
    showType,
    entryFee: 0,
    levelMin: 1,
    levelMax: 999,
    prize,
    runDate: due,
    status: 'open',
    openDate: new Date(Date.now() - 7_200_000),
    closeDate: due,
    createdByUserId: host?.id ?? null,
  });
  showIds.push(show.id);
  const entrants = await makeEntrants(entrantCount);
  for (const { owner, horse } of entrants) {
    if (isParade) {
      await giveEligibleGroom(prisma, { horseId: horse.id, userId: owner.id }, groomIds);
    }
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 },
    });
  }
  return { showId: show.id, entrants, others: host ? [host] : [], prize, club: null };
}

export const poison = (horseId, totalEarnings) =>
  prisma.horse.update({ where: { id: horseId }, data: { totalEarnings } });

/**
 * The same failure for a show that pays no coins: every placed horse gets experience, so a horse
 * whose experience is at the Int maximum cannot be settled.
 */
export const poisonXp = (horseId, horseXp) =>
  prisma.horse.update({ where: { id: horseId }, data: { horseXp } });

export async function run(showId) {
  await prisma.show.updateMany({
    where: { id: showId, executedAt: { not: null } },
    data: { executedAt: new Date(Date.now() - 3_600_000) },
  });
  try {
    await executeClosedShows({ body: { showIds: [showId] } }, null);
  } catch {
    // a run that leaves a placing unpaid reports it; the next run finishes the show
  }
}

/** The first run fails for everyone, so nothing is paid; returns the entrants in placing order. */
export async function stageFailedRun({ showId, entrants }, spoil = poison) {
  for (const e of entrants) {
    await spoil(e.horse.id, intMax);
  }
  await run(showId);
  const staged = (
    await prisma.show.findUnique({ where: { id: showId }, select: { stagedOrdering: true } })
  ).stagedOrdering;
  const byHorse = new Map(entrants.map(e => [e.horse.id, e]));
  return [...(staged.ordering ?? staged)]
    .sort((a, b) => a.placement - b.placement)
    .map(s => byHorse.get(s.horseId));
}

/** First run fails for everyone; healing only the winner and re-running pays the winner alone. */
export async function payOnlyTheWinner(show, spoil = poison) {
  const [first, second, third] = await stageFailedRun(show, spoil);
  await spoil(first.horse.id, 0);
  await run(show.showId);
  expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(1);
  return { first, second, third };
}

/** The payout ledger rows one entrant has for one show. */
export const payoutsTo = async (showId, userId) =>
  (
    await prisma.userTransaction.findMany({
      where: {
        userId,
        category: 'showPayoutPrize',
        metadata: { path: ['showId'], equals: showId },
      },
      select: { amount: true },
    })
  ).map(row => row.amount);

/** What the player was told about their top-three places, oldest first. */
export const placingNotices = async userId =>
  (
    await prisma.notification.findMany({
      where: { userId, type: 'competitionPlacement' },
      orderBy: { createdAt: 'asc' },
      select: { payload: true },
    })
  ).map(row => row.payload);

/** What the player's experience stands at, and the events that made it. */
export async function ownerXp(userId) {
  const { xp } = await prisma.user.findUnique({ where: { id: userId }, select: { xp: true } });
  const events = await prisma.xpEvent.findMany({ where: { userId }, select: { amount: true } });
  return { xp, events: events.map(e => e.amount) };
}

/** The player got `amount` experience, by one event. */
export const once = amount => ({ xp: amount, events: [amount] });

/** So that the next failed run does not quarantine the show (the third try does). */
export const resetTries = showId =>
  prisma.show.update({
    where: { id: showId },
    data: { status: 'completed', executionAttempts: 0 },
  });

export const userRowLock = userId => tx =>
  tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

export const readShow = showId => prisma.show.findUnique({ where: { id: showId } });

export const showTypes = [
  ['regular player-hosted show', buildRegularShow],
  ['club show', buildClubShow],
];
