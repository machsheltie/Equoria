/**
 * Parades are created only by the game's seasonal events and by clubs
 * (Equoria-3s28k; owner rulings Q-DESK-487, 524, 525, 526, 527, 528, 551, 800,
 * 801, 802, 820).
 *
 * Old contract (the bead's acceptance text): a club Parade's entry fees are also
 * paid out 50/30/20. New ruling, applied here: Q-DESK-820 (A, 2026-12-16) sends
 * every club show's entry fees into that club's balance, and Q-DESK-802 (A) has
 * the balance pay the prize, so a club Parade pays the club's automatic prize
 * (1,000) and its fees go to the club. A game-run Parade pays 100% of its entry
 * fees to the top three.
 *
 * Real database, real controllers and the real overnight executor, no mocks.
 *
 * Game-wide suite lock exclusive (Equoria-qh81m): the file asserts the
 * game-wide show escrow and burn balances, so another file paying into them at
 * the same moment breaks the count. It runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { createShow } from '../shows/showController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { testRunQuarantinedShow, runQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { createClubShow, ClubShowRefusal } from '../shows/clubShowService.mjs';
import { createEventParade, EventParadeRefusal } from '../shows/eventParadeService.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-3s28k';
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
const showIds = [];
const clubIds = [];
const themeIds = [];

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(
    () => prisma.staffActionLog.deleteMany({ where: { targetType: 'show', targetId: { in: showIds.map(String) } } }),
    'staffActionLog',
  );
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } }), 'seasonalTheme');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'groom');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'rider');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}, 60000);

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

async function makeUser(money = 0) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Maker',
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeClub(treasuryBalance = 100_000) {
  const president = await makeUser();
  const officer = await makeUser();
  const outsider = await makeUser();
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'parade creation test club',
      leaderId: president.id,
      treasuryBalance,
    },
  });
  clubIds.push(club.id);
  await prisma.clubMembership.createMany({
    data: [
      { clubId: club.id, userId: president.id, role: 'president' },
      { clubId: club.id, userId: officer.id, role: 'officer' },
    ],
  });
  return { club, president, officer, outsider };
}

const treasuryOf = async clubId =>
  (await prisma.club.findUnique({ where: { id: clubId }, select: { treasuryBalance: true } })).treasuryBalance;
const accountBalance = async name =>
  Number((await prisma.systemAccount.findUnique({ where: { name }, select: { balance: true } }))?.balance ?? 0);
const moneyOf = async userId =>
  Number((await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money);

async function makeEntrant(money) {
  const owner = await makeUser(money);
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
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: owner.id }, riderIds);
  await giveEligibleGroom(prisma, { horseId: horse.id, userId: owner.id }, groomIds);
  return { owner, horse };
}

async function enterAll(show, entrants) {
  for (const entrant of entrants) {
    const res = fakeRes();
    await enterCompetitionShow(
      { user: { id: entrant.owner.id }, body: { horseId: entrant.horse.id, showId: show.id } },
      res,
    );
    expect(res.statusCode).toBe(201);
  }
}

async function runShow(show) {
  await prisma.show.update({ where: { id: show.id }, data: { closeDate: new Date(Date.now() - 3_600_000) } });
  await executeClosedShows({ body: { showIds: [show.id] } }, null);
  return prisma.show.findUnique({ where: { id: show.id } });
}

const prizesByPlacement = async showId =>
  (await prisma.competitionResult.findMany({ where: { showId }, orderBy: { placement: 'asc' } })).map(r =>
    Number(r.prizeWon ?? 0),
  );

let themeMonth = 2040;
/** A published theme for a month nobody else uses, and a moment inside it. */
async function publishedThemeMoment() {
  themeMonth += 1;
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: `${themeMonth}-06`, name: `${prefix} theme`, status: 'published', publishedAt: new Date() },
  });
  themeIds.push(theme.id);
  return new Date(`${themeMonth}-06-15T16:00:00Z`);
}

async function makeEventParade(entryFee) {
  const now = await publishedThemeMoment();
  const show = await createEventParade({ name: `${prefix}-event-${uid()}`, discipline: 'Dressage', entryFee }, { now });
  showIds.push(show.id);
  // The theme month is far ahead so no other file's theme collides; the window opens now.
  return prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date(Date.now() - 60_000), closeDate: new Date(Date.now() + 86_400_000) },
  });
}

async function makeClubParade(club, officer, entryFee) {
  const show = await createClubShow({
    clubId: club.id,
    userId: officer.id,
    name: `${prefix}-parade-${uid()}`,
    discipline: 'Dressage',
    entryFee,
    showType: 'parade',
  });
  showIds.push(show.id);
  return show;
}

