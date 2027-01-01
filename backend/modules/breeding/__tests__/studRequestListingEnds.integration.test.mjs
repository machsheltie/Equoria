/**
 * Listing a stallion at Public Stud, taking him off and the Owner's set-age, met by new stud
 * requests (Equoria-uk236).
 *
 * Each ends the stallion's pending requests and first takes the account of every player it will
 * tell, before the horse. A player who asks for him in between was not among them, so it starts
 * over. staffTimeBackStudLocks (staff module) proves the deadlock this order avoids. Real HTTP,
 * real DB.
 *
 * The orders are forced, not timed: another connection holds the account the change takes next, FOR
 * UPDATE as a time-back holds the Owner's. The next player's stud request does not need that account,
 * so it goes through while the change waits.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { iso, nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { subscribeUserEvents } from '../../../services/eventBus.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  ORIGIN,
  makeHorse,
  makePlayer,
  registerCleanup,
  requestPrivateStud,
  sendJson,
  sharedBreed,
} from './helpers/studBookingFixtures.mjs';

const prefix = 'TestFixture-uk236';
const studFee = 250;
const atPrivateStud = { studStatus: 'At Private Stud', studFee };

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const unsubscribes = [];
/** What each player's open page heard at once, by player id. */
let heard;
let breed;
let barrierClient;

async function player(role) {
  const made = await makePlayer(prefix, role, 5000);
  const { id } = made.user;
  userIds.push(id);
  heard.set(id, []);
  unsubscribes.push(subscribeUserEvents(id, ({ type }) => heard.get(id).push(type)));
  return made;
}

/** The game's Owner, checked in on a browser. */
async function gameOwner() {
  const { user } = await player('gameOwner');
  await prisma.user.update({ where: { id: user.id }, data: { role: 'owner' } });
  return {
    token: generateTestToken({ id: user.id, email: user.email, role: 'owner' }),
    device: await checkedInDeviceCookie(user.id),
  };
}

async function setAge({ token, device }, horseId, gameAge) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`, device] });
  return request(app)
    .post(`/api/v1/admin/horses/${horseId}/set-age`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ gameAge });
}

async function horse(owner, sex, extra = {}) {
  const made = await makeHorse(prefix, { ownerId: owner.user.id, sex, breedId: breed.id, ...extra });
  horseIds.push(made.id);
  return made;
}

/** A player with a mare; `ask` sends their request for the stallion. */
async function askerFor(stallion, role) {
  const asker = await player(role);
  const mare = await horse(asker, 'Mare');
  const ask = async () => {
    const res = await requestPrivateStud(asker.token, stallion.id, { damId: mare.id, expectedStudFee: studFee });
    expect([res.status, res.body.message]).toEqual([201, expect.stringContaining('Your request was sent')]);
  };
  return { ...asker, ask };
}

const onlyDeclined = types => types.filter(type => type === 'studRequestDeclined');

/** How a player was told that a request was declined: in the stored list, and at once on an open page. */
async function toldOf({ user: { id } }) {
  const stored = await prisma.notification.findMany({ where: { userId: id }, select: { type: true } });
  return { stored: onlyDeclined(stored.map(({ type }) => type)), live: onlyDeclined(heard.get(id)) };
}

const requestsFor = async stallion =>
  (
    await prisma.breedingRecord.findMany({
      where: { sireId: stallion.id },
      select: { status: true, declineReason: true },
      orderBy: { id: 'asc' },
    })
  ).map(({ status, declineReason }) => [status, declineReason]);

/** Hold a player's account as a time-back holds the Owner's: no weaker lock makes the change wait. */
const holdAccount = ({ user: { id } }) =>
  holdLock(barrierClient, tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`);

/**
 * Send the change while each of `newAskers` asks in turn: each after the change has read the
 * pending requests, and before it has the horse. `first` has asked already.
 * `whileLastStartWaits` runs once every earlier start has rolled back and the last one waits.
 */
async function changeWhileAsked(send, first, newAskers, whileLastStartWaits = null) {
  let held = await holdAccount(first);
  let changing;
  try {
    changing = send();
    for (const asker of newAskers) {
      await held.waitForQueued(1);
      await asker.ask();
      const next = await holdAccount(asker);
      await held.release();
      held = next;
    }
    if (whileLastStartWaits) {
      await held.waitForQueued(1);
      whileLastStartWaits();
    }
  } finally {
    await held.release();
  }
  return changing;
}

beforeAll(() => {
  barrierClient = createBarrierClient();
});

afterAll(() => barrierClient.$disconnect());

beforeEach(async () => {
  userIds.length = 0;
  horseIds.length = 0;
  heard = new Map();
  registerCleanup(cleanup, { userIds, horseIds });
  breed = await sharedBreed();
});

afterEach(async () => {
  unsubscribes.splice(0).forEach(unsubscribe => unsubscribe());
  await cleanup.run();
});

const changes = [
  {
    change: 'listing him at Public Stud',
    send: (stallion, { studOwner }) =>
      sendJson('post', `/api/v1/horses/${stallion.id}/stud-listing?modeChange=true`, studOwner.token, {
        mode: 'public',
      }),
    leaves: { studStatus: 'At Public Stud', studFee },
    busy: 'The stud barn is busy right now, please retry in a moment.',
  },
  {
    change: 'taking him off stud',
    send: (stallion, { studOwner }) =>
      sendJson('delete', `/api/v1/horses/${stallion.id}/stud-listing`, studOwner.token, {}),
    leaves: { studStatus: 'Not at Stud', studFee: 0 },
    busy: 'The stud barn is busy right now, please retry in a moment.',
  },
  {
    change: 'the Owner setting his age below 3',
    send: (stallion, { staff }) => setAge(staff, stallion.id, 2),
    leaves: { studStatus: 'Not at Stud', studFee: 0, age: 2, sex: 'Colt' },
    busy: 'The server is busy right now, please retry in a moment.',
  },
];

