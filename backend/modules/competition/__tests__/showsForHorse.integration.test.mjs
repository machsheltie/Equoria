/**
 * The Arena list for one horse, and the player's own entries on it (Equoria-r29zc).
 *
 * GET /api/v1/competition?forHorseId=N says on every show whether that horse may enter, by the
 * same rules as entry itself; eligibleOnly=true lists only the shows it may enter now. The tests
 * hold the answer against the entry window (entry-options) and against real entries.
 *
 * Real app, JWT, CSRF and database. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { loadActiveDisciplineTypes } from '../../../utils/competitionEntryRules.mjs';
import { calculateHorseLevel } from '../rules/competitionLevels.mjs';
import { giveRank, majorEventColumns, riddenScope } from './helpers/prestigeRankFixtures.mjs';

const origin = 'http://localhost:3000';
const list = '/api/v1/competition';
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const uid = () => randomBytes(4).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const riderIds = [];
const groomIds = [];
const cleanup = createCleanupTracker();
const clubRows = schemaRows(`r29zc-${tag}`);

const shows = {};
const horses = {};
let player;
let stranger;

const statNames = 'speed stamina agility balance precision intelligence strength flexibility obedience focus'.split(
  ' ',
);
const regions = 'head neck shoulders back hindquarters legs hooves topline overallConformation'.split(' ');
const all = (names, value) => Object.fromEntries(names.map(name => [name, value]));

async function makeUser() {
  const name = `r29zc${uid()}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${name}@test.local`,
      username: name,
      password: 'irrelevant-hash',
      firstName: 'Arena',
      lastName: 'Tester',
      money: 10_000,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeHorse(userId, { rider = true, groom = true, ...data } = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-r29zc-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      conformationScores: all(regions, 70),
      ...all(statNames, 120),
      ...data,
    },
    horseIds,
  );
  if (rider) {
    await giveEligibleRider(prisma, { horseId: horse.id, userId }, riderIds);
  }
  if (groom) {
    const given = await giveEligibleGroom(prisma, { horseId: horse.id, userId }, groomIds);
    horse.groomId = given.groom.id;
  }
  return horse;
}

async function makeShow({ event = null, name = 'show', ...data } = {}) {
  const closeDate = new Date(Date.now() + 5 * dayMs);
  const kind = { showType: data.showType ?? 'ridden', discipline: data.discipline ?? 'Dressage' };
  const show = await prisma.show.create({
    data: {
      name: `r29zc ${tag} ${name} ${uid()}`,
      entryFee: 10,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      runDate: closeDate,
      closeDate,
      openDate: new Date(Date.now() - 60_000),
      status: 'open',
      ...kind,
      ...(event ? majorEventColumns({ ...event, ...kind }) : {}),
      ...data,
    },
  });
  showIds.push(show.id);
  return show;
}

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

const get = (path, user = player) =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(user)}`);

async function post(path, body, user = player) {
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

/**
 * Names every show of this file. The list is the whole game's, and a show another suite removes
 * between two pages or two reads shifts what comes after it (Equoria-31v2p).
 */
const ownShows = `q=${encodeURIComponent(`r29zc ${tag}`)}`;

/**
 * Every item of a list, page by page, with the total each page gave. Of this file's shows only;
 * a query that begins with its own `q=` narrows the names itself.
 */
async function readAll(query, { limit = 100, user = player } = {}) {
  const items = [];
  const totals = [];
  const named = query.startsWith('q=') ? query : `${ownShows}&${query}`;
  for (let page = 1; page <= 500; page += 1) {
    const res = await get(`${list}?${named}&limit=${limit}&page=${page}`, user);
    expect(res.status).toBe(200);
    items.push(...res.body.data);
    totals.push(res.body.pagination.totalRecords);
    if (!res.body.pagination.hasNextPage) {
      break;
    }
  }
  return { items, totals };
}

const idsOf = items => items.map(({ id }) => id);
const enterInto = (show, horse, userId = player.id) =>
  prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId, feePaid: 0 } });

