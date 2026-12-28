/**
 * Only the game owner can cancel a show (Equoria-mm47a, owner ruling Q-DESK-801).
 *
 * Old contract: after creation a show's fee and prize cannot be changed and it
 * cannot be cancelled, and no player, host or club route does either.
 * New ruling (the same one): exactly one owner-only admin action cancels a show
 * that has not run. Every entry fee is refunded in full, the prize is never
 * paid (a club show's held prize goes back to its club's treasury), it is one
 * transaction, and a second cancel changes nothing.
 *
 * Real Express app, real JWT, real CSRF, real staff check-in, real database.
 * No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-0ynxh): the file asserts the
 * game-wide show escrow balance, so another file paying from that escrow at the
 * same moment breaks the count (showExecutionProgression did, by its 200-coin
 * third prize). The balance stays asserted because a club prize going back to
 * the treasury writes no ledger row: nothing else proves it left the escrow.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { createShow } from '../shows/showController.mjs';
import { createClubShow } from '../shows/clubShowService.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { loadActiveDisciplineTypes } from '../../../utils/competitionEntryRules.mjs';
import { getHorseShowResults, getShowResultsView } from '../services/competitionResultRecord.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-mm47a';
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const riderIds = [];
const showIds = [];
const clubIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'user');
  await cleanup.run();
}, 60000);

async function makeUser(role = 'user', money = 0) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${tag}`.slice(0, 30),
      email: `${prefix}-${role}-${tag}@test.local`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Cancel',
      lastName: role,
      role,
      money,
      settings: {},
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeAccount(role, money = 0) {
  const user = await makeUser(role, money);
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const device = await checkedInDeviceCookie(user.id);
  return { user, token, device };
}

async function cancelAs(account, showId) {
  const csrf = await fetchCsrf(app, {
    origin,
    extraCookies: [`accessToken=${account.token}`, account.device],
  });
  return request(app)
    .post(`/api/v1/admin/shows/${showId}/cancel`)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({});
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

async function makeClub(treasuryBalance = 100_000) {
  const president = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'owner show cancel test club',
      leaderId: president.id,
      treasuryBalance,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.createMany({
    data: [{ clubId: club.id, userId: president.id, role: 'president' }],
  });
  return { club, president };
}

async function makeClubShow(club, president, entryFee = 25) {
  const show = await createClubShow({
    clubId: club.id,
    userId: president.id,
    name: `${prefix}-${uid()}`,
    discipline: 'Dressage',
    level: 1,
    entryFee,
  });
  showIds.push(show.id);
  return show;
}

async function makeEntrant(money, player = null) {
  const owner = player ?? (await makeUser('user', money));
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
      speed: 60,
      stamina: 60,
      agility: 60,
      balance: 60,
      precision: 60,
      strength: 60,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, riderIds);
  return { owner, horse };
}

async function enter(entrant, showId) {
  const res = fakeRes();
  await enterCompetitionShow({ user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId } }, res);
  expect(res.statusCode).toBe(201);
}

const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);
const treasuryOf = async clubId =>
  (await prisma.club.findUnique({ where: { id: clubId }, select: { treasuryBalance: true } })).treasuryBalance;
const escrowAccountBalance = async () =>
  Number(
    (await prisma.systemAccount.findUnique({ where: { name: 'showEscrow' }, select: { balance: true } }))?.balance ?? 0,
  );
/** What the player's ledger says about this show's cancel, the escrow's side and the player's. */
const cancelLedgerOf = (userId, showId) =>
  prisma.userTransaction.findMany({
    where: {
      userId,
      category: { in: ['showCancelledEntryRefund', 'showCancelledEntryFeeRefund'] },
      metadata: { path: ['showId'], equals: showId },
    },
    select: { type: true, amount: true, category: true, balanceAfter: true, metadata: true },
    orderBy: { id: 'asc' },
  });
const showRow = showId => prisma.show.findUnique({ where: { id: showId } });

