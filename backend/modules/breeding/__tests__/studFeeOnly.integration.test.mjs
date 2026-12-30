/**
 * A change of the stud fee alone (Equoria-aqxv4.6): POST /horses/:id/stud-listing?feeOnly=true
 * changes only a stallion who is at stud, keeps the mode he has, and is refused with 409
 * `notAtStud` otherwise. So a page that still shows an old listing never puts him back at stud.
 * ?newListing=true is its mirror: only a stallion who is not at stud is listed, and one who is
 * stays as he is with 409 `alreadyAtStud`.
 * ?modeChange=true changes the mode of a stallion who is at stud, and his fee only when one is
 * sent: a fee the page did not know of stays, and an ended listing stays ended.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  disconnectLockClient,
  holdRowLockUntil,
  listAtStud,
  makeHorse,
  makePlayer,
  registerCleanup,
  seedPendingRequest,
  sendJson,
  sharedBreed,
  unlistAtStud,
} from './helpers/studBookingFixtures.mjs';

const PREFIX = 'TestFixture-aqxv46-feeonly';
const atPublic = { studStatus: 'At Public Stud', studFee: 450 };
const atPrivate = { studStatus: 'At Private Stud', studFee: 450 };
const notAtStud = { studStatus: 'Not at Stud', studFee: 0 };

describe('a change of the stud fee alone (Equoria-aqxv4.6)', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  let breed;
  let owner;
  let mareOwner;

  async function horse(player, sex, extra = {}) {
    const made = await makeHorse(PREFIX, { ownerId: player.user.id, sex, breedId: breed.id, ...extra });
    horseIds.push(made.id);
    return made;
  }

  const changeFee = (stallion, body = { studFee: 500 }, mark = 'feeOnly=true') =>
    sendJson('post', `/api/v1/horses/${stallion.id}/stud-listing?${mark}`, owner.token, body);

  const listingOf = ({ id }) => prisma.horse.findUnique({ where: { id }, select: { studStatus: true, studFee: true } });

  async function waitingRequest(stallion) {
    const dam = await horse(mareOwner, 'Mare');
    return seedPendingRequest({
      sire: stallion,
      dam,
      mareOwner: mareOwner.user,
      stallionOwner: owner.user,
      fee: 450,
    });
  }
  const outcomeOf = ({ id }) =>
    prisma.breedingRecord.findUnique({ where: { id }, select: { status: true, declineReason: true } });

  beforeEach(async () => {
    registerCleanup(cleanup, { userIds, horseIds });
    userIds.length = 0;
    horseIds.length = 0;
    breed = await sharedBreed();
    owner = await makePlayer(PREFIX, 'owner', 100);
    mareOwner = await makePlayer(PREFIX, 'mareOwner', 5000);
    userIds.push(owner.user.id, mareOwner.user.id);
  });

  afterEach(() => cleanup.run());
  afterAll(() => disconnectLockClient());

  it('refuses a stallion whose listing was ended meanwhile, and does not list him', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    expect((await unlistAtStud(owner.token, stallion.id)).status).toBe(200);
    const res = await changeFee(stallion);
    expect(res).toEqual({
      status: 409,
      body: { success: false, code: 'notAtStud', message: `${stallion.name} is not at stud.` },
    });
    expect(await listingOf(stallion)).toEqual(notAtStud);
  });

  it.each([
    ['Private', atPrivate, 'private', 'PENDING'],
    ['Public', atPublic, 'public', 'DECLINED'],
  ])(
    'keeps a %s stallion as he is, and treats his requests as the full change does',
    async (_name, terms, mode, status) => {
      const stallion = await horse(owner, 'Stallion', terms);
      const other = await horse(owner, 'Stallion', terms);
      const asked = await waitingRequest(stallion);
      const askedOther = await waitingRequest(other);

      const res = await changeFee(stallion);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ studStatus: terms.studStatus, studFee: 500 });
      expect(await listingOf(stallion)).toEqual({ studStatus: terms.studStatus, studFee: 500 });

      expect((await listAtStud(owner.token, other.id, { studFee: 500, mode })).status).toBe(200);
      expect((await outcomeOf(asked)).status).toBe(status);
      expect(await outcomeOf(asked)).toEqual(await outcomeOf(askedOther));
    },
  );

  it('loses to a withdrawal that is being written at that moment', async () => {
    const stallion = await horse(owner, 'Stallion', atPublic);
    const res = await holdRowLockUntil(
      tx => tx.horse.update({ where: { id: stallion.id }, data: notAtStud }),
      () => changeFee(stallion),
    );
    expect(res).toMatchObject({ status: 409, body: { code: 'notAtStud' } });
    expect(await listingOf(stallion)).toEqual(notAtStud);
  });

  it('keeps the mode that is being written at that moment, and its requests', async () => {
    const stallion = await horse(owner, 'Stallion', atPublic);
    const asked = await waitingRequest(stallion);
    const res = await holdRowLockUntil(
      tx => tx.horse.update({ where: { id: stallion.id }, data: atPrivate }),
      () => changeFee(stallion),
    );
    expect(res.status).toBe(200);
    expect(await listingOf(stallion)).toEqual({ studStatus: 'At Private Stud', studFee: 500 });
    expect((await outcomeOf(asked)).status).toBe('PENDING');
  });

  it.each(['feeOnly=1', 'feeOnly=True', 'feeOnly=false', 'feeOnly=', 'feeOnly=true&feeOnly=true'])(
    'refuses the mark %s and lists nobody',
    async mark => {
      const stallion = await horse(owner, 'Stallion');
      expect((await changeFee(stallion, { studFee: 500 }, mark)).status).toBe(400);
      expect(await listingOf(stallion)).toEqual(notAtStud);
    },
  );

  it('refuses a mode beside the mark, a fee too high, a mare, and a stallion over 20', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const mare = await horse(owner, 'Mare');
    const old = await horse(owner, 'Stallion', { ...atPublic, dateOfBirth: birthDateForAge(21), age: 21 });
    expect((await changeFee(stallion, { studFee: 500, mode: 'public' })).status).toBe(400);
    expect((await changeFee(stallion, { studFee: 2147483648 })).status).toBe(400);
    expect((await changeFee(mare)).status).toBe(400);
    expect(await changeFee(old)).toMatchObject({ status: 400, body: { code: 'stallionRetiredFromStud' } });
    expect(await listingOf(stallion)).toEqual(atPrivate);
    expect(await listingOf(old)).toEqual(atPublic);
  });

  it("answers another player's stallion as one that is not there", async () => {
    const theirs = await horse(mareOwner, 'Stallion', atPublic);
    expect((await changeFee(theirs)).status).toBe(404);
    expect(await listingOf(theirs)).toEqual(atPublic);
  });

  const listAnew = (stallion, body) => changeFee(stallion, body, 'newListing=true');
  const alreadyAtStud = { status: 409, body: { success: false, code: 'alreadyAtStud' } };

  it.each([
    ['without a mode', { studFee: 700 }],
    ['as Public', { studFee: 700, mode: 'public' }],
    ['as Private', { studFee: 700, mode: 'private' }],
  ])('a new listing %s leaves a Private stallion and his requests alone', async (_name, body) => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const asked = await waitingRequest(stallion);
    const res = await listAnew(stallion, body);
    expect(res).toMatchObject(alreadyAtStud);
    expect(res.body.message).toBe(`${stallion.name} is already at stud.`);
    expect(await listingOf(stallion)).toEqual(atPrivate);
    expect((await outcomeOf(asked)).status).toBe('PENDING');
  });

  it.each([
    ['without a mode', {}, 'At Public Stud', notAtStud],
    ['as Private', { mode: 'private' }, 'At Private Stud', notAtStud],
    ['who never had a standing', {}, 'At Public Stud', { studStatus: null, studFee: 0 }],
  ])('a new listing stands a stallion at stud: %s', async (_name, mode, studStatus, terms) => {
    const stallion = await horse(owner, 'Stallion', terms);
    expect((await listAnew(stallion, { studFee: 700, ...mode })).status).toBe(200);
    expect(await listingOf(stallion)).toEqual({ studStatus, studFee: 700 });
  });

  it('a new listing loses to one that is being written at that moment', async () => {
    const stallion = await horse(owner, 'Stallion');
    const res = await holdRowLockUntil(
      tx => tx.horse.update({ where: { id: stallion.id }, data: atPrivate }),
      () => listAnew(stallion, { studFee: 700 }),
    );
    expect(res).toMatchObject(alreadyAtStud);
    expect(await listingOf(stallion)).toEqual(atPrivate);
  });

  it('a new listing is refused while a Private one is still being ended, and lists nobody', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const res = await holdRowLockUntil(
      tx => tx.horse.update({ where: { id: stallion.id }, data: notAtStud }),
      () => listAnew(stallion, { studFee: 700 }),
    );
    expect(res).toMatchObject(alreadyAtStud);
    expect(await listingOf(stallion)).toEqual(notAtStud);
  });

  it.each(['newListing=1', 'newListing=false', 'newListing=', 'newListing=true&feeOnly=true'])(
    'refuses the mark %s and lists nobody',
    async mark => {
      const stallion = await horse(owner, 'Stallion');
      expect((await changeFee(stallion, { studFee: 500 }, mark)).status).toBe(400);
      expect(await listingOf(stallion)).toEqual(notAtStud);
    },
  );

  it("answers a new listing of another player's stallion as one that is not there", async () => {
    const theirs = await horse(mareOwner, 'Stallion', atPublic);
    expect((await listAnew(theirs, { studFee: 700 })).status).toBe(404);
    expect(await listingOf(theirs)).toEqual(atPublic);
  });

  const changeMode = (stallion, body = { mode: 'public' }) => changeFee(stallion, body, 'modeChange=true');
  const raised = { studStatus: 'At Private Stud', studFee: 5000 };

  it.each([
    ['Public', atPrivate, 'public', 'At Public Stud', 'DECLINED'],
    ['Private', atPublic, 'private', 'At Private Stud', 'PENDING'],
  ])(
    'a change to %s alone keeps the fee another page has set since',
    async (_name, terms, mode, studStatus, status) => {
      const stallion = await horse(owner, 'Stallion', terms);
      const asked = await waitingRequest(stallion);
      await prisma.horse.update({ where: { id: stallion.id }, data: { studFee: 5000 } });

      const res = await changeMode(stallion, { mode });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ studStatus, studFee: 5000 });
      expect(await listingOf(stallion)).toEqual({ studStatus, studFee: 5000 });
      expect((await outcomeOf(asked)).status).toBe(status);
    },
  );

  it('a change of the mode keeps the fee that is being raised at that moment', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const res = await holdRowLockUntil(
      tx => tx.horse.update({ where: { id: stallion.id }, data: { studFee: 5000 } }),
      () => changeMode(stallion),
    );
    expect(res.status).toBe(200);
    expect(await listingOf(stallion)).toEqual({ studStatus: 'At Public Stud', studFee: 5000 });
  });

  it.each([
    ['alone', { mode: 'public' }],
    ['with a fee', { mode: 'public', studFee: 500 }],
  ])('a change of the mode %s never reopens an ended listing', async (_name, body) => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    expect((await unlistAtStud(owner.token, stallion.id)).status).toBe(200);
    expect(await changeMode(stallion, body)).toEqual({
      status: 409,
      body: { success: false, code: 'notAtStud', message: `${stallion.name} is not at stud.` },
    });
    expect(await listingOf(stallion)).toEqual(notAtStud);
  });

  it.each([
    ['alone', { mode: 'public' }],
    ['with a fee', { mode: 'public', studFee: 500 }],
  ])('a change of the mode %s loses to a withdrawal at that moment', async (_name, body) => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const res = await holdRowLockUntil(
      tx => tx.horse.update({ where: { id: stallion.id }, data: notAtStud }),
      () => changeMode(stallion, body),
    );
    expect(res).toMatchObject({ status: 409, body: { code: 'notAtStud' } });
    expect(await listingOf(stallion)).toEqual(notAtStud);
  });

  it('a change of the mode keeps the fee of a listing that was ended and made again', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    expect((await unlistAtStud(owner.token, stallion.id)).status).toBe(200);
    const anew = { studFee: 5000, mode: 'private' };
    expect((await changeFee(stallion, anew, 'newListing=true')).status).toBe(200);
    expect(await listingOf(stallion)).toEqual(raised);
    expect((await changeMode(stallion)).status).toBe(200);
    expect(await listingOf(stallion)).toEqual({ studStatus: 'At Public Stud', studFee: 5000 });
  });

  it('a change of the mode with a fee writes both', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const asked = await waitingRequest(stallion);
    expect((await changeMode(stallion, { mode: 'public', studFee: 0 })).status).toBe(200);
    expect(await listingOf(stallion)).toEqual({ studStatus: 'At Public Stud', studFee: 0 });
    expect(await outcomeOf(asked)).toEqual({ status: 'DECLINED', declineReason: 'listingChanged' });
  });

  it('a change of the mode of an old listing without a fee answers a fee of 0', async () => {
    const stallion = await horse(owner, 'Stallion', { studStatus: 'At Private Stud', studFee: null });
    const res = await changeMode(stallion);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ studStatus: 'At Public Stud', studFee: 0 });
  });

  it('a change of the mode never reaches a horse who is sold at that moment', async () => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    const res = await holdRowLockUntil(
      tx =>
        tx.horse.update({
          where: { id: stallion.id },
          data: { userId: mareOwner.user.id, ...raised },
        }),
      () => changeMode(stallion),
    );
    expect(res.status).toBe(404);
    expect(await listingOf(stallion)).toEqual(raised);
  });

  it.each([
    ['modeChange=1', { mode: 'public' }],
    ['modeChange=false', { mode: 'public', studFee: 500 }],
    ['modeChange=', { mode: 'public', studFee: 500 }],
    ['modeChange=true', { studFee: 500 }],
    ['modeChange=true', { mode: 'none' }],
    ['modeChange=true', { mode: 'public', studFee: -1 }],
    ['modeChange=true', { mode: 'public', studFee: null }],
    ['modeChange=true', { mode: 'public', studFee: 2147483648 }],
    ['modeChange=true&newListing=true', { mode: 'public', studFee: 500 }],
    ['modeChange=true&feeOnly=true', { studFee: 500 }],
    ['newListing=true', { mode: 'public' }],
    ['', { mode: 'public' }],
  ])('refuses ?%s with %j and changes nothing', async (mark, body) => {
    const stallion = await horse(owner, 'Stallion', atPrivate);
    expect((await changeFee(stallion, body, mark)).status).toBe(400);
    expect(await listingOf(stallion)).toEqual(atPrivate);
  });

  it("answers a change of the mode of another player's stallion as one that is not there", async () => {
    const theirs = await horse(mareOwner, 'Stallion', atPrivate);
    expect((await changeMode(theirs)).status).toBe(404);
    expect(await listingOf(theirs)).toEqual(atPrivate);
  });

  it('without the mark still lists a stallion as Public', async () => {
    const stallion = await horse(owner, 'Stallion');
    expect((await listAtStud(owner.token, stallion.id, { studFee: 500 })).status).toBe(200);
    expect(await listingOf(stallion)).toEqual({ studStatus: 'At Public Stud', studFee: 500 });
  });
});
