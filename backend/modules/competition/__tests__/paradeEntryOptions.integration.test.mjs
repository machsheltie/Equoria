/**
 * paradeEntryOptions.integration.test.mjs (Equoria-6y89o)
 *
 * GET /api/v1/competition/show/:showId/entry-options: the entry screen's view
 * of the player's own horses against one Parade, judged by the entry
 * transaction's own rules, plus the snapshot the Parade reads on its run night
 * (rider, groom, decorations worn, Glitter Spray week). And the entry itself:
 * pressing Enter twice (a retry or a refresh) charges the fee once and makes
 * one entry. Real HTTP (supertest) and the real DB.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const ORIGIN = 'http://localhost:3000';
const uid = () => randomBytes(5).toString('hex');
const day = 24 * 60 * 60 * 1000;
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
const userIds = [];
const themeIds = [];
let owner;
let stranger;
let token;

async function makeUser(prefix) {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${uid()}@test.local`,
      username: `${prefix}${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Owner',
      money: 1000,
    },
  });
  userIds.push(user.id);
  return user;
}

beforeAll(async () => {
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.seasonalTheme.deleteMany({ where: { id: { in: themeIds } } }), 'themes');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignments');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransactions');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  owner = await makeUser('paradeopt');
  stranger = await makeUser('paradeoptother');
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
}, 60000);

afterAll(() => cleanup.run(), 60000);

/** A game-run Parade (no player or club host), open, running in three days. */
async function makeShow({ showType = 'parade', entryFee = 0, ...extra } = {}) {
  const runAt = new Date(Date.now() + 3 * day);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-paradeOptions-${uid()}`,
      discipline: showType === 'conformation' ? 'conformation' : 'Dressage',
      showType,
      entryFee,
      prize: 0,
      levelMin: 0,
      levelMax: 999,
      runDate: runAt,
      closeDate: runAt,
      openDate: new Date(Date.now() - 60 * 1000),
      status: 'open',
      ...extra,
    },
  });
  showIds.push(show.id);
  return show;
}

async function makeHorse({ user = owner, withRider = true, tack = {} } = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-paradeOptions-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(7),
      age: 7,
      userId: user.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      tack,
    },
    horseIds,
  );
  if (withRider) {
    await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);
  }
  return horse;
}

async function giveGroom(horse) {
  const groom = await prisma.groom.create({
    data: {
      name: `Fixture Groom ${uid()}`,
      personality: 'gentle',
      starLevel: 'rookie',
      userId: owner.id,
    },
  });
  groomIds.push(groom.id);
  await prisma.groomAssignment.create({
    data: { groomId: groom.id, foalId: horse.id, userId: owner.id, isActive: true },
  });
  return groom;
}

function getOptions(showId) {
  return request(app)
    .get(`/api/v1/competition/show/${showId}/entry-options`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`);
}

async function enter(showId, horseId) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/competition/enter')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ horseId, showId });
}