describe('a player cannot create a Parade (Q-DESK-487)', () => {
  it('refuses a player-hosted show asked to be a Parade, with no charge and no show', async () => {
    const host = await makeUser(5000);
    const name = `${prefix}-player-${uid()}`;
    const res = fakeRes();
    await createShow(
      { user: { id: host.id }, body: { name, discipline: 'Dressage', entryFee: 10, showType: 'parade' } },
      res,
    );
    expect(res.statusCode).toBe(403);
    expect(res.body).toMatchObject({ success: false, code: 'paradesNotPlayerHosted' });
    expect(await prisma.show.count({ where: { name } })).toBe(0);
    expect(await moneyOf(host.id)).toBe(5000);
  });

  it('a player-hosted show is still a ridden show', async () => {
    const host = await makeUser(5000);
    const res = fakeRes();
    await createShow(
      { user: { id: host.id }, body: { name: `${prefix}-ridden-${uid()}`, discipline: 'Dressage', entryFee: 10 } },
      res,
    );
    expect(res.statusCode).toBe(201);
    showIds.push(res.body.data.show.id);
    expect(res.body.data.show.showType).toBe('ridden');
  });

  it('a club show cannot be made another type, and a non-officer cannot create a club Parade', async () => {
    const { club, outsider, officer } = await makeClub();
    await expect(
      createClubShow({
        clubId: club.id,
        userId: officer.id,
        name: `${prefix}-x-${uid()}`,
        discipline: 'Dressage',
        showType: 'conformation',
      }),
    ).rejects.toMatchObject({ code: 'invalidClubShow' });
    await expect(
      createClubShow({
        clubId: club.id,
        userId: outsider.id,
        name: `${prefix}-x-${uid()}`,
        discipline: 'Dressage',
        showType: 'parade',
      }),
    ).rejects.toBeInstanceOf(ClubShowRefusal);
    expect(await treasuryOf(club.id)).toBe(100_000);
  });
});