beforeAll(async () => {
  cleanup.add(async () => {
    await releaseShowEscrow(showIds);
    await prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } });
    await prisma.show.deleteMany({ where: { id: { in: showIds } } });
  }, 'shows');
  cleanup.add(() => clubRows.cleanUp(), 'clubs');
  cleanup.add(async () => {
    await prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } });
    await prisma.rider.deleteMany({ where: { id: { in: riderIds } } });
    await prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } });
    await prisma.groom.deleteMany({ where: { id: { in: groomIds } } });
  }, 'staff');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(async () => {
    await prisma.customBarn.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }, 'users');

  player = await makeUser();
  stranger = await makeUser();

  horses.fit = await makeHorse(player.id);
  await giveRank(horses.fit.id, 'recognized', riddenScope('Dressage'));
  horses.noStaff = await makeHorse(player.id, { rider: false, groom: false });
  horses.badHealth = await makeHorse(player.id, { healthStatus: 'Bad' });
  horses.young = await makeHorse(player.id, {
    rider: false,
    dateOfBirth: competitionDateOfBirth(1),
    age: 1,
  });
  horses.old = await makeHorse(player.id, { dateOfBirth: competitionDateOfBirth(22), age: 22 });
  horses.threeTypes = await makeHorse(player.id);
  horses.unpaidGroom = await makeHorse(player.id);
  await prisma.groom.update({
    where: { id: horses.unpaidGroom.groomId },
    data: { feeUnpaidSince: new Date(Date.now() - dayMs) },
  });
  horses.unscored = await makeHorse(player.id, { conformationScores: Prisma.DbNull });
  horses.twoAndConformation = await makeHorse(player.id);
  horses.conformationLevelTwo = await makeHorse(player.id);
  horses.conformationLevelOne = await makeHorse(player.id, { conformationScores: all(regions, 30) });

  const fitRow = await prisma.horse.findUnique({ where: { id: horses.fit.id } });
  const level = calculateHorseLevel(fitRow, 'Dressage');
  shows.everyLevel = await makeShow();
  shows.itsLevel = await makeShow({ levelMin: level, levelMax: level });
  shows.nextLevel = await makeShow({ levelMin: level + 1, levelMax: level + 1 });
  shows.racing = await makeShow({ discipline: 'Racing' });
  shows.reining = await makeShow({ discipline: 'Reining' });
  shows.jumping = await makeShow({ discipline: 'Show Jumping' });
  shows.gaited = await makeShow({ discipline: 'Gaited' });
  shows.parade = await makeShow({ showType: 'parade', discipline: 'Parade' });
  shows.qualifier = await makeShow({ event: { eventClass: 'qualifier' } });
  shows.championship = await makeShow({ event: { eventClass: 'championship' } });
  shows.entered = await makeShow();
  shows.undated = await makeShow({ closeDate: null });
  shows.conformation = await makeShow({ showType: 'conformation', discipline: 'Conformation' });
  shows.conformationLevel = await makeShow({
    showType: 'conformation',
    discipline: 'Conformation',
    levelMin: 2,
    levelMax: 2,
  });
  shows.conformationUndated = await makeShow({
    showType: 'conformation',
    discipline: 'Conformation',
    closeDate: null,
  });
  shows.closed = await makeShow({ closeDate: new Date(Date.now() - 1000) });
  shows.notYetOpen = await makeShow({ openDate: new Date(Date.now() + dayMs) });

  await enterInto(shows.entered, horses.fit);
  for (const show of [shows.racing, shows.reining, shows.jumping]) {
    await enterInto(show, horses.threeTypes);
  }
  for (const show of [shows.racing, shows.reining, shows.conformation]) {
    await enterInto(show, horses.twoAndConformation);
  }
}, 120_000);

afterAll(() => cleanup.run(), 120_000);

