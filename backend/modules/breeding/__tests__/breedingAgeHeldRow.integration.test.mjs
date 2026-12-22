/**
 * The 3-20 breeding ages hold on the row a breeding or stud write really holds (Equoria-wa1ze).
 *
 * Staff can change a horse's age between a request's age check and its write. Each race is
 * forced, not timed: the staff change is held uncommitted on its own connection until the
 * request is seen queued behind that row (holdRowLockUntil), so the request has already
 * passed its first check on the old age. It must then answer the plain refusal a player gets
 * for that age, and write nothing.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  actOnRequest,
  bookStud,
  breedOwnPair,
  disconnectLockClient,
  holdRowLockUntil,
  listAtStud,
  makeHorse,
  makePlayer,
  moneyOf,
  registerCleanup,
  requestPrivateStud,
  seedPendingRequest,
  sendJson,
  sharedBreed,
} from './helpers/studBookingFixtures.mjs';

const PREFIX = 'TestFixture-wa1ze-held';
const FEE = 300;
const tooYoung = name => `${name} is too young to breed (2 game-year(s); minimum is 3)`;
const retired = name => `${name} is retired and can no longer breed (21 game-years; horses breed until 20)`;

describe('a breeding or stud write re-checks the ages on the row it holds (Equoria-wa1ze)', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  let breed;
  let mareOwner;
  let studOwner;
  let mare;

  async function player(role, money) {
    const made = await makePlayer(PREFIX, role, money);
    userIds.push(made.user.id);
    return made;
  }

  async function horse(owner, sex, extra = {}) {
    const made = await makeHorse(PREFIX, { ownerId: owner.user.id, sex, breedId: breed.id, ...extra });
    horseIds.push(made.id);
    return made;
  }

  const stored = id => prisma.horse.findUnique({ where: { id } });

  /** Run `action` so that it reaches its write while a staff change of this horse's age is uncommitted. */
  const whileAgeChanges = (horseId, age, action) =>
    holdRowLockUntil(
      tx => tx.horse.update({ where: { id: horseId }, data: { dateOfBirth: birthDateForAge(age), age } }),
      action,
    );

  async function expectNothingHappened() {
    expect((await stored(mare.id)).inFoalSinceDate).toBeNull();
    expect(await moneyOf(mareOwner.user.id)).toBe(5000);
    expect(await moneyOf(studOwner.user.id)).toBe(100);
    expect(await prisma.userTransaction.count({ where: { userId: { in: userIds } } })).toBe(0);
    expect(await prisma.breedingRecord.count({ where: { damId: mare.id, status: 'COMPLETED' } })).toBe(0);
  }

  beforeEach(async () => {
    registerCleanup(cleanup, { userIds, horseIds });
    userIds.length = 0;
    horseIds.length = 0;
    breed = await sharedBreed();
    mareOwner = await player('mareOwner', 5000);
    studOwner = await player('studOwner', 100);
    mare = await horse(mareOwner, 'Mare');
  });

  afterEach(() => cleanup.run());
  afterAll(() => disconnectLockClient());

  it.each([
    [2, 'stallionTooYoungForStud', name => `${name} cannot stand at stud until he is 3 years old.`],
    [
      21,
      'stallionRetiredFromStud',
      name => `${name} is retired and cannot stand at stud (21 game-years; horses breed until 20).`,
    ],
  ])('stud listing: a stallion made %i meanwhile is not listed', async (age, code, message) => {
    const stallion = await horse(studOwner, 'Stallion');
    const res = await whileAgeChanges(stallion.id, age, () =>
      listAtStud(studOwner.token, stallion.id, { studFee: FEE, mode: 'public' }),
    );
    expect(res).toEqual({ status: 400, body: { success: false, code, message: message(stallion.name) } });
    expect(await stored(stallion.id)).toMatchObject({ age, studStatus: 'Not at Stud', studFee: 0 });
  });

  it.each([
    ['sire', 2, tooYoung],
    ['sire', 21, retired],
    ['dam', 2, tooYoung],
    ['dam', 21, retired],
  ])('own pair: a %s made %i meanwhile starts no pregnancy', async (side, age, message) => {
    const sire = await horse(mareOwner, 'Stallion');
    const changed = side === 'sire' ? sire : mare;
    const res = await whileAgeChanges(changed.id, age, () => breedOwnPair(mareOwner.token, sire.id, mare.id));
    expect(res).toEqual({ status: 400, body: { success: false, message: message(changed.name), data: null } });
    await expectNothingHappened();
  });

  it.each([
    ['stallion', 2, tooYoung],
    ['mare', 2, tooYoung],
    ['mare', 21, retired],
  ])('public booking: a %s made %i meanwhile is refused and no fee moves', async (side, age, message) => {
    const stud = await horse(studOwner, 'Stallion', { studStatus: 'At Public Stud', studFee: FEE });
    const changed = side === 'mare' ? mare : stud;
    const res = await whileAgeChanges(changed.id, age, () =>
      bookStud(mareOwner.token, stud.id, { damId: mare.id, expectedStudFee: FEE }),
    );
    expect(res).toEqual({ status: 400, body: { success: false, message: message(changed.name) } });
    await expectNothingHappened();
  });

  it('private request: a stallion made 2 meanwhile gets no request', async () => {
    const stud = await horse(studOwner, 'Stallion', { studStatus: 'At Private Stud', studFee: FEE });
    const res = await whileAgeChanges(stud.id, 2, () =>
      requestPrivateStud(mareOwner.token, stud.id, { damId: mare.id, expectedStudFee: FEE }),
    );
    expect(res).toEqual({ status: 400, body: { success: false, message: tooYoung(stud.name) } });
    expect(await prisma.breedingRecord.count({ where: { damId: mare.id } })).toBe(0);
  });

  it.each([
    ['stallion', 'stallionUnavailable'],
    ['mare', 'mareIneligible'],
  ])('approval: a %s made 2 meanwhile declines the request and no fee moves', async (side, reason) => {
    const stud = await horse(studOwner, 'Stallion', { studStatus: 'At Private Stud', studFee: FEE });
    const pending = await seedPendingRequest({
      sire: stud,
      dam: mare,
      mareOwner: mareOwner.user,
      stallionOwner: studOwner.user,
      fee: FEE,
    });
    const changed = side === 'mare' ? mare : stud;
    const res = await whileAgeChanges(changed.id, 2, () => actOnRequest(studOwner.token, pending.id, 'approve'));
    expect(res).toEqual({
      status: 409,
      body: {
        success: false,
        code: 'requestDeclined',
        message: tooYoung(changed.name),
        data: { declineReason: reason },
      },
    });
    expect(await prisma.breedingRecord.findUnique({ where: { id: pending.id } })).toMatchObject({
      status: 'DECLINED',
      declineReason: reason,
    });
    await expectNothingHappened();
  });

  it.each([
    [2, null],
    [3, { mode: 'public', fee: FEE }],
    [20, { mode: 'public', fee: FEE }],
    [21, null],
  ])('a visitor to a listed horse aged %i sees the plaque %j', async (age, stud) => {
    const listed = await horse(studOwner, 'Stallion', {
      studStatus: 'At Public Stud',
      studFee: FEE,
      dateOfBirth: birthDateForAge(age),
      age,
    });
    const res = await sendJson('get', `/api/v1/horses/${listed.id}/visit`, mareOwner.token);
    expect([res.status, res.body.data.stud]).toEqual([200, stud]);
  });
});
