/**
 * A show checks a horse's level at entry (Equoria-eb13w).
 *
 * Competition bible: "Horse must meet the show's level/range requirement where
 * levels are used." The level is the horse's level in the SHOW'S discipline,
 * from its score there (the ten stats' 50/30/20 base, plus training, plus
 * saddle and bridle; owner rulings 2026-10-19 O6 and 2026-10-23 q59), never
 * from XP (R9). Conformation shows judge the conformation score (2026-10-07).
 * A horse whose score climbs past the level after entering stays in (same
 * ruling). Parades are open to every horse (Q-DESK-1065, 2026-12-22).
 *
 * Real app, real JWT and CSRF, real database. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  competitionDateOfBirth,
  giveEligibleRider,
  giveEligibleGroom,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createClubShow } from '../shows/clubShowService.mjs';
import { createShow } from '../shows/showController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';

const prefix = 'TestFixture-eb13w';
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const fee = 50;
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const riderIds = [];
const groomIds = [];
const clubIds = [];
const cleanup = createCleanupTracker();
let host;

async function makeUser(money = 10_000) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${tag}@test.local`,
      username: `eb13w${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Level',
      lastName: 'Tester',
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

/**
 * A horse whose Dressage score (precision 50%, flexibility 30%, obedience 20%)
 * is exactly `dressage`: all three stats carry it.
 */
const dressageStats = dressage => ({
  precision: dressage,
  flexibility: dressage,
  obedience: dressage,
});

async function makeHorse(userId, data = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      ...data,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId }, riderIds);
  return horse;
}

async function makeShow(data = {}) {
  const closeDate = new Date(Date.now() + 7 * dayMs);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      discipline: 'Dressage',
      entryFee: fee,
      levelMin: 3,
      levelMax: 6,
      prize: 0,
      runDate: closeDate,
      closeDate,
      openDate: new Date(Date.now() - 60_000),
      status: 'open',
      createdByUserId: host.id,
      ...data,
    },
  });
  showIds.push(show.id);
  return show;
}

function tokenFor(user) {
  return generateTestToken({ id: user.id, email: user.email, role: 'user' });
}

