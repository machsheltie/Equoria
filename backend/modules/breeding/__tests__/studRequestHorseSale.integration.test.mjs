/**
 * The other players a horse sale tells (Equoria-t0962).
 *
 * A sale declines a stallion's pending stud requests and cancels a mare's, and tells the player
 * at the other end of each. staffTimeBackHorseSaleLocks (staff module) proves the deadlock this
 * had with the undo of a time-back. Real HTTP, real DB.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { subscribeUserEvents } from '../../../services/eventBus.mjs';
import {
  buyHorseHttp,
  makeHorse,
  makePlayer,
  registerCleanup,
  requestPrivateStud,
  sharedBreed,
} from './helpers/studBookingFixtures.mjs';

const prefix = 'TestFixture-t0962';
const startingMoney = 5000;
const salePrice = 1200;
const studFee = 250;

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const unsubscribes = [];
/** What each player's open page heard at once, by player id. */
let heard;
let breed;

async function player(role) {
  const made = await makePlayer(prefix, role, startingMoney);
  const { id } = made.user;
  userIds.push(id);
  heard.set(id, []);
  unsubscribes.push(subscribeUserEvents(id, ({ type }) => heard.get(id).push(type)));
  return made;
}

async function horse(owner, sex, extra = {}) {
  const made = await makeHorse(prefix, { ownerId: owner.user.id, sex, breedId: breed.id, ...extra });
  horseIds.push(made.id);
  return made;
}

const atPrivateStud = { studStatus: 'At Private Stud', studFee };
const onTheMarket = { forSale: true, salePrice };

async function askForStallion(asker, stallion, mare) {
  const res = await requestPrivateStud(asker.token, stallion.id, { damId: mare.id, expectedStudFee: studFee });
  expect([res.status, res.body.message]).toEqual([201, expect.stringContaining('Your request was sent')]);
}

const endedTypes = ['studRequestDeclined', 'studRequestCancelled'];
const onlyEnded = types => types.filter(type => endedTypes.includes(type));

/** How a player was told that a request ended: in the stored list, and at once on an open page. */
async function toldOf({ user: { id } }) {
  const stored = await prisma.notification.findMany({ where: { userId: id }, select: { type: true } });
  return { stored: onlyEnded(stored.map(({ type }) => type)), live: onlyEnded(heard.get(id)) };
}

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

describe('a horse sale and the other players it tells (Equoria-t0962)', () => {
  it('a sold stallion: the player whose request it declined hears it at once', async () => {
    const [seller, buyer, asker] = [await player('seller'), await player('buyer'), await player('asker')];
    const stallion = await horse(seller, 'Stallion', { ...atPrivateStud, ...onTheMarket });
    await askForStallion(asker, stallion, await horse(asker, 'Mare'));

    const sale = await buyHorseHttp(buyer.token, stallion.id, salePrice);

    expect(sale.status).toBe(200);
    expect(await toldOf(asker)).toEqual({ stored: ['studRequestDeclined'], live: ['studRequestDeclined'] });
  }, 60_000);
});
