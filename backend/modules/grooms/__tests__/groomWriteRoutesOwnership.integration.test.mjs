/**
 * Every groom write route refuses a caller with no login and a player acting on
 * another player's groom or horse, and the refusal changes nothing on either
 * account (Equoria-g750f.1, from the Codex remote audit of 2026-12-07).
 *
 * The audit read an old copy of the repository and reported groom routes without
 * auth and controllers falling back to a fixed user id. On master the routes sit
 * behind the authRouter and no fallback exists; this file proves it route by
 * route, through the real app, against the real test database:
 *
 *   1. no login            -> 401, and nothing changes;
 *   2. another player's    -> 404 (or the route's fixed 403/410 refusal for every
 *      groom or horse         caller), and nothing changes on either account.
 *
 * "Nothing changes" is a snapshot of both players' money, grooms (whole rows,
 * updatedAt included), horses, assignments, engagements, care sessions,
 * assignment logs, pay records, ledger rows, hiring offers and notices, taken
 * before and after the refused request. Where the route can touch them it also
 * takes the conformation show (whole row, fee escrow included), every entry of
 * the show or of either horse, the show host's money and ledger, and the owner's
 * groom payroll failures, owner tool log and filings.
 *
 * The conformation entry takes a groom as well as a horse, so it is here too:
 * the show is open, dated and entry-ready, both horses are healthy and each
 * player's groom is assigned to their own horse, so the only thing wrong with a
 * refused request is whose horse or groom it names. Each refusal is followed by
 * the rightful owner's own entry succeeding on the same show (201), which proves
 * that.
 *
 * Real app (supertest), real database, id-scoped fail-loud cleanup; no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { giveStaffGrowthProfile } from '../../../__tests__/helpers/staffGrowthFixture.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { systemAccountBurn, systemAccountShowEscrow } from '../../economy/index.mjs';
import { recordPayrollFailure } from '../../staff/index.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

const ORIGIN = 'http://localhost:3000';
const runTag = `g750f-${randomBytes(4).toString('hex')}`;
const dayMs = 24 * 60 * 60 * 1000;
const tag = () => randomBytes(4).toString('hex');
const conformationEntryFee = 120;

const userIds = [];
const groomIds = [];
const horseIds = [];
const showIds = [];
const cleanup = createCleanupTracker();

const groomScope = () => ({
  OR: [{ id: { in: groomIds } }, { userId: { in: userIds } }],
});

/** The payroll failure rows (cron_run_logs) recorded for these grooms. */
const payrollFailureWhere = ids => ({
  jobName: 'payrollFailure',
  OR: ids.map(id => ({
    AND: [{ summary: { path: ['staffType'], equals: 'groom' } }, { summary: { path: ['staffId'], equals: id } }],
  })),
});

// The snapshots below compare whole rows, including columns that time-back
// shifts for every player (StaffMarketplaceState.lastRefresh among them). A
// time-back suite running in the other CI worker moved this file's offers row
// by two minutes mid-test (Quality Gate run 47869837393). Taking the same
// game-wide suite lock the time-back and job-hold suites take keeps them from
// running alongside this one; the snapshot assertions are unchanged. It takes
// the shared mode: it changes nothing game-wide (only its own fixtures), so
// other shared holders run alongside it (Equoria-g750f.1.1.1).
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

