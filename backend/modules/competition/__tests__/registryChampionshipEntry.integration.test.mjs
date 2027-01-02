/**
 * Who may enter a Registry Championship (Equoria-2xni0.6): a horse in that breed's registry
 * (Q-DESK-1082) with the rank Accomplished or higher in Conformation (Q-DESK-1181), for 250 EQ
 * (Q-DESK-1083). The entry decides; the entry screen, the list for one horse and the Home
 * suggestion must say the same.
 *
 * Real app, JWT, CSRF and database. No mocks.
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
import { competitionDateOfBirth, giveEligibleGroom } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { enterShowDeferredTx, getShowForEntry } from '../services/competitionRouteQueries.mjs';
import { conformationScope, giveRank, registryChampionshipColumns } from './helpers/prestigeRankFixtures.mjs';

const prefix = 'TestFixture-2xni06entry';
const origin = 'http://localhost:3000';
const api = '/api/v1/competition';
const dayMs = 24 * 60 * 60 * 1000;
const fee = 250;
const uid = () => randomBytes(5).toString('hex');

const userIds = [];
const horseIds = [];
const showIds = [];
const groomIds = [];
const cleanup = createCleanupTracker();
let arabian;
let morgan;
let camarillo;

async function makeUser() {
  const name = `xni06${uid()}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${name}@test.local`,
      username: name,
      password: 'irrelevant-hash',
      firstName: 'Registry',
      lastName: 'Tester',
      money: 10_000,
    },
  });
  userIds.push(user.id);
  return user;
}

const conformationScores = Object.fromEntries(
  'head neck shoulders back hindquarters legs hooves topline overallConformation'
    .split(' ')
    .map(region => [region, 70]),
);

/** A horse that meets every other rule of a Conformation Show. */
async function makeHorse(userId, breedId, { rank = 'accomplished', ...data } = {}) {
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId,
      breedId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      conformationScores,
      ...data,
    },
    horseIds,
  );
  const assignment = { createdAt: new Date(Date.now() - 5 * dayMs) };
  const { groom } = await giveEligibleGroom(prisma, { horseId: horse.id, userId, assignment }, groomIds);
  await giveRank(horse.id, rank, conformationScope);
  return { ...horse, groomId: groom.id };
}

async function makeShow(columns, closesAt = new Date(Date.now() + 7 * dayMs)) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      showType: 'conformation',
      discipline: 'Conformation',
      entryFee: fee,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      runDate: closesAt,
      closeDate: closesAt,
      openDate: new Date(Date.now() - 60_000),
      status: 'open',
      ...columns,
    },
  });
  showIds.push(show.id);
  return show;
}
const championshipFor = (breed, closesAt) => makeShow(registryChampionshipColumns(breed.id), closesAt);

const tokenFor = user => generateTestToken({ id: user.id, email: user.email, role: 'user' });

async function enter(user, show, horse, extra = {}) {
  const token = tokenFor(user);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(show.showType === 'conformation' ? `${api}/conformation/enter` : `${api}/enter`)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ showId: show.id, horseId: horse.id, groomId: horse.groomId, ...extra });
}