describe('the owner-only cancel of a show that has not run (Q-DESK-801)', () => {
  const accounts = {};

  beforeAll(async () => {
    for (const role of ['moderator', 'admin', 'owner', 'user']) {
      accounts[role] = await makeAccount(role);
    }
  }, 60000);

  it.each([['admin'], ['moderator'], ['user']])(
    'refuses a checked-in %s (403) and leaves the show, its fees and its prize as they were',
    async role => {
      const { club, president } = await makeClub();
      const show = await makeClubShow(club, president);
      const entrant = await makeEntrant(100);
      await enter(entrant, show.id);
      const treasuryBefore = await treasuryOf(club.id);

      const res = await cancelAs(accounts[role], show.id);

      expect(res.status).toBe(403);
      const after = await showRow(show.id);
      expect(after.status).toBe('open');
      expect(after.feeEscrow).toBe(25);
      expect(after.prizeEscrow).toBe(1_000);
      expect(await moneyOf(entrant.owner.id)).toBe(75);
      expect(await treasuryOf(club.id)).toBe(treasuryBefore);
    },
  );

  it('refuses the club president who created the show, even checked in as a player (403)', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const token = generateTestToken({ id: president.id, email: president.email, role: 'user' });
    const device = await checkedInDeviceCookie(president.id);

    const res = await cancelAs({ token, device }, show.id);

    expect(res.status).toBe(403);
    expect((await showRow(show.id)).status).toBe('open');
  });

  it('the owner cancels a club show: every fee refunded, the held prize back in the treasury', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const first = await makeEntrant(100);
    const second = await makeEntrant(40);
    await enter(first, show.id);
    await enter(second, show.id);
    expect(await treasuryOf(club.id)).toBe(99_000);
    expect(await moneyOf(first.owner.id)).toBe(75);
    const escrowBefore = await escrowAccountBalance();

    const res = await cancelAs(accounts.owner, show.id);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      showId: show.id,
      refundedEntries: 2,
      feesRefunded: 50,
      prizeReturned: 1_000,
    });
    const after = await showRow(show.id);
    expect(after.status).toBe('cancelled');
    expect(after.feeEscrow).toBe(0);
    expect(after.prizeEscrow).toBe(0);
    expect(await moneyOf(first.owner.id)).toBe(100);
    expect(await moneyOf(second.owner.id)).toBe(40);
    expect(await treasuryOf(club.id)).toBe(100_000);
    expect(await escrowAccountBalance()).toBe(escrowBefore - 1_050);
    // Each fee left the escrow for its own entrant, on the record, once.
    for (const [entrant, balanceAfter] of [
      [first, 100],
      [second, 40],
    ]) {
      expect(await cancelLedgerOf(entrant.owner.id, show.id)).toEqual([
        {
          type: 'debit',
          amount: 25,
          category: 'showCancelledEntryRefund',
          balanceAfter: null,
          metadata: { showId: show.id, systemAccount: 'showEscrow', systemAccountSide: 'debit' },
        },
        {
          type: 'credit',
          amount: 25,
          category: 'showCancelledEntryFeeRefund',
          balanceAfter,
          metadata: { showId: show.id },
        },
      ]);
    }
  });

  it('a second cancel is refused and changes nothing; two at once refund once', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const entrant = await makeEntrant(100);
    await enter(entrant, show.id);

    const [a, b] = await Promise.all([cancelAs(accounts.owner, show.id), cancelAs(accounts.owner, show.id)]);

    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const third = await cancelAs(accounts.owner, show.id);
    expect(third.status).toBe(409);
    expect(third.body.code).toBe('showAlreadyCancelled');
    expect(await moneyOf(entrant.owner.id)).toBe(100);
    expect(await treasuryOf(club.id)).toBe(100_000);
    const after = await showRow(show.id);
    expect(after).toMatchObject({ status: 'cancelled', feeEscrow: 0, prizeEscrow: 0 });
  });

  it('refuses a show that has already run (409) and changes nothing', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    await prisma.show.update({
      where: { id: show.id },
      data: { closeDate: new Date(Date.now() - 60 * 60 * 1000) },
    });
    await executeClosedShows({ body: { showIds: [show.id] } }, null);
    const ran = await showRow(show.id);
    expect(ran.status).toBe('completed');
    const treasuryBefore = await treasuryOf(club.id);

    const res = await cancelAs(accounts.owner, show.id);

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('showAlreadyRun');
    expect((await showRow(show.id)).status).toBe('completed');
    expect(await treasuryOf(club.id)).toBe(treasuryBefore);
  });

  it('a player-hosted show: fees refunded, the host gets the prize it paid back', async () => {
    const host = await makeUser('user', 1_000);
    const res = fakeRes();
    await createShow(
      {
        user: { id: host.id, role: 'user' },
        body: { name: `${prefix}-${uid()}`, discipline: 'Dressage', level: 1, entryFee: 10 },
      },
      res,
    );
    expect(res.statusCode).toBe(201);
    const show = res.body.data.show;
    showIds.push(show.id);
    expect(await moneyOf(host.id)).toBe(900);
    const entrant = await makeEntrant(50);
    await enter(entrant, show.id);

    const cancelled = await cancelAs(accounts.owner, show.id);

    expect(cancelled.status).toBe(200);
    expect(await moneyOf(entrant.owner.id)).toBe(50);
    expect(await moneyOf(host.id)).toBe(1_000);
    expect(await showRow(show.id)).toMatchObject({
      status: 'cancelled',
      feeEscrow: 0,
      prizeEscrow: 0,
    });
  });

  it('a cancelled show is not run by the overnight executor and takes no more entries', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president, 0);
    await cancelAs(accounts.owner, show.id);
    await prisma.show.update({
      where: { id: show.id },
      data: { closeDate: new Date(Date.now() - 60 * 60 * 1000) },
    });

    await executeClosedShows({ body: { showIds: [show.id] } }, null);

    expect((await showRow(show.id)).status).toBe('cancelled');
    expect(await treasuryOf(club.id)).toBe(100_000);
    const late = await makeEntrant(10);
    const res = fakeRes();
    await enterCompetitionShow({ user: { id: late.owner.id }, body: { horseId: late.horse.id, showId: show.id } }, res);
    expect(res.statusCode).not.toBe(201);
  });

  it('answers 404 for a show that does not exist', async () => {
    const res = await cancelAs(accounts.owner, 2_000_000_000);
    expect(res.status).toBe(404);
  });
});