describe('GET /api/v1/competition?forHorseId', () => {
  const names = ['fit', 'noStaff', 'badHealth', 'young', 'old', 'threeTypes', 'unpaidGroom', 'unscored'];

  it.each(names)('says on every show what the entry window says: %s', async name => {
    const horse = horses[name];
    const { items } = await readAll(`forHorseId=${horse.id}`);
    const shown = new Map(items.map(item => [item.id, item.yourHorse]));
    const enterable = idsOf((await readAll(`forHorseId=${horse.id}&eligibleOnly=true`)).items);

    const { conformation, conformationLevel, conformationUndated, closed, notYetOpen, ...judged } = shows;
    for (const show of Object.values(judged)) {
      const res = await get(`${list}/show/${show.id}/entry-options`);
      expect(res.status).toBe(200);
      const option = res.body.data.horses.find(({ horseId }) => horseId === horse.id);
      const { eligible, code, reason, alreadyEntered: entered } = option;
      expect([show.name, shown.get(show.id)]).toEqual([show.name, { eligible, code, reason, entered }]);
      expect([show.name, enterable.includes(show.id)]).toEqual([show.name, eligible]);
    }
    expect(enterable).not.toContain(closed.id);
    expect(enterable).not.toContain(notYetOpen.id);
    expect(enterable).not.toContain(conformationUndated.id);
    for (const { id } of [conformation, conformationLevel]) {
      expect(enterable.includes(id)).toBe(shown.get(id).eligible);
    }
  });

  it('covers a yes and each kind of no, so the comparison above is not empty', async () => {
    const codesOf = async horse => {
      const { items } = await readAll(`forHorseId=${horse.id}`);
      const codes = new Map(items.map(({ id, yourHorse }) => [id, yourHorse.code]));
      return Object.fromEntries(Object.entries(shows).map(([key, { id }]) => [key, codes.get(id)]));
    };
    expect(await codesOf(horses.fit)).toEqual({
      everyLevel: null,
      itsLevel: null,
      nextLevel: 'showLevelRequired',
      racing: null,
      reining: null,
      jumping: null,
      gaited: 'gaitedBreedRequired',
      parade: null,
      qualifier: null,
      championship: 'prestigeRankRequired',
      entered: 'alreadyEntered',
      undated: 'showUndated',
      conformation: null,
      conformationLevel: null,
      conformationUndated: 'showUndated',
      closed: 'entryPeriodClosed',
      notYetOpen: 'showNotOpenYet',
    });
    expect(await codesOf(horses.threeTypes)).toMatchObject({
      everyLevel: 'disciplineTypeLimit',
      conformation: 'disciplineTypeLimit',
      racing: 'alreadyEntered',
    });
    expect(await codesOf(horses.unpaidGroom)).toMatchObject({
      everyLevel: null,
      parade: 'groomRequired',
    });
    // One show that cannot be judged refuses the horse there and leaves the rest of the list alone.
    expect(await codesOf(horses.unscored)).toMatchObject({
      everyLevel: null,
      conformation: null,
      conformationLevel: 'entryNotJudged',
    });
  });

  it.each([
    ['notYetOpen', 'showNotOpenYet'],
    ['closed', 'entryPeriodClosed'],
    ['undated', 'showUndated'],
  ])('gives one answer about the entry window: list, entry-options and entry itself: %s', async (key, code) => {
    const show = shows[key];
    const { items } = await readAll(`forHorseId=${horses.fit.id}`);
    const { yourHorse } = items.find(({ id }) => id === show.id);
    expect(yourHorse).toMatchObject({ eligible: false, code });

    const coins = async () =>
      (await prisma.user.findUnique({ where: { id: player.id }, select: { money: true } })).money;
    const before = await coins();
    const entry = await post(`${list}/enter`, { showId: show.id, horseId: horses.fit.id });
    expect({ status: entry.status, code: entry.body.code, message: entry.body.message }).toEqual({
      status: 409,
      code,
      message: yourHorse.reason,
    });
    expect(await coins()).toBe(before);
    expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(0);
  });

  it('opens the entry screen only for a show that takes entries now', async () => {
    const entryOpen = {};
    for (const key of ['everyLevel', 'notYetOpen', 'closed', 'undated']) {
      const res = await get(`${list}/show/${shows[key].id}/entry-options`);
      expect(res.status).toBe(200);
      entryOpen[key] = res.body.data.show.entryOpen;
    }
    expect(entryOpen).toEqual({ everyLevel: true, notYetOpen: false, closed: false, undated: false });
  });

  it.each([
    ['noStaff', 'conformationIneligible'],
    ['badHealth', 'conformationIneligible'],
    ['young', null],
    ['old', 'conformationIneligible'],
    ['unpaidGroom', 'groomCannotWork'],
  ])('judges a Conformation Show as its own entry does: %s', async (name, code) => {
    const horse = horses[name];
    const { items } = await readAll(`forHorseId=${horse.id}&showType=conformation`);
    const { yourHorse } = items.find(({ id }) => id === shows.conformation.id);
    expect(yourHorse).toMatchObject({ eligible: code === null, code, entered: false });
    expect(typeof yourHorse.reason).toBe(code === null ? 'object' : 'string');

    const res = await post(`${list}/conformation/enter`, {
      showId: shows.conformation.id,
      horseId: horse.id,
      groomId: horse.groomId ?? horses.fit.groomId,
    });
    expect([name, res.status === 201]).toEqual([name, yourHorse.eligible]);
  });

  it.each([
    ['conformationLevelTwo', 'conformationLevel', null],
    ['conformationLevelOne', 'conformationLevel', 'showLevelRequired'],
    ['threeTypes', 'conformationLevel', 'disciplineTypeLimit'],
    ['threeTypes', 'conformation', 'disciplineTypeLimit'],
  ])(
    'judges level and discipline types in a Conformation Show as its own entry does: %s, %s',
    async (name, key, code) => {
      const horse = horses[name];
      const { items } = await readAll(`forHorseId=${horse.id}&showType=conformation`);
      const { yourHorse } = items.find(({ id }) => id === shows[key].id);
      expect(yourHorse).toMatchObject({ eligible: code === null, code, entered: false });

      const res = await post(`${list}/conformation/enter`, {
        showId: shows[key].id,
        horseId: horse.id,
        groomId: horse.groomId,
      });
      expect(res.status).toBe(code === null ? 201 : 400);
      if (code !== null) {
        expect(res.body).toMatchObject({ code, message: yourHorse.reason });
      }
    },
  );

  it('gives the limit of three discipline types as the reason, in the words entry refuses with', async () => {
    const reasonFor = async (horse, query) => {
      const res = await get(`${list}?forHorseId=${horse.id}&eligibleOnly=true&${query}`);
      expect(res.status).toBe(200);
      if (res.body.horseReason !== null) {
        expect([query, res.body.data]).toEqual([query, []]);
      }
      return res.body.horseReason;
    };
    const refused = await post(`${list}/conformation/enter`, {
      showId: shows.conformation.id,
      horseId: horses.threeTypes.id,
      groomId: horses.threeTypes.groomId,
    });
    expect(refused.body.message).toContain('Racing, Reining, Show Jumping');

    for (const query of ['showType=conformation', 'showType=parade', 'discipline=dressage']) {
      expect([query, await reasonFor(horses.threeTypes, query)]).toEqual([query, refused.body.message]);
    }
    // A type the horse is active in stays open to it, and so do ridden shows as a whole.
    for (const query of ['discipline=racing', 'showType=ridden', 'limit=20']) {
      expect([query, await reasonFor(horses.threeTypes, query)]).toEqual([query, null]);
    }
    expect(await reasonFor(horses.twoAndConformation, 'showType=conformation')).toBeNull();
    expect(await reasonFor(horses.twoAndConformation, 'showType=parade')).toContain('(Conformation, Racing, Reining)');
  });

  it('says why a horse that can enter nothing has an empty list', async () => {
    const res = await get(`${list}?forHorseId=${horses.old.id}&eligibleOnly=true`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.totalRecords).toBe(0);
    expect(res.body.horseReason).toBe('Horses over 20 years old cannot compete');

    // A yearling may still enter Conformation Shows, so only the ridden list is closed to it.
    const young = await get(`${list}?forHorseId=${horses.young.id}&eligibleOnly=true`);
    expect(young.body.horseReason).toBeNull();
    const ridden = await get(`${list}?forHorseId=${horses.young.id}&showType=ridden`);
    expect(ridden.body.horseReason).toBe('Horse must be at least 3 years old to compete');

    const gaited = await get(`${list}?forHorseId=${horses.fit.id}&discipline=gaited`);
    expect(gaited.body.horseReason).toBe('Only gaited breeds can show in Gaited');
    const fit = await get(`${list}?forHorseId=${horses.fit.id}`);
    expect(fit.body.horseReason).toBeNull();
  });

  it('keeps the total and the order true across pages of the shows it may enter', async () => {
    const query = `forHorseId=${horses.fit.id}&eligibleOnly=true`;
    const whole = await readAll(query);
    const paged = await readAll(query, { limit: 3 });
    expect(whole.items.length).toBeGreaterThan(6);
    expect(idsOf(paged.items)).toEqual(idsOf(whole.items));
    expect(new Set(paged.totals)).toEqual(new Set([whole.items.length]));
    expect(paged.items.every(({ yourHorse }) => yourHorse.eligible)).toBe(true);

    const first = await get(`${list}?${ownShows}&${query}&limit=3`);
    const after = first.body.pageInfo.nextCursor;
    const next = await get(`${list}?${ownShows}&${query}&limit=3&cursor=${after}`);
    expect(idsOf(next.body.data)).toEqual(idsOf(whole.items.slice(3, 6)));
  });

  it("answers another player's horse exactly as one that does not exist", async () => {
    const theirs = await get(`${list}?forHorseId=${horses.fit.id}`, stranger);
    const missing = await get(`${list}?forHorseId=2147483647`, stranger);
    expect([theirs.status, missing.status]).toEqual([404, 404]);
    expect(theirs.body).toEqual(missing.body);
  });

  it.each([
    'forHorseId=abc',
    'forHorseId=0',
    'forHorseId=2147483648',
    'forHorseId=1&forHorseId=2',
    'eligibleOnly=true',
    'forHorseId=1&eligibleOnly=maybe',
    'yourEntries=maybe',
  ])('refuses a bad question: %s', async query => {
    expect((await get(`${list}?${query}`)).status).toBe(400);
  });
});