beforeAll(async () => {
  // Present for the hire and pay paths; the same upsert the pay and hire suites use.
  // Not removed in cleanup, on purpose: `burn` is a singleton reference row that
  // the si69u migration seeds in every database, and the upsert's empty `update`
  // never changes it when it is already there (it always is on a migrated test
  // database). It is not this file's fixture. Other suites (groom pay and hire,
  // show escrow, shops) and the production code they drive credit it while they
  // run, so deleting it in this file's afterAll would break whichever of them was
  // running at the same time.
  await prisma.systemAccount.upsert({
    where: { name: systemAccountBurn },
    create: { name: systemAccountBurn, balance: 0 },
    update: {},
  });
  const scopedGroomIds = async () =>
    (await prisma.groom.findMany({ where: groomScope(), select: { id: true } })).map(g => g.id);
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    await prisma.groomInteraction.deleteMany({
      where: { OR: [{ groomId: { in: ids } }, { foalId: { in: horseIds } }] },
    });
  }, 'groomInteraction');
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    await prisma.groomAssignmentLog.deleteMany({
      where: { OR: [{ groomId: { in: ids } }, { horseId: { in: horseIds } }] },
    });
  }, 'groomAssignmentLog');
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    await prisma.groomHorseSynergy.deleteMany({
      where: { OR: [{ groomId: { in: ids } }, { horseId: { in: horseIds } }] },
    });
  }, 'groomHorseSynergy');
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    await prisma.groomAssignment.deleteMany({
      where: { OR: [{ groomId: { in: ids } }, { foalId: { in: horseIds } }, { userId: { in: userIds } }] },
    });
  }, 'groomAssignment');
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    await prisma.groomSalaryPayment.deleteMany({
      where: { OR: [{ groomId: { in: ids } }, { userId: { in: userIds } }] },
    });
  }, 'groomSalaryPayment');
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    await prisma.groomEngagement.deleteMany({
      where: { OR: [{ groomId: { in: ids } }, { userId: { in: userIds } }] },
    });
  }, 'groomEngagement');
  cleanup.add(async () => {
    const ids = await scopedGroomIds();
    if (ids.length > 0) {
      await prisma.cronRunLog.deleteMany({ where: payrollFailureWhere(ids) });
    }
  }, 'payrollFailure');
  // The control entries paid their fee into SystemAccount[showEscrow], and these
  // shows are never settled: hand back exactly what they still hold as the shows
  // and their entries go, so the shared escrow account ends where it started.
  cleanup.add(
    () =>
      prisma.$transaction(async tx => {
        const shows = await tx.show.findMany({ where: { id: { in: showIds } }, select: { feeEscrow: true } });
        const held = shows.reduce((sum, show) => sum + show.feeEscrow, 0);
        await tx.showEntry.deleteMany({
          where: { OR: [{ showId: { in: showIds } }, { horseId: { in: horseIds } }] },
        });
        await tx.show.deleteMany({ where: { id: { in: showIds } } });
        if (held > 0) {
          await tx.systemAccount.update({
            where: { name: systemAccountShowEscrow },
            data: { balance: { decrement: held } },
          });
        }
      }),
    'conformation shows, entries and escrow',
  );
  cleanup.add(() => prisma.groom.deleteMany({ where: groomScope() }), 'groom');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(
    () => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }),
    'staffMarketplaceState',
  );
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notification');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
});

afterAll(() => cleanup.run(), 60000);

// Last, in its own hook: a cleanup that times out still releases the lock, so no
// game-wide suite in the other worker is left waiting on it.
afterAll(() => suiteLock.release());

// ── Fixtures ───────────────────────────────────────────────────────────────────

async function makePlayer(label) {
  const name = `${runTag}-${label}-${tag()}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: name.slice(0, 30),
      email: `${name}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Groom',
      lastName: 'Ownership',
      money: 5000,
      settings: {},
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return { user, token, csrf };
}

/**
 * A working groom hired a month ago. `rehired` adds an earlier engagement that
 * ended, as a groom the player once released and hired back has: that is the
 * history the grooms-for-hire pool looks for, so only the groom's owner stands
 * between it and another player's free-agent hire.
 */
async function makeGroom(player, label, { rehired = false } = {}) {
  const groom = await prisma.groom.create({
    data: {
      name: `${runTag}-${label}`,
      personality: 'patient',
      starLevel: 'rookie',
      startAge: 22,
      userId: player.user.id,
      isActive: true,
      hiredDate: new Date(Date.now() - 30 * dayMs),
    },
  });
  groomIds.push(groom.id);
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
  if (rehired) {
    await prisma.groomEngagement.create({
      data: {
        groomId: groom.id,
        userId: player.user.id,
        startedAt: new Date(Date.now() - 90 * dayMs),
        endedAt: new Date(Date.now() - 60 * dayMs),
        endReason: 'released',
      },
    });
  }
  await prisma.groomEngagement.create({
    data: { groomId: groom.id, userId: player.user.id, startedAt: new Date(Date.now() - 30 * dayMs) },
  });
  return groom;
}