describe('a club creates a Parade (Q-DESK-526, 800, 802)', () => {
  it('an officer creates one: it is a Parade, the treasury pays the automatic 1,000 and holds it', async () => {
    const { club, officer } = await makeClub();
    const show = await makeClubParade(club, officer, 40);
    expect(show).toMatchObject({
      showType: 'parade',
      createdByClubId: club.id,
      createdByUserId: null,
      entryFee: 40,
      prize: 1000,
      prizeEscrow: 1000,
      status: 'open',
    });
    expect(await treasuryOf(club.id)).toBe(99_000);
  });

  it('is refused, changing nothing, when the treasury cannot cover the prize', async () => {
    const { club, officer } = await makeClub(999);
    await expect(
      createClubShow({
        clubId: club.id,
        userId: officer.id,
        name: `${prefix}-p-${uid()}`,
        discipline: 'Dressage',
        showType: 'parade',
      }),
    ).rejects.toMatchObject({ code: 'clubTreasuryShort' });
    expect(await treasuryOf(club.id)).toBe(999);
  });

  it('counts within the club 10 shows a week', async () => {
    const { club, president } = await makeClub(100_000);
    for (let i = 0; i < 10; i += 1) {
      showIds.push(
        (
          await createClubShow({
            clubId: club.id,
            userId: president.id,
            name: `${prefix}-w-${uid()}`,
            discipline: 'Dressage',
            showType: 'parade',
          })
        ).id,
      );
    }
    await expect(
      createClubShow({
        clubId: club.id,
        userId: president.id,
        name: `${prefix}-w-${uid()}`,
        discipline: 'Dressage',
        showType: 'parade',
      }),
    ).rejects.toMatchObject({ code: 'clubWeeklyShowLimitReached' });
  });

  // Q-DESK-1065 (2026-12-22, Equoria-eb13w). Old contract: a club Parade could be
  // opened for one level (Q-DESK-526 left the level choice). New: a Parade is open to
  // every horse, so a level is refused and nothing is charged.
  it('takes no level: a Parade is open to every horse', async () => {
    const { club, officer } = await makeClub();
    const name = `${prefix}-levelled-${uid()}`;
    await expect(
      createClubShow({
        clubId: club.id,
        userId: officer.id,
        name,
        discipline: 'Dressage',
        level: 3,
        showType: 'parade',
      }),
    ).rejects.toMatchObject({ code: 'invalidClubShow' });
    expect(await prisma.show.count({ where: { name } })).toBe(0);
    expect(await treasuryOf(club.id)).toBe(100_000);
    const open = await makeClubParade(club, officer, 0);
    expect(open).toMatchObject({ levelMin: 1, levelMax: 999 });
  });

  it('an officer creates one over HTTP, ignoring a prize or host the client sends; edit and cancel doors do not exist', async () => {
    const { club, officer } = await makeClub();
    const token = generateTestToken({ id: officer.id, email: `${officer.email}`, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const send = (method, path, body) => {
      const agent = request(app);
      return agent[method](path)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send(body);
    };

    const res = await send('post', '/api/v1/shows/club', {
      clubId: club.id,
      name: `${prefix}-http-${uid()}`,
      discipline: 'Dressage',
      entryFee: 25,
      showType: 'parade',
      prize: 999_999,
      createdByUserId: officer.id,
    });
    expect(res.status).toBe(201);
    const created = res.body.data.show;
    showIds.push(created.id);
    expect(created).toMatchObject({ showType: 'parade', prize: 1000, createdByClubId: club.id, createdByUserId: null });
    expect(await treasuryOf(club.id)).toBe(99_000);

    const before = await prisma.show.findUnique({ where: { id: created.id } });
    for (const [method, path] of [
      ['put', `/api/v1/shows/${created.id}`],
      ['patch', `/api/v1/shows/${created.id}`],
      ['delete', `/api/v1/shows/${created.id}`],
      ['post', `/api/v1/shows/${created.id}/cancel`],
      ['patch', `/api/v1/shows/club/${created.id}`],
      ['delete', `/api/v1/shows/club/${created.id}`],
    ]) {
      const refused = await send(method, path, { entryFee: 0, prize: 5000, status: 'cancelled' });
      expect([404, 405]).toContain(refused.status);
    }
    expect(await prisma.show.findUnique({ where: { id: created.id } })).toEqual(before);
    expect(await treasuryOf(club.id)).toBe(99_000);
  });

  it('an outsider is refused over HTTP (403)', async () => {
    const { club, outsider } = await makeClub();
    const token = generateTestToken({ id: outsider.id, email: outsider.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/shows/club')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ clubId: club.id, name: `${prefix}-no-${uid()}`, discipline: 'Dressage', showType: 'parade' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('notClubOfficer');
  });
});

describe('the game creates the seasonal event Parade (Q-DESK-487, 524, 588)', () => {
  it('refuses when the month has no published theme, and is never given a default entry fee', async () => {
    await expect(
      createEventParade(
        { name: `${prefix}-e-${uid()}`, discipline: 'Dressage', entryFee: 50 },
        { now: new Date('2090-01-15T16:00:00Z') },
      ),
    ).rejects.toMatchObject({ code: 'themeNotPublished' });
    const now = await publishedThemeMoment();
    await expect(
      createEventParade({ name: `${prefix}-e-${uid()}`, discipline: 'Dressage' }, { now }),
    ).rejects.toBeInstanceOf(EventParadeRefusal);
    await expect(
      createEventParade({ name: `${prefix}-e-${uid()}`, discipline: 'Dressage', entryFee: 100_001 }, { now }),
    ).rejects.toMatchObject({ code: 'invalidEventParade' });
  });

  it('creates a hostless, clubless Parade with the fee Stacey set and no prize of its own', async () => {
    const show = await makeEventParade(75);
    expect(show).toMatchObject({
      showType: 'parade',
      entryFee: 75,
      prize: 0,
      prizeEscrow: 0,
      feeEscrow: 0,
      createdByUserId: null,
      createdByClubId: null,
      status: 'open',
    });
  });
});

describe('a game-run Parade pays 100% of its entry fees to the top three 50/30/20 (P-24, P-24a)', () => {
  it('four entrants at 100 coins: 400 coins paid 200/120/80, nothing to burn, nothing held', async () => {
    const show = await makeEventParade(100);
    const entrants = [await makeEntrant(150), await makeEntrant(150), await makeEntrant(150), await makeEntrant(150)];
    await enterAll(show, entrants);
    const burnBefore = await accountBalance('burn');
    const escrowBefore = await accountBalance('showEscrow');

    const after = await runShow(show);
    expect(after).toMatchObject({ status: 'completed', feeEscrow: 0, prizeEscrow: 0, prize: 400 });
    expect(await prizesByPlacement(show.id)).toEqual([200, 120, 80, 0]);
    const paidTotal = (await Promise.all(entrants.map(async e => (await moneyOf(e.owner.id)) - 50))).reduce(
      (a, b) => a + b,
      0,
    );
    expect(paidTotal).toBe(400);
    expect(await accountBalance('burn')).toBe(burnBefore);
    expect(await accountBalance('showEscrow')).toBe(escrowBefore - 400);
  }, 120_000);

  it('two entrants share the whole pot 62.5% / 37.5%, and one entrant takes all of it', async () => {
    const two = await makeEventParade(100);
    await enterAll(two, [await makeEntrant(100), await makeEntrant(100)]);
    const burnBefore = await accountBalance('burn');
    await runShow(two);
    expect(await prizesByPlacement(two.id)).toEqual([125, 75]);

    const one = await makeEventParade(100);
    await enterAll(one, [await makeEntrant(100)]);
    await runShow(one);
    expect(await prizesByPlacement(one.id)).toEqual([100]);
    expect(await accountBalance('burn')).toBe(burnBefore);
  }, 120_000);

  it('a free Parade pays nothing and breaks nothing', async () => {
    const show = await makeEventParade(0);
    await enterAll(show, [await makeEntrant(0), await makeEntrant(0)]);
    const after = await runShow(show);
    expect(after).toMatchObject({ status: 'completed', prize: 0, prizeEscrow: 0, feeEscrow: 0 });
    expect(await prizesByPlacement(show.id)).toEqual([0, 0]);
  }, 120_000);

  it('a Parade nobody entered completes and leaves no coins held', async () => {
    const show = await makeEventParade(100);
    const after = await runShow(show);
    expect(after).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
  }, 60_000);
});

describe('a club Parade pays the club prize, shared in full on a short field (Q-DESK-551, 820)', () => {
  it('two entrants: the 1,000 prize goes 625/375, the 80 in fees to the club, nothing comes back', async () => {
    const { club, officer } = await makeClub();
    const show = await makeClubParade(club, officer, 40);
    const entrants = [await makeEntrant(100), await makeEntrant(100)];
    await enterAll(show, entrants);
    const burnBefore = await accountBalance('burn');
    const escrowBefore = await accountBalance('showEscrow');

    const after = await runShow(show);
    expect(after).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
    expect(await prizesByPlacement(show.id)).toEqual([625, 375]);
    expect(await treasuryOf(club.id)).toBe(99_000 + 80);
    expect(await accountBalance('burn')).toBe(burnBefore);
    expect(await accountBalance('showEscrow')).toBe(escrowBefore - 80 - 1000);
  }, 120_000);

  it('one entrant takes the whole 1,000; three or more split 500/300/200', async () => {
    const { club, officer } = await makeClub();
    const one = await makeClubParade(club, officer, 0);
    await enterAll(one, [await makeEntrant(0)]);
    await runShow(one);
    expect(await prizesByPlacement(one.id)).toEqual([1000]);
    expect(await treasuryOf(club.id)).toBe(99_000);

    const three = await makeClubParade(club, officer, 0);
    await enterAll(three, [await makeEntrant(0), await makeEntrant(0), await makeEntrant(0)]);
    await runShow(three);
    expect(await prizesByPlacement(three.id)).toEqual([500, 300, 200]);
    expect(await treasuryOf(club.id)).toBe(98_000);
  }, 120_000);

  it('a club Parade nobody entered returns its whole prize to the club (Q-DESK-812)', async () => {
    const { club, officer } = await makeClub();
    const show = await makeClubParade(club, officer, 10);
    expect(await treasuryOf(club.id)).toBe(99_000);
    await runShow(show);
    expect(await treasuryOf(club.id)).toBe(100_000);
  }, 60_000);
});

describe("the owner's Run Show on a quarantined game-run Parade pays its pot (P-24)", () => {
  it('the test run plans the 62.5/37.5 pot and keeps nothing; Run Show pays it, and the fees are not burned', async () => {
    const show = await makeEventParade(100);
    const entrants = [await makeEntrant(100), await makeEntrant(100)];
    await enterAll(show, entrants);
    await prisma.show.update({
      where: { id: show.id },
      data: {
        closeDate: new Date(Date.now() - 24 * 60 * 60 * 1000),
        status: 'quarantined',
        executionAttempts: 3,
        stagedOrdering: entrants.map((e, i) => ({
          horseId: e.horse.id,
          userId: e.owner.id,
          horseName: e.horse.name,
          score: 80 - i,
          placement: i + 1,
          riderId: null,
        })),
      },
    });
    const actor = { id: (await makeUser()).id, role: 'owner' };
    const burnBefore = await accountBalance('burn');

    const tested = await testRunQuarantinedShow(show.id, { actor });
    expect(tested).toMatchObject({ passed: true });
    // A test run keeps nothing: the fees are still held as fees.
    expect(await prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true, prize: true } })).toEqual({
      feeEscrow: 200,
      prize: 0,
    });

    const run = await runQuarantinedShow(show.id, { actor });
    expect(run).toMatchObject({ status: 'completed' });
    expect(await moneyOf(entrants[0].owner.id)).toBe(125);
    expect(await moneyOf(entrants[1].owner.id)).toBe(75);
    expect(
      await prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true, prizeEscrow: true } }),
    ).toEqual({
      feeEscrow: 0,
      prizeEscrow: 0,
    });
    expect(await accountBalance('burn')).toBe(burnBefore);
  }, 90_000);
});