describe('a stallion asked for while his stud requests are ended (Equoria-uk236)', () => {
  it.each(changes)(
    '$change: a player who asks meanwhile is declined with the first, each told once',
    async ({ send, leaves }) => {
      const studOwner = await player('studOwner');
      const staff = await gameOwner();
      const stallion = await horse(studOwner, 'Stallion', atPrivateStud);
      const first = await askerFor(stallion, 'first');
      const second = await askerFor(stallion, 'second');
      await first.ask();

      const changed = await changeWhileAsked(() => send(stallion, { studOwner, staff }), first, [second]);

      expect([changed.status, changed.body.success]).toEqual([200, true]);
      expect(await prisma.horse.findUnique({ where: { id: stallion.id } })).toMatchObject(leaves);
      expect(await requestsFor(stallion)).toEqual(Array(2).fill(['DECLINED', 'listingChanged']));
      const toldOnce = { stored: ['studRequestDeclined'], live: ['studRequestDeclined'] };
      expect([await toldOf(first), await toldOf(second)]).toEqual([toldOnce, toldOnce]);
    },
    60_000,
  );

  it.each(changes)(
    '$change: met by a new request each of the five times it starts, it gives up and has changed nothing',
    async ({ send, busy }) => {
      const studOwner = await player('studOwner');
      const staff = await gameOwner();
      const stallion = await horse(studOwner, 'Stallion', atPrivateStud);
      const first = await askerFor(stallion, 'first');
      const newAskers = [];
      for (let n = 1; n <= 5; n += 1) {
        newAskers.push(await askerFor(stallion, `asker${n}`));
      }
      await first.ask();

      const changed = await changeWhileAsked(() => send(stallion, { studOwner, staff }), first, newAskers);

      expect([changed.status, changed.body]).toEqual([503, { success: false, message: busy }]);
      const now = await prisma.horse.findUnique({ where: { id: stallion.id } });
      expect(now).toMatchObject({ ...atPrivateStud, age: stallion.age, sex: stallion.sex });
      expect(now.dateOfBirth).toEqual(stallion.dateOfBirth);
      expect(await requestsFor(stallion)).toEqual(Array(6).fill(['PENDING', null]));
      const told = [];
      for (const asker of [first, ...newAskers]) {
        told.push(await toldOf(asker));
      }
      expect(told).toEqual(Array(6).fill({ stored: [], live: [] }));
    },
    90_000,
  );
});

describe('midnight passes before a set-age starts over (Equoria-uk236)', () => {
  it('the birth date, the age, the listing and the answer all go by the new day', async () => {
    await nearMidnight(barrierClient, async ({ afterMidnight }) => {
      const studOwner = await player('studOwner');
      const staff = await gameOwner();
      const stallion = await horse(studOwner, 'Stallion', atPrivateStud);
      const first = await askerFor(stallion, 'first');
      const second = await askerFor(stallion, 'second');
      await first.ask();

      // 20 days old, a day short of 3 years: the birth date of the day before would make him 3.
      const gameAge = 2.86;
      const changed = await changeWhileAsked(
        () => setAge(staff, stallion.id, gameAge),
        first,
        [second],
        () => jest.setSystemTime(afterMidnight),
      );

      const birthDate = iso(birthDateForAge(gameAge, afterMidnight));
      const { dateOfBirth, ...stored } = await prisma.horse.findUnique({
        where: { id: stallion.id },
      });
      expect({ ...stored, dateOfBirth: iso(dateOfBirth) }).toMatchObject({
        dateOfBirth: birthDate,
        age: 2,
        sex: 'Colt',
        studStatus: 'Not at Stud',
        studFee: 0,
      });
      expect(await requestsFor(stallion)).toEqual(Array(2).fill(['DECLINED', 'listingChanged']));
      expect([changed.status, changed.body.data?.newAge]).toEqual([200, 2]);
      expect(changed.body.message).toContain(`(dateOfBirth: ${birthDate.slice(0, 10)})`);
    })();
  }, 60_000);
});

describe('a horse that changes hands while the Owner sets its age (Equoria-uk236)', () => {
  it('set-age waits for the new owner without holding the horse, then goes through', async () => {
    const seller = await player('seller');
    const buyer = await player('buyer');
    const staff = await gameOwner();
    const mare = await horse(seller, 'Mare');
    const sellerHeld = await holdAccount(seller);
    let buyerHeld;
    let setting;
    try {
      setting = setAge(staff, mare.id, 12);
      await sellerHeld.waitForQueued(1);
      await prisma.horse.update({ where: { id: mare.id }, data: { userId: buyer.user.id } });
      buyerHeld = await holdAccount(buyer);
      await sellerHeld.release();
      await buyerHeld.waitForQueued(1);

      // NOWAIT fails at once if the waiting set-age holds the horse.
      await expect(
        barrierClient.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${mare.id} FOR NO KEY UPDATE NOWAIT`,
      ).resolves.toEqual([{ id: mare.id }]);
    } finally {
      await sellerHeld.release();
      await buyerHeld?.release();
    }
    const aged = await setting;

    expect([aged.status, aged.body.success]).toEqual([200, true]);
    expect(await prisma.horse.findUnique({ where: { id: mare.id } })).toMatchObject({
      userId: buyer.user.id,
      age: 12,
    });
  }, 60_000);
});