describe('a cancelled show leaves no trace for its entrants (P-25m)', () => {
  let ownerAccount;

  beforeAll(async () => {
    ownerAccount = await makeAccount('owner');
  }, 60000);

  it('frees the horse discipline slot the cancelled show was using', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president, 0);
    const entrant = await makeEntrant(10);
    await enter(entrant, show.id);
    expect((await loadActiveDisciplineTypes(prisma, [entrant.horse.id])).get(entrant.horse.id)).toHaveLength(1);

    expect((await cancelAs(ownerAccount, show.id)).status).toBe(200);

    expect((await loadActiveDisciplineTypes(prisma, [entrant.horse.id])).get(entrant.horse.id)).toEqual([]);
  });

  it('drops the cancelled show from the entrant horse show list', async () => {
    const { club, president } = await makeClub();
    const kept = await makeClubShow(club, president, 0);
    const cancelled = await makeClubShow(club, president, 0);
    const entrant = await makeEntrant(10);
    await enter(entrant, kept.id);
    await enter(entrant, cancelled.id);
    expect((await getHorseShowResults(entrant.horse.id, { skip: 0, take: 20 })).total).toBe(2);

    expect((await cancelAs(ownerAccount, cancelled.id)).status).toBe(200);

    const list = await getHorseShowResults(entrant.horse.id, { skip: 0, take: 20 });
    expect(list.rows.map(row => row.showId)).toEqual([kept.id]);
    expect(list.total).toBe(1);
  });

  it('shows players nothing about a cancelled show: entries answer 404, results carry no show', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president, 0);
    const entrant = await makeEntrant(10);
    await enter(entrant, show.id);
    await cancelAs(ownerAccount, show.id);
    const token = generateTestToken({ id: entrant.owner.id, email: entrant.owner.email, role: 'user' });

    const res = await request(app)
      .get(`/api/v1/competition/show/${show.id}/entries`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin);

    expect(res.status).toBe(404);
    expect((await getShowResultsView(show.id, entrant.owner.id)).show).toBeNull();
  });
});