/** A healthy six-year-old mare, fed and vetted today, so it may enter a show. */
function makeHorse(player, label) {
  const now = new Date();
  return createTestHorse(
    prisma,
    {
      name: `${runTag}-${label}`,
      sex: 'Mare',
      age: 6,
      dateOfBirth: birthDateForAge(6),
      bondScore: 20,
      healthStatus: 'Excellent',
      lastFedDate: now,
      lastVettedDate: now,
      userId: player.user.id,
    },
    horseIds,
  );
}

/**
 * A conformation show set up the way the game makes one: open since an hour
 * ago, closing seven days later, with an entry fee, hosted by `host`.
 */
async function makeConformationShow(host) {
  const openDate = new Date(Date.now() - 60 * 60 * 1000);
  const closeDate = new Date(openDate.getTime() + 7 * dayMs);
  const show = await prisma.show.create({
    data: {
      name: `${runTag}-conformation-${tag()}`,
      discipline: 'Conformation',
      showType: 'conformation',
      status: 'open',
      entryFee: conformationEntryFee,
      prize: 0,
      levelMin: 1,
      levelMax: 10,
      openDate,
      closeDate,
      runDate: closeDate,
      createdByUserId: host.user.id,
    },
  });
  showIds.push(show.id);
  return show;
}

/** A payroll failure recorded for the player's groom, as the weekly settlement records one. */
async function givePayrollFailure(player, groom) {
  await recordPayrollFailure({
    staffType: 'groom',
    staffId: groom.id,
    userId: player.user.id,
    source: 'weeklySettlement',
    message: 'ownership fixture failure',
  });
  const [row] = await prisma.cronRunLog.findMany({
    where: payrollFailureWhere([groom.id]),
    orderBy: { id: 'desc' },
    take: 1,
  });
  if (!row) {
    throw new Error(`payroll failure fixture was not recorded for groom ${groom.id}`);
  }
  return row.id;
}

async function giveOffer(player) {
  const marketplaceId = `offer-${tag()}`;
  await prisma.staffMarketplaceState.create({
    data: {
      userId: player.user.id,
      staffType: 'groom',
      refreshCount: 0,
      offers: [
        {
          marketplaceId,
          firstName: 'TestFixture',
          lastName: `g750f-${tag()}`,
          specialty: 'general',
          skillLevel: 'novice',
          starLevel: 'rookie',
          weeklyFee: 100,
          personality: 'gentle',
          experience: 1,
          sessionRate: 15,
          bio: 'ownership fixture',
          availability: true,
        },
      ],
    },
  });
  return marketplaceId;
}

/**
 * Two stables. `owner` has a groom on its horse (assignment), a spare groom, a
 * rehired groom and a hiring offer. `rival` has its own unassigned groom, horse
 * and offer, so every refusal below is about whose thing it is, never about the
 * rival lacking one of its own.
 */
async function makeWorld() {
  const owner = await makePlayer('owner');
  const rival = await makePlayer('rival');
  owner.groom = await makeGroom(owner, `owner-groom-${tag()}`, { rehired: true });
  owner.spareGroom = await makeGroom(owner, `owner-spare-${tag()}`);
  owner.horse = await makeHorse(owner, `owner-horse-${tag()}`);
  owner.assignment = await prisma.groomAssignment.create({
    data: { foalId: owner.horse.id, groomId: owner.groom.id, userId: owner.user.id, isActive: true },
  });
  owner.offerId = await giveOffer(owner);
  rival.groom = await makeGroom(rival, `rival-groom-${tag()}`);
  rival.horse = await makeHorse(rival, `rival-horse-${tag()}`);
  rival.offerId = await giveOffer(rival);
  return { owner, rival };
}

/**
 * makeWorld plus a third player hosting an entry-ready conformation show, and the
 * rival's groom assigned to the rival's horse, so each player could rightfully
 * enter their own horse with their own groom.
 */
async function makeConformationWorld() {
  const world = await makeWorld();
  world.host = await makePlayer('host');
  world.show = await makeConformationShow(world.host);
  world.rival.assignment = await prisma.groomAssignment.create({
    data: { foalId: world.rival.horse.id, groomId: world.rival.groom.id, userId: world.rival.user.id, isActive: true },
  });
  return world;
}