/**
 * The same refusal, in the same order, wherever a show is asked about: a horse already entered is
 * told so first, then why the show takes no entries, then why the horse may not enter.
 */
describe('one order of refusals in the list, the entry screen and entry itself (Equoria-z3xhx)', () => {
  const day = days => new Date(Date.now() + days * dayMs);
  const windows = [
    ['open', {}, null],
    ['unopened', { openDate: day(1) }, 'showNotOpenYet'],
    ['undated', { closeDate: null }, 'showUndated'],
    ['unopened and undated', { openDate: day(1), closeDate: null }, 'showNotOpenYet'],
    ['closed', { closeDate: day(-1) }, 'entryPeriodClosed'],
    ['over', { status: 'completed', closeDate: day(-1) }, 'showNotOpen'],
    ['over and undated', { status: 'completed', closeDate: null }, 'showNotOpen'],
  ];
  const kinds = [
    ['ridden', { discipline: 'Dressage' }],
    ['parade', { showType: 'parade', discipline: 'Parade' }],
    ['conformation', { showType: 'conformation', discipline: 'Conformation' }],
  ];
  const cases = kinds.flatMap(([type, kind]) =>
    windows.map(([name, dates, code]) => [type, name, { ...kind, ...dates }, code]),
  );
  let owner;
  let entered;
  let fit;
  let riderless;

  beforeAll(async () => {
    owner = await makeUser();
    entered = await makeHorse(owner.id);
    fit = await makeHorse(owner.id);
    riderless = await makeHorse(owner.id, { rider: false });
  }, 120_000);

  it.each(cases)(
    '%s, %s',
    async (type, _name, data, windowCode) => {
      const show = await makeShow({ ...data, name: `order ${type}` });
      await enterInto(show, entered, owner.id);
      const conformation = type === 'conformation';
      const coins = async () =>
        (await prisma.user.findUnique({ where: { id: owner.id }, select: { money: true } })).money;
      const before = await coins();

      // The entry screen does not serve Conformation Shows.
      const screen = conformation ? null : (await get(`${list}/show/${show.id}/entry-options`, owner)).body.data;
      if (screen) {
        expect(screen.show.entryOpen).toBe(windowCode === null);
      }

      for (const [who, horse, code] of [
        ['entered', entered, 'alreadyEntered'],
        ['fit', fit, windowCode],
        // A Conformation Show asks for no rider.
        ['riderless', riderless, windowCode ?? (conformation ? null : 'riderRequired')],
      ]) {
        const answers = [];
        if (show.status === 'open') {
          // The list holds only shows that are still open.
          const found = await get(`${list}?forHorseId=${horse.id}&q=${encodeURIComponent(show.name)}`, owner);
          answers.push(found.body.data[0].yourHorse);
        }
        if (screen) {
          answers.push(screen.horses.find(({ horseId }) => horseId === horse.id));
        }
        for (const answer of answers) {
          expect([who, answer.eligible, answer.code]).toEqual([who, code === null, code]);
          expect([who, answer.reason]).toEqual([who, answers[0].reason]);
        }
        if (code === null) {
          continue;
        }
        const res = await post(
          conformation ? `${list}/conformation/enter` : `${list}/enter`,
          { showId: show.id, horseId: horse.id, ...(conformation ? { groomId: horse.groomId } : {}) },
          owner,
        );
        expect([who, res.status]).toEqual([who, code === 'riderRequired' ? 400 : 409]);
        if (!conformation) {
          // The Conformation entry gives the words without a code.
          expect([who, res.body.code]).toEqual([who, code]);
        }
        if (answers.length > 0) {
          expect([who, res.body.message]).toEqual([who, answers[0].reason]);
        }
      }

      expect(await coins()).toBe(before);
      expect(await prisma.showEntry.count({ where: { showId: show.id } })).toBe(1);
      expect(await prisma.show.findUnique({ where: { id: show.id } })).toMatchObject({ feeEscrow: 0 });
    },
    60_000,
  );
});