describe('a cancelled show is not listed to players and does not lock its club out (P-25m, review-2)', () => {
  let ownerAccount;

  beforeAll(async () => {
    ownerAccount = await makeAccount('owner');
  }, 60000);

  it.each([['status=cancelled'], ['status='], ['status=open'], ['']])(
    'GET /api/v1/shows?%s never returns the cancelled show to a player',
    async query => {
      const { club, president } = await makeClub();
      const kept = await makeClubShow(club, president, 0);
      const cancelled = await makeClubShow(club, president, 0);
      expect((await cancelAs(ownerAccount, cancelled.id)).status).toBe(200);
      const player = await makeAccount('user');

      const res = await request(app)
        .get(`/api/v1/shows?limit=50&${query}`)
        .set('Authorization', `Bearer ${player.token}`)
        .set('Origin', origin);

      expect(res.status).toBe(200);
      const ids = res.body.data.shows.map(show => show.id);
      expect(ids).not.toContain(cancelled.id);
      if (query !== 'status=cancelled') {
        expect(ids).toContain(kept.id);
      }
      expect(res.body.data.shows.every(show => show.status !== 'cancelled')).toBe(true);
    },
  );

  it('after the owner cancels a Showcase the club may start another once the gap has passed', async () => {
    const { club, president } = await makeClub();
    const first = await createClubShow({
      clubId: club.id,
      userId: president.id,
      name: `${prefix}-${uid()}`,
      discipline: 'Dressage',
      level: 1,
      entryFee: 0,
      kind: 'showcase',
    });
    showIds.push(first.id);
    expect((await cancelAs(ownerAccount, first.id)).status).toBe(200);
    await prisma.show.update({
      where: { id: first.id },
      data: { createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    });

    const second = await createClubShow({
      clubId: club.id,
      userId: president.id,
      name: `${prefix}-${uid()}`,
      discipline: 'Dressage',
      level: 1,
      entryFee: 0,
      kind: 'showcase',
    });
    showIds.push(second.id);
    expect(second.status).toBe('open');
  });
});

describe('a horse deleted since it was entered: its fee goes back too (Equoria-p23de)', () => {
  const barrierClient = createBarrierClient();
  let ownerAccount;

  beforeAll(async () => {
    ownerAccount = await makeAccount('owner');
  }, 60000);
  afterAll(() => barrierClient.$disconnect());

  const deleteHorse = ({ horse }) => prisma.horse.delete({ where: { id: horse.id } });
  /** The refunds the player got back for this show, as the player's own ledger lists them. */
  const refundsOf = async (userId, showId) =>
    (await cancelLedgerOf(userId, showId)).filter(row => row.type === 'credit').map(row => row.amount);
  const lockUser = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

  it('refunds the deleted horse and the horse still entered, and holds no coin back', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const still = await makeEntrant(100);
    const gone = await makeEntrant(40);
    await enter(still, show.id);
    await enter(gone, show.id);
    await deleteHorse(gone);
    const escrowBefore = await escrowAccountBalance();

    const res = await cancelAs(ownerAccount, show.id);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ refundedEntries: 2, feesRefunded: 50, prizeReturned: 1_000 });
    expect(await moneyOf(still.owner.id)).toBe(100);
    expect(await moneyOf(gone.owner.id)).toBe(40);
    expect(await showRow(show.id)).toMatchObject({ status: 'cancelled', feeEscrow: 0, prizeEscrow: 0 });
    expect(await escrowAccountBalance()).toBe(escrowBefore - 1_050);
    expect(await refundsOf(gone.owner.id, show.id)).toEqual([25]);

    expect((await cancelAs(ownerAccount, show.id)).status).toBe(409);
    expect(await moneyOf(gone.owner.id)).toBe(40);
  });

  it('one player, three horses, two deleted: each fee comes back once, and no other show is touched', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const other = await makeClubShow(club, president, 10);
    const first = await makeEntrant(200);
    const second = await makeEntrant(0, first.owner);
    const third = await makeEntrant(0, first.owner);
    for (const entrant of [first, second, third]) {
      await enter(entrant, show.id);
    }
    await enter(second, other.id);
    expect(await moneyOf(first.owner.id)).toBe(115);
    await deleteHorse(second);
    await deleteHorse(third);

    const res = await cancelAs(ownerAccount, show.id);

    expect(res.body.data).toMatchObject({ refundedEntries: 3, feesRefunded: 75 });
    expect(await moneyOf(first.owner.id)).toBe(190);
    expect(await refundsOf(first.owner.id, show.id)).toEqual([25, 25, 25]);
    expect(await showRow(show.id)).toMatchObject({ status: 'cancelled', feeEscrow: 0 });
    expect(await showRow(other.id)).toMatchObject({ status: 'open', feeEscrow: 10 });
  });

  it('cancels nothing when the held fees cannot cover the deleted horse, and works once they can', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const still = await makeEntrant(25);
    const gone = await makeEntrant(25);
    await enter(still, show.id);
    await enter(gone, show.id);
    await deleteHorse(gone);
    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: 49 } });

    expect((await cancelAs(ownerAccount, show.id)).status).toBe(500);

    expect(await showRow(show.id)).toMatchObject({ status: 'open', feeEscrow: 49, prizeEscrow: 1_000 });
    expect(await moneyOf(still.owner.id)).toBe(0);
    expect(await moneyOf(gone.owner.id)).toBe(0);

    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: 50 } });
    expect((await cancelAs(ownerAccount, show.id)).status).toBe(200);
    expect(await moneyOf(still.owner.id)).toBe(25);
    expect(await moneyOf(gone.owner.id)).toBe(25);
  });

  it('a horse entered and deleted while the cancel waits: refused, nothing changed, then refunded', async () => {
    const { club, president } = await makeClub();
    const show = await makeClubShow(club, president);
    const seen = await makeEntrant(25);
    const late = await makeEntrant(25);
    await enter(seen, show.id);
    const barrier = await holdLock(barrierClient, lockUser(seen.owner.id));
    const cancelling = cancelShowByOwner(show.id).then(
      () => null,
      error => error,
    );
    try {
      await barrier.waitForQueued(1);
      await enter(late, show.id);
      await deleteHorse(late);
    } finally {
      await barrier.release();
    }

    expect(await cancelling).toMatchObject({ code: 'showFieldChanged', status: 409 });
    expect(await showRow(show.id)).toMatchObject({ status: 'open', feeEscrow: 50, prizeEscrow: 1_000 });
    expect(await moneyOf(seen.owner.id)).toBe(0);
    expect(await moneyOf(late.owner.id)).toBe(0);

    expect(await cancelShowByOwner(show.id)).toMatchObject({ refundedEntries: 2, feesRefunded: 50 });
    expect(await moneyOf(seen.owner.id)).toBe(25);
    expect(await moneyOf(late.owner.id)).toBe(25);
  });
});