/** Everything either player owns that a groom write could touch, as plain JSON. */
async function snapshot(players) {
  const users = players.map(p => p.user.id);
  const grooms = (await prisma.groom.findMany({ where: { userId: { in: users } }, select: { id: true } }))
    .map(g => g.id)
    .concat(players.flatMap(p => [p.groom?.id, p.spareGroom?.id].filter(Boolean)));
  const horses = players.map(p => p.horse.id);
  const byId = { orderBy: { id: 'asc' } };
  const rows = {
    money: await prisma.user.findMany({ where: { id: { in: users } }, select: { id: true, money: true }, ...byId }),
    grooms: await prisma.groom.findMany({ where: { id: { in: grooms } }, ...byId }),
    horses: await prisma.horse.findMany({
      where: { id: { in: horses } },
      select: { id: true, userId: true, bondScore: true, updatedAt: true },
      ...byId,
    }),
    assignments: await prisma.groomAssignment.findMany({
      where: { OR: [{ groomId: { in: grooms } }, { foalId: { in: horses } }, { userId: { in: users } }] },
      ...byId,
    }),
    engagements: await prisma.groomEngagement.findMany({
      where: { OR: [{ groomId: { in: grooms } }, { userId: { in: users } }] },
      ...byId,
    }),
    careSessions: await prisma.groomInteraction.findMany({
      where: { OR: [{ groomId: { in: grooms } }, { foalId: { in: horses } }] },
      select: { id: true },
      ...byId,
    }),
    assignmentLogs: await prisma.groomAssignmentLog.findMany({
      where: { OR: [{ groomId: { in: grooms } }, { horseId: { in: horses } }] },
      ...byId,
    }),
    payRecords: await prisma.groomSalaryPayment.findMany({
      where: { OR: [{ groomId: { in: grooms } }, { userId: { in: users } }] },
      ...byId,
    }),
    ledger: await prisma.userTransaction.findMany({
      where: { userId: { in: users } },
      select: { id: true },
      ...byId,
    }),
    offers: await prisma.staffMarketplaceState.findMany({ where: { userId: { in: users } }, ...byId }),
    notices: await prisma.notification.findMany({
      where: { userId: { in: users } },
      select: { id: true },
      ...byId,
    }),
  };
  return JSON.parse(JSON.stringify(rows));
}

/**
 * snapshot() of both stables, plus what the conformation entry and the owner's
 * payroll tools could write: the show row, every entry of the show or of either
 * horse, the host's money and ledger, and the owner's groom payroll failures,
 * owner tool log rows and filings.
 */
async function worldSnapshot(world) {
  const horses = [world.owner.horse.id, world.rival.horse.id];
  const ownerGroomIds = [world.owner.groom.id, world.owner.spareGroom.id];
  const byId = { orderBy: { id: 'asc' } };
  const rows = {
    stables: await snapshot([world.owner, world.rival]),
    show: world.show ? await prisma.show.findUnique({ where: { id: world.show.id } }) : null,
    showEntries: await prisma.showEntry.findMany({
      where: { OR: [...(world.show ? [{ showId: world.show.id }] : []), { horseId: { in: horses } }] },
      ...byId,
    }),
    host: world.host
      ? {
          money: await prisma.user.findUnique({ where: { id: world.host.user.id }, select: { money: true } }),
          ledger: await prisma.userTransaction.findMany({
            where: { userId: world.host.user.id },
            select: { id: true },
            ...byId,
          }),
        }
      : null,
    payrollFailures: await prisma.cronRunLog.findMany({ where: payrollFailureWhere(ownerGroomIds), ...byId }),
    ownerToolLog: await prisma.staffActionLog.findMany({
      where: { targetType: 'groom', targetId: { in: ownerGroomIds.map(String) } },
      ...byId,
    }),
    filings: await prisma.ownerFiling.findMany({
      where: { OR: ownerGroomIds.map(id => ({ filingKey: { startsWith: `payroll:groom:${id}:` } })) },
      ...byId,
    }),
  };
  return JSON.parse(JSON.stringify(rows));
}

let anonymousCsrf;