describe('GET /api/v1/competition?yourEntries=true', () => {
  it("counts the entries this player made on each show, and nobody else's", async () => {
    const show = await makeShow({ discipline: 'Polo' });
    await enterInto(show, horses.fit);
    await enterInto(show, horses.young);
    await enterInto(show, horses.noStaff, stranger.id);
    const countFor = async (user, { id }) => {
      const { items } = await readAll('yourEntries=true', { user });
      return items.find(item => item.id === id).yourEntryCount;
    };
    expect(await countFor(player, show)).toBe(2);
    expect(await countFor(stranger, show)).toBe(1);
    expect(await countFor(stranger, shows.entered)).toBe(0);
  });
});

describe('GET /api/v1/competition?q', () => {
  it('finds shows by part of the name, in any case, and takes % and _ as written', async () => {
    const plain = await makeShow({ name: 'Moonlit Cup' });
    const marked = await makeShow({ name: '50%_Cup' });
    const idsFor = async q => idsOf((await readAll(`q=${encodeURIComponent(q)}`)).items);
    expect(await idsFor(`${tag} MOONLIT`)).toEqual([plain.id]);
    expect(await idsFor(`${tag} 50%_cup`)).toEqual([marked.id]);
    expect(await idsFor(`${tag} Moonlit_Cup`)).toEqual([]);
    expect(await idsFor(`${tag} %Cup`)).toEqual([]);
    expect((await get(`${list}?q=${'a'.repeat(101)}`)).status).toBe(400);
  });
});