/** The static path a `use()` layer is mounted at ('' for '/'). Unreadable mounts fail loudly. */
function mountPathOf(layer) {
  const match = layer.regexp.source.match(/^\^((?:\\\/(?:[\w-]|\\\.)+)*)\\\/\?\(\?=\\\/\|\$\)$/);
  if (!match) {
    throw new Error(`route walk cannot read the mount ${layer.regexp.source}`);
  }
  return match[1].replace(/\\\//g, '/').replace(/\\\./g, '.');
}

/** Every route the mounted app answers: { method, path }. */
function collectRoutes(router, prefix = '') {
  const found = [];
  for (const layer of router.stack) {
    if (layer.route) {
      if (typeof layer.route.path !== 'string') {
        throw new Error(`route walk cannot read the route path under ${prefix}`);
      }
      const path = layer.route.path === '/' && prefix ? prefix : prefix + layer.route.path;
      for (const method of Object.keys(layer.route.methods)) {
        found.push({ method, path });
      }
    } else if (layer.handle?.stack) {
      found.push(...collectRoutes(layer.handle, prefix + mountPathOf(layer)));
    }
  }
  return found;
}

describe('no player or club route edits or cancels a created show (P-25k)', () => {
  const routes = collectRoutes(app._router);
  const showRoutes = routes.filter(route => /show/i.test(route.path));

  it('the walk really reaches the show routes', () => {
    expect(showRoutes).toEqual(
      expect.arrayContaining([
        { method: 'post', path: '/api/v1/shows/create' },
        { method: 'get', path: '/api/v1/shows' },
        { method: 'post', path: '/api/v1/admin/shows/:id/cancel' },
      ]),
    );
  });

  it('no show route is a PUT, PATCH or DELETE', () => {
    expect(showRoutes.filter(route => ['put', 'patch', 'delete'].includes(route.method))).toEqual([]);
  });

  it('the only route that cancels a show is the owner-only admin one', () => {
    const cancelRoutes = routes.filter(route => /cancel/i.test(route.path) && /show/i.test(route.path));
    expect(cancelRoutes).toEqual([{ method: 'post', path: '/api/v1/admin/shows/:id/cancel' }]);
  });

  it('a club president cannot reach the club show service by any route but create', () => {
    const clubShowRoutes = routes.filter(
      route => /club/i.test(route.path) && /show/i.test(route.path) && route.method !== 'get',
    );
    expect(clubShowRoutes.every(route => route.method === 'post')).toBe(true);
    expect(clubShowRoutes.some(route => /cancel|edit|update/i.test(route.path))).toBe(false);
  });
});