async function post(user, path, body) {
  const token = tokenFor(user);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const get = (user, path) =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(user)}`);

const enter = (user, show, horse, extra = {}) =>
  post(user, '/api/v1/competition/enter', { showId: show.id, horseId: horse.id, ...extra });

/** Every trace an entry would leave. */
async function traces(user, show) {
  const [row, showRow, entries, ledger, weekly] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } }),
    prisma.showEntry.count({ where: { showId: show.id } }),
    prisma.userTransaction.count({ where: { userId: user.id } }),
    prisma.weeklyTaskProgress.count({ where: { userId: user.id } }),
  ]);
  return {
    money: Number(row.money),
    feeEscrow: Number(showRow.feeEscrow),
    entries,
    ledger,
    weekly,
  };
}

async function runShow(show) {
  await prisma.show.update({
    where: { id: show.id },
    data: { closeDate: new Date(Date.now() - 3_600_000) },
  });
  await executeClosedShows({ body: { showIds: [show.id] } }, null);
  return prisma.show.findUnique({ where: { id: show.id } });
}

/** A show opened through the hosting action, so its prize is really held. */
async function hostShow(level) {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  await createShow(
    {
      user: { id: host.id, role: 'user' },
      body: { name: `${prefix}-hosted-${uid()}`, discipline: 'Dressage', entryFee: fee, level },
    },
    res,
  );
  expect(res.statusCode).toBe(201);
  showIds.push(res.body.data.show.id);
  return res.body.data.show;
}

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'clubs');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  host = await makeUser(1_000_000);
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('a ridden show takes only horses at its level', () => {
  let player;
  let show;
  let below;
  let bottom;
  let top;
  let above;

  beforeAll(async () => {
    player = await makeUser();
    show = await makeShow(); // Dressage, Levels 3 to 6 (scores 100 to 299)
    below = await makeHorse(player.id, dressageStats(99)); // Level 2
    bottom = await makeHorse(player.id, dressageStats(100)); // Level 3
    top = await makeHorse(player.id, dressageStats(299)); // Level 6
    above = await makeHorse(player.id, dressageStats(300)); // Level 7
  }, 60000);

  it.each([
    ['below', () => below, 2],
    ['above', () => above, 7],
  ])('refuses a horse %s the range and changes nothing', async (_side, horse, level) => {
    const before = await traces(player, show);
    const res = await enter(player, show, horse());
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      code: 'showLevelRequired',
      message: `This show is for Level 3 to 6 horses in Dressage. This horse is Level ${level}.`,
    });
    expect(await traces(player, show)).toEqual(before);
  });

  it('gives the same code and reason in the entry list, before any entry', async () => {
    const res = await get(player, `/api/v1/competition/show/${show.id}/entry-options`);
    expect(res.status).toBe(200);
    expect(res.body.data.show).toMatchObject({ levelMin: 3, levelMax: 6 });
    const byId = new Map(res.body.data.horses.map(h => [h.horseId, h]));
    for (const [horse, level] of [
      [below, 2],
      [above, 7],
    ]) {
      const refused = await enter(player, show, horse);
      expect(byId.get(horse.id)).toMatchObject({
        eligible: false,
        code: refused.body.code,
        reason: refused.body.message,
      });
      expect(byId.get(horse.id).reason).toContain(`This horse is Level ${level}.`);
    }
    expect(byId.get(bottom.id)).toMatchObject({ eligible: true, code: null });
    expect(byId.get(top.id)).toMatchObject({ eligible: true, code: null });
  });

  it('takes the horses at the bottom and top levels, charging each once', async () => {
    const before = await traces(player, show);
    for (const horse of [bottom, top]) {
      expect((await enter(player, show, horse)).status).toBe(201);
    }
    const after = await traces(player, show);
    expect(after.money).toBe(before.money - 2 * fee);
    expect(after.feeEscrow).toBe(before.feeEscrow + 2 * fee);
    expect(after.entries).toBe(before.entries + 2);
  });

  it('ignores a level or score sent with the request', async () => {
    const res = await enter(player, show, above, { level: 3, horseLevel: 3, score: 100 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('showLevelRequired');
  });

  it('judges the level in the show discipline, not in another the horse is good at', async () => {
    const racer = await makeHorse(player.id, { speed: 200, stamina: 200, strength: 200 });
    const res = await enter(player, show, racer);
    expect(res.body).toMatchObject({
      code: 'showLevelRequired',
      message: 'This show is for Level 3 to 6 horses in Dressage. This horse is Level 1.',
    });
    const racing = await makeShow({ discipline: 'Racing', levelMin: 5, levelMax: 5 });
    expect((await enter(player, racing, racer)).status).toBe(201);
  });

  it.each([
    ['training', { disciplineScores: { Dressage: 5 } }],
    ['a saddle', { tack: { saddle: 'dressage-saddle' } }],
  ])('counts %s toward the level', async (_name, gain) => {
    const horse = await makeHorse(player.id, dressageStats(95)); // Level 2
    expect((await enter(player, show, horse)).body.code).toBe('showLevelRequired');
    await prisma.horse.update({ where: { id: horse.id }, data: gain });
    expect((await enter(player, show, horse)).status).toBe(201);
  });

  it('never lets XP decide: it neither refuses a horse in range nor admits one out of it', async () => {
    for (const horseXp of [0, 50_000]) {
      const inRange = await makeHorse(player.id, { ...dressageStats(150), horseXp });
      expect((await enter(player, show, inRange)).status).toBe(201);
      const outOfRange = await makeHorse(player.id, { ...dressageStats(20), horseXp });
      expect((await enter(player, show, outOfRange)).body.code).toBe('showLevelRequired');
    }
  });

  it('words a single level and an open top plainly', async () => {
    const single = await makeShow({ levelMin: 4, levelMax: 4 });
    expect((await enter(player, single, bottom)).body.message).toBe(
      'This show is for Level 4 horses in Dressage. This horse is Level 3.',
    );
    const openTop = await makeShow({ levelMin: 5, levelMax: 999 });
    expect((await enter(player, openTop, bottom)).body.message).toBe(
      'This show is for horses at Level 5 and up in Dressage. This horse is Level 3.',
    );
    expect((await enter(player, openTop, above)).status).toBe(201);
  });

  it('refuses the same way at a club show with a level', async () => {
    const president = await makeUser();
    const club = await prisma.club.create({
      data: {
        name: `${prefix}-club-${uid()}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'level check test club',
        leaderId: president.id,
        treasuryBalance: 10_000,
      },
    });
    clubIds.push(club.id);
    await prisma.clubMembership.create({
      data: { clubId: club.id, userId: president.id, role: 'president' },
    });
    const clubShow = await createClubShow({
      clubId: club.id,
      userId: president.id,
      name: `${prefix}-clubshow-${uid()}`,
      discipline: 'Dressage',
      level: 3,
      entryFee: fee,
    });
    showIds.push(clubShow.id);
    const before = await traces(player, clubShow);
    const res = await enter(player, clubShow, above);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('showLevelRequired');
    expect(await traces(player, clubShow)).toEqual(before);
    expect((await enter(player, clubShow, bottom)).status).toBe(201);
  });
});