describe('GET /competition/show/:showId/entry-options for a Parade', () => {
  it('lists only the player’s horses, each judged by the entry rules, with the run-night snapshot', async () => {
    const show = await makeShow();
    const ready = await makeHorse({
      tack: {
        decorations: ['show-ribbon', 'floral-browband', 'show-ribbon'],
        glitterSpray: { sprayedAt: new Date().toISOString() },
      },
    });
    const groom = await giveGroom(ready);
    const noRider = await makeHorse({ withRider: false });
    const strangersHorse = await makeHorse({ user: stranger });

    const res = await getOptions(show.id);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.show).toMatchObject({
      id: show.id,
      showType: 'parade',
      entryFee: 0,
      entryOpen: true,
      heldBy: 'game',
      decorationPlaces: 4,
    });
    const byId = new Map(res.body.data.horses.map(h => [h.horseId, h]));
    expect(byId.has(strangersHorse.id)).toBe(false);

    const readyOption = byId.get(ready.id);
    expect(readyOption).toEqual({
      horseId: ready.id,
      name: ready.name,
      // No Active barn, so the window lists every horse (BF-03, new with Equoria-3siaj.6).
      offered: true,
      alreadyEntered: false,
      eligible: true,
      code: null,
      reason: null,
      rider: { id: expect.any(Number), name: expect.any(String) },
      groom: { id: groom.id, name: groom.name },
      // Repeats count once (Q-DESK-521); Glitter Spray is a week, never a listed decoration.
      decorations: [
        { itemId: 'show-ribbon', name: 'Show Ribbon' },
        { itemId: 'floral-browband', name: 'Floral Browband' },
      ],
      glitterSprayOnRunNight: true,
    });

    expect(byId.get(noRider.id)).toMatchObject({
      eligible: false,
      code: 'riderRequired',
      reason: 'An assigned rider is required to compete',
      rider: null,
      groom: null,
      decorations: [],
      glitterSprayOnRunNight: false,
    });
  });

  // Equoria-hmm14.4: the words name what the settlement gives (Q-DESK-981 A). 2073 is this file's.
  it('names the material of the Eastern month a game Parade opened in, and its pieces for each place', async () => {
    const show = await makeShow({ openDate: new Date('2073-04-01T03:30:00Z') }); // still March 31
    expect((await getOptions(show.id)).body.data.show.themeMaterial).toEqual({
      name: 'Emerald Braid',
      pieces: [3, 2, 1],
    });
  });

  it("names the material the month's theme chose instead of the month's own", async () => {
    const theme = await prisma.seasonalTheme.create({
      data: {
        monthKey: '2073-08',
        name: `TestFixture-hmm144-${uid()}`,
        status: 'published',
        publishedAt: new Date(),
        craftingMaterial: 'roseRibbon',
      },
    });
    themeIds.push(theme.id);
    const show = await makeShow({ openDate: new Date('2073-08-10T16:00:00Z') });
    expect((await getOptions(show.id)).body.data.show.themeMaterial.name).toBe('Rose Ribbon');
  });

  it("names no material for a club's Parade, a player's, or another kind of show", async () => {
    for (const extra of [{ createdByClubId: 1 }, { createdByUserId: stranger.id }, { showType: 'ridden' }]) {
      const show = await makeShow(extra);
      const res = await getOptions(show.id);
      expect(res.status).toBe(200);
      expect(res.body.data.show).not.toHaveProperty('themeMaterial');
    }
  });

  it('marks a horse already entered in this show and refuses it with the entry’s own reason', async () => {
    const show = await makeShow();
    const horse = await makeHorse();
    await giveGroom(horse);
    const entered = await enter(show.id, horse.id);
    expect(entered.status).toBe(201);

    const res = await getOptions(show.id);
    const option = res.body.data.horses.find(h => h.horseId === horse.id);
    expect(option).toMatchObject({ alreadyEntered: true, eligible: false, code: 'alreadyEntered' });
    expect(option.reason).toEqual(expect.any(String));
  });

  it('answers 404 showNotFound for a missing show and 400 conformationEntryOnly for a conformation show', async () => {
    const missing = await getOptions(2147483000);
    expect({ status: missing.status, code: missing.body.code }).toEqual({
      status: 404,
      code: 'showNotFound',
    });
    const conformation = await makeShow({ showType: 'conformation' });
    const refused = await getOptions(conformation.id);
    expect({ status: refused.status, code: refused.body.code }).toEqual({
      status: 400,
      code: 'conformationEntryOnly',
    });
  });

  it('answers 400 for a show id that is not a positive integer', async () => {
    const res = await getOptions('notAnId');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validationFailed');
  });
});

describe('entering a paid Parade twice (retry or refresh)', () => {
  it('charges the fee once and makes one entry', async () => {
    const show = await makeShow({ entryFee: 100 });
    const horse = await makeHorse();
    await giveGroom(horse);
    const before = await prisma.user.findUnique({ where: { id: owner.id }, select: { money: true } });

    const first = await enter(show.id, horse.id);
    const second = await enter(show.id, horse.id);

    expect(first.status).toBe(201);
    expect({ status: second.status, code: second.body.code }).toEqual({
      status: 409,
      code: 'alreadyEntered',
    });
    const after = await prisma.user.findUnique({ where: { id: owner.id }, select: { money: true } });
    expect(before.money - after.money).toBe(100);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } })).toBe(1);
  });
});