describe('GET /api/v1/competition without the new parameters', () => {
  it('sends the same keys as before, in the same order (guard)', async () => {
    const res = await get(`${list}?limit=100&discipline=dressage`);
    expect(Object.keys(res.body)).toEqual(['success', 'data', 'pagination', 'pageInfo', 'meta']);
    const item = res.body.data.find(({ id }) => id === shows.everyLevel.id);
    expect(Object.keys(item).join(' ')).toBe(
      'id name discipline showType status levelMin levelMax entryFee prizePool date runDate openDate closeDate hostUserId currentEntries',
    );
  });
});

describe('GET /api/v1/competition/entry-summary', () => {
  it("gives one line for each of the player's own horses", async () => {
    const res = await get(`${list}/entry-summary`);
    expect(res.status).toBe(200);
    const byId = new Map(res.body.data.horses.map(line => [line.horseId, line]));
    expect(new Set(byId.keys())).toEqual(new Set(Object.values(horses).map(({ id }) => id)));
    expect(byId.get(horses.threeTypes.id)).toEqual({
      horseId: horses.threeTypes.id,
      openEntries: 3,
      activeDisciplines: ['Racing', 'Reining', 'Show Jumping'],
      refusal: null,
      offered: true,
    });
    expect(byId.get(horses.noStaff.id).refusal).toEqual({
      code: 'riderRequired',
      reason: 'An assigned rider is required to compete',
    });
    expect(byId.get(horses.old.id).refusal.code).toBe('ageTooOld');
    expect(byId.get(horses.badHealth.id).refusal.code).toBe('horseBadHealth');
  });

  it('leaves out a show that has run, and offers only the horses of the Active barn', async () => {
    const user = await makeUser();
    const inside = await makeHorse(user.id);
    const outside = await makeHorse(user.id);
    await enterInto(await makeShow({ status: 'completed' }), inside, user.id);
    const barn = await prisma.customBarn.create({
      data: { userId: user.id, name: `Barn ${uid()}`, isActive: true },
    });
    await prisma.horse.update({ where: { id: inside.id }, data: { customBarnId: barn.id } });

    const res = await get(`${list}/entry-summary`, user);
    const line = id => res.body.data.horses.find(({ horseId }) => horseId === id);
    expect(line(inside.id)).toMatchObject({ openEntries: 0, activeDisciplines: [], offered: true });
    expect(line(outside.id).offered).toBe(false);
  });

  it('counts every open entry, and each discipline type once', async () => {
    const user = await makeUser();
    const horse = await makeHorse(user.id);
    const idle = await makeHorse(user.id);
    const conformation = { showType: 'conformation', discipline: 'Conformation' };
    const entered = [
      {},
      {},
      { discipline: 'Racing' },
      { discipline: 'Racing', showType: 'parade' },
      { status: 'executing' },
      { ...conformation, closeDate: null },
      // Not open: an undated ridden show never runs, and the others are over.
      { discipline: 'Polo', closeDate: null },
      { discipline: 'Polo', status: 'cancelled' },
      { ...conformation, status: 'completed' },
    ];
    for (const data of entered) {
      await enterInto(await makeShow(data), horse, user.id);
    }
    // In a club team event the type is the discipline of the part the horse rides.
    const joust = await makeShow({ showType: 'team', discipline: 'Jousting' });
    const club = await clubRows.club(user.id);
    const team = await prisma.showTeam.create({
      data: { showId: joust.id, clubId: club.id, clubName: club.name, teamNumber: 1 },
    });
    await prisma.showEntry.create({
      data: { showId: joust.id, horseId: horse.id, userId: user.id, teamId: team.id, teamPart: 'ring' },
    });

    const res = await get(`${list}/entry-summary`, user);
    const line = id => res.body.data.horses.find(({ horseId }) => horseId === id);
    expect(line(horse.id)).toMatchObject({
      openEntries: 7,
      activeDisciplines: ['Conformation', 'Dressage', 'Parade', 'Racing', 'Roping'],
    });
    expect(line(idle.id)).toMatchObject({ openEntries: 0, activeDisciplines: [] });
    // The entry's own read of the types, which the summary's count must agree with.
    const ids = [horse.id, idle.id];
    const byEntry = await loadActiveDisciplineTypes(prisma, ids);
    for (const id of ids) {
      expect(line(id).activeDisciplines).toEqual(byEntry.get(id));
    }
  });

  it('asks for a sign-in', async () => {
    const res = await request(app).get(`${list}/entry-summary`).set('Origin', origin);
    expect(res.status).toBe(401);
  });
});