describe('entries already in a show', () => {
  it('a horse that outgrows the level after entering stays in, is scored as it is and paid', async () => {
    const player = await makeUser();
    const show = await hostShow(3);
    const horse = await makeHorse(player.id, dressageStats(100));
    expect((await enter(player, show, horse)).status).toBe(201);
    const paid = Number((await prisma.user.findUnique({ where: { id: player.id } })).money);
    await prisma.horse.update({ where: { id: horse.id }, data: dressageStats(1000) });

    expect((await runShow(show)).status).toBe('completed');

    const result = await prisma.competitionResult.findFirst({
      where: { showId: show.id, horseId: horse.id },
    });
    expect(Number(result.score)).toBeGreaterThan(500);
    expect(Number(result.prizeWon)).toBeGreaterThan(0);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } })).toBe(1);
    const after = await prisma.user.findUnique({ where: { id: player.id } });
    expect(Number(after.money)).toBe(paid + Number(result.prizeWon));
  }, 90000);

  it('an out-of-level entry written before the rule runs and is paid; nothing is refunded', async () => {
    const player = await makeUser(100);
    const show = await hostShow(3);
    const horse = await makeHorse(player.id, dressageStats(900));
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: horse.id, userId: player.id, feePaid: 0 },
    });

    expect((await runShow(show)).status).toBe('completed');

    const result = await prisma.competitionResult.findFirst({
      where: { showId: show.id, horseId: horse.id },
    });
    expect(result.placement).toBe(1);
    expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(1);
    const after = await prisma.user.findUnique({ where: { id: player.id } });
    expect(Number(after.money)).toBe(100 + Number(result.prizeWon));
  }, 90000);
});

describe('the Home suggestion uses the level', () => {
  const competeShowIds = async user => {
    const res = await get(user, '/api/v1/next-actions');
    expect(res.status).toBe(200);
    return res.body.data.actions.filter(a => a.type === 'compete').map(a => a.metadata.showId);
  };

  it('does not suggest a show outside the horse level, and suggests one inside it', async () => {
    const soon = new Date(Date.now() + 2 * 60 * 1000);
    const show = await makeShow({ closeDate: soon, runDate: soon, levelMin: 3, levelMax: 3 });
    const strong = await makeUser();
    await makeHorse(strong.id, dressageStats(400));
    const fitting = await makeUser();
    await makeHorse(fitting.id, dressageStats(120));

    expect(await competeShowIds(strong)).not.toContain(show.id);
    expect(await competeShowIds(fitting)).toContain(show.id);
  });
});