/** One request through the real app, as `actor` or (actor null) with no login. */
function send(method, path, actor, body) {
  const csrf = actor ? actor.csrf : anonymousCsrf;
  const agent = request(app);
  let req = agent[method](path)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
  if (actor) {
    req = req.set('Authorization', `Bearer ${actor.token}`);
  }
  return body === undefined ? req : req.send(body);
}

/** Every groom write route on master, each aimed at the owner's real rows. */
const writeRoutes = [
  [
    'POST /api/v1/grooms/assign',
    w => ['post', '/api/v1/grooms/assign', { foalId: w.owner.horse.id, groomId: w.owner.spareGroom.id }],
  ],
  [
    'POST /api/v1/grooms/interact',
    w => ['post', '/api/v1/grooms/interact', { foalId: w.owner.horse.id, groomId: w.owner.groom.id }],
  ],
  [
    'PUT /api/v1/grooms/:id/bonus-traits',
    w => ['put', `/api/v1/grooms/${w.owner.groom.id}/bonus-traits`, { bonusTraits: {} }],
  ],
  ['POST /api/v1/grooms/:id/release', w => ['post', `/api/v1/grooms/${w.owner.groom.id}/release`, {}]],
  [
    'POST /api/v1/grooms/:id/retirement/process',
    w => ['post', `/api/v1/grooms/${w.owner.groom.id}/retirement/process`, {}],
  ],
  ['POST /api/v1/grooms/care/:horseId/groom', w => ['post', `/api/v1/grooms/care/${w.owner.horse.id}/groom`, {}]],
  [
    'POST /api/v1/groom-assignments',
    w => ['post', '/api/v1/groom-assignments', { groomId: w.owner.spareGroom.id, horseId: w.owner.horse.id }],
  ],
  [
    'DELETE /api/v1/groom-assignments/:assignmentId',
    w => ['delete', `/api/v1/groom-assignments/${w.owner.assignment.id}`, {}],
  ],
  [
    'POST /api/v1/groom-salaries/grooms/:groomId/pay',
    w => ['post', `/api/v1/groom-salaries/grooms/${w.owner.groom.id}/pay`, {}],
  ],
  [
    'POST /api/v1/groom-marketplace/free-agents/hire',
    w => ['post', '/api/v1/groom-marketplace/free-agents/hire', { groomId: w.owner.groom.id }],
  ],
  ['POST /api/v1/groom-marketplace/refresh', () => ['post', '/api/v1/groom-marketplace/refresh', { force: true }]],
  [
    'POST /api/v1/groom-marketplace/hire',
    w => ['post', '/api/v1/groom-marketplace/hire', { marketplaceId: w.owner.offerId }],
  ],
  ['POST /api/v1/staff/payroll/grooms/run', () => ['post', '/api/v1/staff/payroll/grooms/run', {}]],
  // Owner-only payroll tools that name a groom (staffRoutes.mjs): Test run,
  // Re-run (replays the groom's payroll, which moves money) and File.
  [
    'POST /api/v1/staff/payroll/:staffType/:staffId/failures/:failureId/test-run',
    w => ['post', `/api/v1/staff/payroll/groom/${w.owner.groom.id}/failures/${w.failureId}/test-run`, {}],
  ],
  [
    'POST /api/v1/staff/payroll/:staffType/:staffId/failures/:failureId/rerun',
    w => ['post', `/api/v1/staff/payroll/groom/${w.owner.groom.id}/failures/${w.failureId}/rerun`, {}],
  ],
  [
    'POST /api/v1/staff/payroll/:staffType/:staffId/file',
    w => ['post', `/api/v1/staff/payroll/groom/${w.owner.groom.id}/file`, {}],
  ],
  // The conformation entry takes a groom: the owner's own entry-ready request.
  [
    'POST /api/v1/competition/conformation/enter',
    w => [
      'post',
      '/api/v1/competition/conformation/enter',
      { horseId: w.owner.horse.id, groomId: w.owner.groom.id, showId: w.show.id },
    ],
  ],
];

// ── 1. No login ──────────────────────────────────────────────────────────────