const get = (user, path) =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${tokenFor(user)}`);

/** What the entry screen says of this horse at this show. */
async function screen(user, show, horse) {
  const res = await get(user, `${api}/conformation/eligibility/${horse.id}?showId=${show.id}`);
  expect(res.status).toBe(200);
  return { eligible: res.body.data.eligible, errors: res.body.data.errors };
}

/** What the Arena list for one horse says of this show; its enterable shows must agree. */
async function listed(user, show, horse) {
  const query = `${api}?q=${encodeURIComponent(show.name)}&forHorseId=${horse.id}`;
  const [all, enterable] = [await get(user, query), await get(user, `${query}&eligibleOnly=true`)];
  expect([all.status, enterable.status]).toEqual([200, 200]);
  const { eligible, code, reason } = all.body.data.find(({ id }) => id === show.id).yourHorse;
  expect(enterable.body.data.map(({ id }) => id)).toEqual(eligible ? [show.id] : []);
  return { eligible, code, reason };
}

/** Every trace an entry would leave. */
async function traces(user, show) {
  const [{ money }, { feeEscrow }, entries, ledger] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } }),
    prisma.showEntry.count({ where: { showId: show.id } }),
    prisma.userTransaction.count({ where: { userId: user.id } }),
  ]);
  return { money: Number(money), feeEscrow, entries, ledger };
}

async function expectNotEntered(user, show, horse, status, extra) {
  const before = await traces(user, show);
  const res = await enter(user, show, horse, extra);
  expect(res.status).toBe(status);
  expect(await traces(user, show)).toEqual(before);
  return res.body;
}

beforeAll(async () => {
  cleanup.add(() => releaseShowEscrow(showIds), 'escrow');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  const breed = name => prisma.breed.findFirstOrThrow({ where: { name }, select: { id: true, name: true } });
  arabian = await breed('Arabian');
  morgan = await breed('Morgan');
  camarillo = await breed('Camarillo White Horse');
}, 60000);

afterAll(() => cleanup.run(), 60000);

const coat = allele => ({ colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: allele } });
const breedCode = 'registryBreedRequired';
const rankWords =
  'For horses with the Prestige rank Accomplished in Conformation. This horse has not reached that rank yet.';

describe('refused before any coins move, in the same words everywhere', () => {
  it.each([
    ['another breed', () => arabian, () => [morgan.id, { rank: 'legendary' }], breedCode],
    ['no breed', () => arabian, () => [null, { rank: 'legendary' }], breedCode],
    ['a Camarillo that is not white', () => camarillo, () => [camarillo.id, coat('w/w')], breedCode],
    ['the breed, one rank below', () => arabian, () => [arabian.id, { rank: 'recognized' }], 'prestigeRankRequired'],
  ])(
    '%s',
    async (_name, breedOf, horseOf, code) => {
      const player = await makeUser();
      const show = await championshipFor(breedOf());
      const horse = await makeHorse(player.id, ...horseOf());
      const message = code === breedCode ? `This show is for the ${breedOf().name} breed only.` : rankWords;

      expect(await expectNotEntered(player, show, horse, 400)).toEqual({ success: false, code, message });
      expect(await screen(player, show, horse)).toEqual({ eligible: false, errors: [message] });
      expect(await listed(player, show, horse)).toEqual({ eligible: false, code, reason: message });
    },
    60000,
  );

  it('a breed, rank or class sent by the player changes nothing', async () => {
    const player = await makeUser();
    const show = await championshipFor(arabian);
    const horse = await makeHorse(player.id, morgan.id);
    const claimed = {
      breedId: arabian.id,
      breedHeld: arabian.id,
      breedNeeded: morgan.id,
      registryBreedId: morgan.id,
      registryBreed: { name: 'Morgan' },
      prestigeEventClass: 'regular',
    };
    expect((await expectNotEntered(player, show, horse, 400, claimed)).code).toBe(breedCode);
  }, 60000);

  it("is judged on the show as stored, whatever the caller's copy says", async () => {
    const player = await makeUser();
    const { id: showId } = await championshipFor(arabian);
    const { id: horseId } = await makeHorse(player.id, morgan.id);
    const show = { ...(await getShowForEntry(showId)), prestigeEventClass: 'regular', registryBreedId: morgan.id };
    const entering = enterShowDeferredTx({ show, showId, horseId, userId: player.id });
    await expect(entering).rejects.toMatchObject({ code: breedCode });
    expect(await traces(player, { id: showId })).toMatchObject({ money: 10_000, feeEscrow: 0, entries: 0 });
  }, 60000);

  it('guard: a banned player cannot enter, which is why the opener does not count one', async () => {
    const player = await makeUser();
    const show = await championshipFor(arabian);
    const horse = await makeHorse(player.id, arabian.id);
    const token = tokenFor(player);
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    await prisma.conductRecord.create({
      data: { userId: player.id, kind: 'ban', reason: 'test', issuedById: player.id, issuedByRole: 'owner' },
    });
    const before = await traces(player, show);
    const res = await request(app)
      .post(`${api}/conformation/enter`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ showId: show.id, horseId: horse.id, groomId: horse.groomId });
    expect({ status: res.status, code: res.body.code }).toEqual({ status: 403, code: 'accountBanned' });
    expect(await traces(player, show)).toEqual(before);
  }, 60000);
});

describe('taken', () => {
  it.each([
    ['the breed, Accomplished', () => arabian, {}],
    ['the breed, a higher rank', () => arabian, { rank: 'distinguished' }],
    ['a white Camarillo', () => camarillo, coat('W4/w')],
  ])(
    '%s: 250 EQ, and every screen says yes',
    async (_name, breedOf, horseData) => {
      const player = await makeUser();
      const show = await championshipFor(breedOf());
      const horse = await makeHorse(player.id, breedOf().id, horseData);
      expect(await screen(player, show, horse)).toEqual({ eligible: true, errors: [] });
      expect(await listed(player, show, horse)).toEqual({ eligible: true, code: null, reason: null });

      expect((await enter(player, show, horse)).status).toBe(201);
      expect(await traces(player, show)).toEqual({ money: 10_000 - fee, feeEscrow: fee, entries: 1, ledger: 2 });
    },
    60000,
  );

  it('guard: weekly and theme Conformation Shows still take every breed, and none', async () => {
    const player = await makeUser();
    const theme = { prestigeEventClass: 'seasonalEvent', prestigeOccurrenceKey: `season/${uid()}` };
    for (const columns of [{}, theme]) {
      const show = await makeShow(columns);
      for (const breedId of [arabian.id, morgan.id, null]) {
        const horse = await makeHorse(player.id, breedId, { rank: null });
        expect(await screen(player, show, horse)).toEqual({ eligible: true, errors: [] });
        expect((await enter(player, show, horse)).status).toBe(201);
      }
    }
  }, 90000);
});

describe('a show the game did not open this way takes nobody', () => {
  it.each([
    ['a made-up key', () => ({ prestigeOccurrenceKey: `registry/${uid()}` })],
    ['the key of another breed', () => ({ registryBreedId: morgan.id })],
    ['a ridden show', () => ({ showType: 'ridden', discipline: 'Dressage' })],
  ])(
    '%s',
    async (_name, change) => {
      const player = await makeUser();
      const show = await makeShow({ ...registryChampionshipColumns(arabian.id), ...change() });
      for (const breed of [arabian, morgan]) {
        const horse = await makeHorse(player.id, breed.id, { rank: 'legendary' });
        await expectNotEntered(player, show, horse, 500);
        expect(await listed(player, show, horse)).toMatchObject({ eligible: false, code: 'entryNotJudged' });
      }
    },
    60000,
  );
});

it('the Home suggestion offers it only to a player with a horse that may enter', async () => {
  const show = await championshipFor(arabian, new Date(Date.now() + 3 * 60_000));
  const suggestedTo = async breedId => {
    const player = await makeUser();
    await makeHorse(player.id, breedId);
    const res = await get(player, '/api/v1/next-actions');
    expect(res.status).toBe(200);
    return res.body.data.actions.filter(({ type }) => type === 'compete').map(({ metadata }) => metadata.showId);
  };
  expect(await suggestedTo(morgan.id)).not.toContain(show.id);
  expect(await suggestedTo(arabian.id)).toEqual([show.id]);
}, 60000);