describe('a Parade horse needs its groom (Q-DESK-549, Equoria-6y89o)', () => {
  const groomMessage = 'A Parade horse needs a groom. Assign a groom to this horse before entering.';

  it('refuses an ungroomed horse: no coins charged, no entry written', async () => {
    const show = await makeShow({ entryFee: 100 });
    const horse = await makeHorse();
    const before = await prisma.user.findUnique({ where: { id: owner.id }, select: { money: true } });

    const res = await enter(show.id, horse.id);

    expect({ status: res.status, success: res.body.success, code: res.body.code, message: res.body.message }).toEqual({
      status: 400,
      success: false,
      code: 'groomRequired',
      message: groomMessage,
    });
    const after = await prisma.user.findUnique({ where: { id: owner.id }, select: { money: true } });
    expect(after.money).toBe(before.money);
    expect(await prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } })).toBe(0);
    const fresh = await prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } });
    expect(fresh.feeEscrow).toBe(0);
  });

  it('reports the missing groom in entry-options as the reason the horse cannot enter', async () => {
    const show = await makeShow();
    const horse = await makeHorse();

    const res = await getOptions(show.id);

    const option = res.body.data.horses.find(h => h.horseId === horse.id);
    expect(option).toMatchObject({ eligible: false, code: 'groomRequired', reason: groomMessage, groom: null });
  });

  it('names an assigned groom who is owed a fee and says to pay, not to assign one (Equoria-rot84)', async () => {
    const show = await makeShow();
    const horse = await makeHorse();
    const groom = await giveGroom(horse);
    await prisma.groom.update({ where: { id: groom.id }, data: { feeUnpaidSince: new Date(Date.now() - 7 * day) } });

    const res = await getOptions(show.id);

    const option = res.body.data.horses.find(h => h.horseId === horse.id);
    expect(option).toMatchObject({
      eligible: false,
      code: 'groomRequired',
      reason:
        `${groom.name} cannot work: this week's fee or an older one is owed. ` +
        'They work again once every owed week is paid. Press Pay Groom on the Staff page.',
    });
    expect(option.groom).toEqual({ id: groom.id, name: groom.name });
  });

  it('lets the same horse in once a groom is assigned', async () => {
    const show = await makeShow();
    const horse = await makeHorse();
    expect((await enter(show.id, horse.id)).status).toBe(400);
    await giveGroom(horse);
    const res = await enter(show.id, horse.id);
    expect(res.status).toBe(201);
  });

  it('keeps other ridden shows as they are: no groom needed', async () => {
    const show = await makeShow({ showType: 'ridden' });
    const horse = await makeHorse();
    const options = await getOptions(show.id);
    expect(options.body.data.horses.find(h => h.horseId === horse.id)).toMatchObject({ eligible: true, code: null });
    const res = await enter(show.id, horse.id);
    expect(res.status).toBe(201);
  });
});

// Equoria-v2ims: the server counts today's Glitter Spray against the four places, so the screen
// must hear about a spray that is on today and gone by parade night.
describe('Glitter Spray today against parade night', () => {
  const sprayedNow = () => ({ glitterSpray: { sprayedAt: new Date().toISOString() } });

  it('says a spray used today wears off, and marks the horse wearing one, for a far Parade', async () => {
    const runAt = new Date(Date.now() + 10 * day);
    const show = await makeShow({ runDate: runAt, closeDate: runAt });
    const sprayed = await makeHorse({ tack: sprayedNow() });
    const bare = await makeHorse();

    const res = await getOptions(show.id);

    expect(res.body.data.show.glitterSprayTodayLasts).toBe(false);
    const byId = new Map(res.body.data.horses.map(h => [h.horseId, h]));
    expect(byId.get(sprayed.id)).toMatchObject({ glitterSprayOnRunNight: false, glitterSprayWearsOff: true });
    expect(byId.get(bare.id)).not.toHaveProperty('glitterSprayWearsOff');
  });

  it('says a spray used today lasts for a near Parade, and nothing wears off', async () => {
    const show = await makeShow();
    const sprayed = await makeHorse({ tack: sprayedNow() });

    const res = await getOptions(show.id);

    expect(res.body.data.show.glitterSprayTodayLasts).toBe(true);
    const option = res.body.data.horses.find(h => h.horseId === sprayed.id);
    expect(option.glitterSprayOnRunNight).toBe(true);
    expect(option).not.toHaveProperty('glitterSprayWearsOff');
  });
});

// Equoria-7j353: the show's status is the word the shows list gives it, and the entry window
// still decides entryOpen from the stored row.
describe('the show status a player is told', () => {
  const stagedOrdering = { placements: [] };

  async function showHeldAs(stored) {
    const show = await makeShow();
    await prisma.show.update({ where: { id: show.id }, data: stored });
    return show;
  }

  it.each([
    ['quarantined', { status: 'quarantined' }, 'closed', false],
    ['executing', { status: 'executing' }, 'closed', false],
    ['cancelled', { status: 'cancelled' }, 'closed', false],
    ['completed and still paying', { status: 'completed', stagedOrdering }, 'closed', false],
    ['completed and settled', { status: 'completed' }, 'completed', false],
    ['open', { status: 'open' }, 'open', true],
  ])('in the entry options of a %s show', async (_held, stored, status, entryOpen) => {
    const show = await showHeldAs(stored);

    const res = await getOptions(show.id);

    expect(res.status).toBe(200);
    expect({ status: res.body.data.show.status, entryOpen: res.body.data.show.entryOpen }).toEqual({
      status,
      entryOpen,
    });
  });

  // A cancelled show answers 404 here, and a quarantined one keeps its own wording (q30).
  it.each([
    ['executing', { status: 'executing' }, 'closed'],
    ['completed and still paying', { status: 'completed', stagedOrdering }, 'closed'],
    ['completed and settled', { status: 'completed' }, 'completed'],
    ['open', { status: 'open' }, 'open'],
  ])('with the entered field of a %s show', async (_held, stored, status) => {
    const show = await showHeldAs(stored);

    const res = await request(app)
      .get(`/api/v1/competition/show/${show.id}/entries`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.show.status).toBe(status);
  });
});