describe('groom write routes refuse a caller with no login (401) and change nothing', () => {
  let world;

  beforeAll(async () => {
    anonymousCsrf = await fetchCsrf(app, { origin: ORIGIN });
    world = await makeConformationWorld();
    world.failureId = await givePayrollFailure(world.owner, world.owner.groom);
  }, 60000);

  it.each(writeRoutes)(
    '%s',
    async (_label, route) => {
      const [method, path, body] = route(world);
      const before = await worldSnapshot(world);

      const res = await send(method, path, null, body);

      expect(res.status).toBe(401);
      expect(await worldSnapshot(world)).toEqual(before);
    },
    30000,
  );
});

// ── 2. Another player's groom or horse ─────────────────────────────────────────

/**
 * The rival sends the request; the answer must be `status`, and neither stable may
 * change. Returns the response for any further assertion.
 */
async function expectRefusedAndUnchanged(world, [method, path, body], status) {
  const before = await snapshot([world.owner, world.rival]);
  const res = await send(method, path, world.rival, body);
  expect({ status: res.status, success: res.body?.success }).toEqual({ status, success: false });
  expect(await snapshot([world.owner, world.rival])).toEqual(before);
  return res;
}

describe("groom write routes refuse another player's groom or horse and change nothing", () => {
  beforeAll(async () => {
    anonymousCsrf ??= await fetchCsrf(app, { origin: ORIGIN });
  }, 30000);

  it("POST /grooms/assign: the owner's groom onto the rival's horse is 404", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/grooms/assign', { foalId: w.rival.horse.id, groomId: w.owner.spareGroom.id }],
      404,
    );
  }, 60000);

  it("POST /grooms/assign: the rival's groom onto the owner's horse is 404", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/grooms/assign', { foalId: w.owner.horse.id, groomId: w.rival.groom.id }],
      404,
    );
  }, 60000);

  it("POST /groom-assignments: the owner's groom onto the rival's horse is 404", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/groom-assignments', { groomId: w.owner.spareGroom.id, horseId: w.rival.horse.id }],
      404,
    );
  }, 60000);

  it("POST /groom-assignments: the rival's groom onto the owner's horse is 404", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/groom-assignments', { groomId: w.rival.groom.id, horseId: w.owner.horse.id }],
      404,
    );
  }, 60000);

  it("POST /groom-assignments: a missing groom and another player's groom get byte-identical 404s", async () => {
    // No oracle: the answer must not tell a groom that exists on someone else's
    // staff from one that does not exist at all.
    const w = await makeWorld();
    const gone = await prisma.groom.create({
      data: { name: `${runTag}-gone-${tag()}`, personality: 'patient', starLevel: 'rookie', startAge: 22 },
    });
    await prisma.groom.delete({ where: { id: gone.id } });

    const foreign = await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/groom-assignments', { groomId: w.owner.spareGroom.id, horseId: w.rival.horse.id }],
      404,
    );
    const missing = await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/groom-assignments', { groomId: gone.id, horseId: w.rival.horse.id }],
      404,
    );

    expect(foreign.body).toEqual({ success: false, message: 'Groom not found', data: null });
    expect(missing.text).toBe(foreign.text);
  }, 60000);

  it("DELETE /groom-assignments/:id: ending the owner's assignment is 404 and it stays active", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(w, ['delete', `/api/v1/groom-assignments/${w.owner.assignment.id}`, {}], 404);
    expect((await prisma.groomAssignment.findUnique({ where: { id: w.owner.assignment.id } })).isActive).toBe(true);
  }, 60000);

  it("POST /grooms/care/:horseId/groom: grooming the owner's horse is 404", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(w, ['post', `/api/v1/grooms/care/${w.owner.horse.id}/groom`, {}], 404);
  }, 60000);

  it("POST /grooms/:id/release: releasing the owner's groom is 404 and it stays on the owner's staff", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(w, ['post', `/api/v1/grooms/${w.owner.groom.id}/release`, {}], 404);
    expect((await prisma.groom.findUnique({ where: { id: w.owner.groom.id } })).userId).toBe(w.owner.user.id);
  }, 60000);

  it("POST /groom-salaries/grooms/:groomId/pay: paying the owner's groom is 404 and no coins move", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(w, ['post', `/api/v1/groom-salaries/grooms/${w.owner.groom.id}/pay`, {}], 404);
  }, 60000);

  it("POST /groom-marketplace/free-agents/hire: hiring the owner's working groom by id is 404", async () => {
    // The owner's groom was once released and hired back, so it has the ended
    // engagement the pool looks for: only its owner keeps it out of the pool.
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/groom-marketplace/free-agents/hire', { groomId: w.owner.groom.id }],
      404,
    );
    expect((await prisma.groom.findUnique({ where: { id: w.owner.groom.id } })).userId).toBe(w.owner.user.id);
  }, 60000);

  it("POST /groom-marketplace/hire: hiring from the owner's offers is 404", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/groom-marketplace/hire', { marketplaceId: w.owner.offerId }],
      404,
    );
  }, 60000);

  it("POST /groom-marketplace/refresh: naming the owner in the body refreshes only the caller's own offers", async () => {
    // The route takes no groom or player id; the caller is the token's user. A
    // body that names the owner must not reach the owner's offers or coins.
    const w = await makeWorld();
    const ownerBefore = await snapshot([w.owner]);

    const res = await send('post', '/api/v1/groom-marketplace/refresh', w.rival, {
      force: true,
      userId: w.owner.user.id,
    });

    expect(res.status).toBe(200);
    expect(await snapshot([w.owner])).toEqual(ownerBefore);
  }, 60000);

  it("POST /grooms/interact: the retired door answers 410 for the owner's horse and changes nothing", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['post', '/api/v1/grooms/interact', { foalId: w.owner.horse.id, groomId: w.owner.groom.id }],
      410,
    );
  }, 60000);

  it("PUT /grooms/:id/bonus-traits: the retired door answers 410 for the owner's groom and changes nothing", async () => {
    const w = await makeWorld();
    await expectRefusedAndUnchanged(
      w,
      ['put', `/api/v1/grooms/${w.owner.groom.id}/bonus-traits`, { bonusTraits: {} }],
      410,
    );
  }, 60000);
});