describe('a Conformation show with a level judges the conformation score', () => {
  const conformation = score =>
    Object.fromEntries(
      ['head', 'neck', 'shoulders', 'back', 'hindquarters', 'legs', 'hooves', 'topline', 'overallConformation'].map(
        region => [region, score],
      ),
    );

  async function makeConformationEntrant(score) {
    const user = await makeUser();
    const horse = await makeHorse(user.id, { conformationScores: conformation(score) });
    const { groom } = await giveEligibleGroom(
      prisma,
      { horseId: horse.id, userId: user.id, assignment: { createdAt: new Date(Date.now() - 5 * dayMs) } },
      groomIds,
    );
    return { user, horse, groom };
  }

  const enterConformation = ({ user, horse, groom }, show) =>
    post(user, '/api/v1/competition/conformation/enter', {
      horseId: horse.id,
      groomId: groom.id,
      showId: show.id,
    });

  const conformationShow = data => makeShow({ discipline: 'Conformation', showType: 'conformation', ...data });

  it('refuses a horse above the level, takes one inside it, and says so before entry', async () => {
    const limited = await conformationShow({ levelMin: 1, levelMax: 1 });
    const high = await makeConformationEntrant(80); // Level 2
    const low = await makeConformationEntrant(40); // Level 1
    const message = 'This show is for Level 1 horses in Conformation. This horse is Level 2.';

    const before = await traces(high.user, limited);
    const refused = await enterConformation(high, limited);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ code: 'showLevelRequired', message });
    expect(await traces(high.user, limited)).toEqual(before);

    const verdict = await get(
      high.user,
      `/api/v1/competition/conformation/eligibility/${high.horse.id}?showId=${limited.id}`,
    );
    expect(verdict.body.data.eligible).toBe(false);
    expect(verdict.body.data.errors).toContain(message);

    expect((await enterConformation(low, limited)).status).toBe(201);
  });

  it('takes any horse at an open show, including one with no conformation scores', async () => {
    const open = await conformationShow({ levelMin: 1, levelMax: 999 });
    for (const score of [40, 80]) {
      expect((await enterConformation(await makeConformationEntrant(score), open)).status).toBe(201);
    }
    // Levels 1 to 10 cannot refuse anyone either: a conformation score tops out at Level 3.
    const upToTen = await conformationShow({ levelMin: 1, levelMax: 10 });
    const unscored = await makeConformationEntrant(40);
    await prisma.horse.update({
      where: { id: unscored.horse.id },
      data: { conformationScores: {} },
    });
    expect((await enterConformation(unscored, upToTen)).status).toBe(201);
  });

  const { legs: _omitted, ...oneRegionShort } = conformation(40);

  it.each([
    ['no scores', {}],
    ['one region missing', oneRegionShort],
  ])(
    'gives a horse with %s a plain refusal at a limited show, never a server error',
    async (_what, conformationScores) => {
      const limited = await conformationShow({ levelMin: 1, levelMax: 1 });
      const entrant = await makeConformationEntrant(40);
      await prisma.horse.update({ where: { id: entrant.horse.id }, data: { conformationScores } });
      const message =
        "This horse's conformation scores are not complete, so it cannot enter a show with a level limit.";

      const verdict = await get(
        entrant.user,
        `/api/v1/competition/conformation/eligibility/${entrant.horse.id}?showId=${limited.id}`,
      );
      expect(verdict.status).toBe(200);
      expect(verdict.body.data.eligible).toBe(false);
      expect(verdict.body.data.errors).toEqual([message]);

      const before = await traces(entrant.user, limited);
      const refused = await enterConformation(entrant, limited);
      expect(refused.status).toBe(400);
      expect(refused.body).toMatchObject({ code: 'conformationScoresIncomplete', message });
      expect(await traces(entrant.user, limited)).toEqual(before);
    },
  );
});

describe('Parades are open to every horse (Q-DESK-1065)', () => {
  it('takes any horse, even at a Parade stored with a level', async () => {
    const player = await makeUser();
    const parade = await makeShow({ showType: 'parade', levelMin: 1, levelMax: 1 });
    const horse = await makeHorse(player.id, dressageStats(900));
    await giveEligibleGroom(prisma, { horseId: horse.id, userId: player.id }, groomIds);
    expect((await enter(player, parade, horse)).status).toBe(201);
  });
});