// ── 3. The conformation entry, which takes a groom and a horse ───────────────

const conformationEnterPath = '/api/v1/competition/conformation/enter';

/**
 * The control: `player` enters their own horse with their own groom in the same
 * show and is accepted, paying the fee, so the show, the horse and the groom
 * all met the live entry rules when the request before it was refused.
 */
async function expectRightfulEntry(world, player) {
  const res = await send('post', conformationEnterPath, player, {
    horseId: player.horse.id,
    groomId: player.groom.id,
    showId: world.show.id,
  });
  expect(res.status).toBe(201);
  const entries = await prisma.showEntry.findMany({ where: { showId: world.show.id } });
  expect(entries.map(e => ({ horseId: e.horseId, userId: e.userId, groomId: e.groomId, feePaid: e.feePaid }))).toEqual([
    { horseId: player.horse.id, userId: player.user.id, groomId: player.groom.id, feePaid: conformationEntryFee },
  ]);
}

describe("the conformation entry refuses another player's horse or groom and changes nothing", () => {
  beforeAll(async () => {
    anonymousCsrf ??= await fetchCsrf(app, { origin: ORIGIN });
  }, 30000);

  it("the rival's own groom with the owner's horse is 404 'Horse not found'; no entry, fee or ledger row", async () => {
    const w = await makeConformationWorld();
    const before = await worldSnapshot(w);

    const res = await send('post', conformationEnterPath, w.rival, {
      horseId: w.owner.horse.id,
      groomId: w.rival.groom.id,
      showId: w.show.id,
    });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, message: 'Horse not found' });
    expect(await worldSnapshot(w)).toEqual(before);
    await expectRightfulEntry(w, w.owner);
  }, 60000);

  it("the owner's groom with the rival's own horse is 400 'Groom not found or not on your staff'; no entry, fee or ledger row", async () => {
    const w = await makeConformationWorld();
    const before = await worldSnapshot(w);

    const res = await send('post', conformationEnterPath, w.rival, {
      horseId: w.rival.horse.id,
      groomId: w.owner.groom.id,
      showId: w.show.id,
    });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Groom not found or not on your staff' });
    expect(await worldSnapshot(w)).toEqual(before);
    await expectRightfulEntry(w, w.rival);
  }, 60000);
});
