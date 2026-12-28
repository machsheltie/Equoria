/**
 * The Breeding Specialist's own desk (Equoria-omqzc.6): their price, open or closed, and how many
 * reports they have written.
 *
 *   - Q-DESK-631 A: any whole price from 0 to the largest number the game can hold.
 *   - Q-DESK-633 B: of the orders they learn a count and nothing else.
 *   - Q-DESK-978 A: only a Premium player who holds the job. Choosing and changing the job is the
 *     job board's work (playerJobs), not the desk's.
 *
 * Real routes, sign-in, CSRF and database. Two requests at once are in specialistOrderRace.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { alwaysPremium, answer, keysOf, lapsedPremium, specialistOffice } from './helpers/specialistOffice.mjs';

const { player, specialist, mare, stallion, office, cleanUp } = specialistOffice('TestFixture-omqzc6');
afterEach(cleanUp, 60000);

const maxPrice = 2147483647;
const notSpecialist = {
  status: 403,
  code: 'notSpecialist',
  message: 'Only a Breeding Specialist can do this.',
};
const badPrice = {
  status: 400,
  code: undefined,
  message: 'Name a whole price from 0 to 2,147,483,647 EQ.',
};

/** The stored desk, or null when nothing was ever saved. */
const storedDesk = ({ id }) =>
  prisma.breedingSpecialist.findUnique({
    where: { userId: id },
    select: { price: true, isOpen: true },
  });

/** This specialist's entry in the list as `viewer` sees it. */
async function entryFor(viewer, { username }) {
  const res = await viewer.get('/breeding-specialists?limit=100');
  expect(res.status).toBe(200);
  return res.body.data.specialists.find(({ name }) => name === username);
}

/** The answer in full, so a new field fails here before a player sees it. */
const deskBody = (price, isOpen, reportsWritten) => ({
  success: true,
  data: { price, isOpen, reportsWritten },
});

describe('the desk of a player who holds the job', () => {
  it('is free, closed and without reports before anything is saved, and reading saves nothing', async () => {
    const own = await specialist({ desk: false });
    const res = await own.desk();
    expect(res.status).toBe(200);
    expect(res.body).toEqual(deskBody(0, false, 0));
    expect(await storedDesk(own)).toBeNull();
  });

  it('is listed to others once it is saved open, under its price', async () => {
    const [own, viewer] = [await specialist({ desk: false }), await player()];
    expect(await entryFor(viewer, own)).toBeUndefined();
    const saved = await own.saveDesk({ price: 80, isOpen: true });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual(deskBody(80, true, 0));
    expect((await own.desk()).body).toEqual(saved.body);
    expect(await entryFor(viewer, own)).toEqual({
      id: expect.any(Number),
      name: own.username,
      price: 80,
      isYou: false,
    });
  });

  it('changes its price and closes as often as the player likes, for no EQ', async () => {
    const [own, viewer] = [await specialist({ price: 80 }), await player()];
    expect((await own.saveDesk({ price: 5, isOpen: true })).body).toEqual(deskBody(5, true, 0));
    expect((await entryFor(viewer, own)).price).toBe(5);
    expect((await own.saveDesk({ price: 5, isOpen: false })).body).toEqual(deskBody(5, false, 0));
    expect(await entryFor(viewer, own)).toBeUndefined();
    expect((await own.saveDesk({ price: 6, isOpen: true })).body).toEqual(deskBody(6, true, 0));
    expect((await entryFor(viewer, own)).id).toBe(own.specialistId);
    expect(await own.moneyNow()).toBe(1000);
    expect(await own.ledger()).toEqual([]);
  });

  it.each([[0], [1], [maxPrice]])('takes the price %s', async price => {
    const own = await specialist({ desk: false });
    expect((await own.saveDesk({ price, isOpen: true })).body).toEqual(deskBody(price, true, 0));
    expect(await storedDesk(own)).toEqual({ price, isOpen: true });
  });

  it.each([
    ['below 0', -1],
    ['over the largest', maxPrice + 1],
    ['a part of a coin', 1.5],
    ['text', '80'],
    ['empty text', ''],
    ['a list', [80]],
    ['true', true],
    ['null', null],
    ['missing', undefined],
  ])('refuses a price that is %s, and keeps the old one', async (_label, price) => {
    const own = await specialist({ price: 80 });
    expect(answer(await own.saveDesk({ price, isOpen: false }))).toEqual(badPrice);
    expect(await storedDesk(own)).toEqual({ price: 80, isOpen: true });
  });

  it.each([['true'], [1], [[true]], [null], [undefined]])(
    'refuses open or closed that is neither: %p',
    async isOpen => {
      const own = await specialist({ price: 80 });
      expect((await own.saveDesk({ price: 90, isOpen })).status).toBe(400);
      expect(await storedDesk(own)).toEqual({ price: 80, isOpen: true });
    },
  );

  it("is always the signed-in player's: a player or desk named in the request is ignored", async () => {
    const [own, other] = [await specialist({ price: 80 }), await specialist({ price: 70 })];
    const res = await own.saveDesk({
      price: 1,
      isOpen: false,
      id: other.specialistId,
      userId: other.id,
      reportsWritten: 99,
    });
    expect(res.body).toEqual(deskBody(1, false, 0));
    expect(await storedDesk(other)).toEqual({ price: 70, isOpen: true });
  });
});

describe('how many reports were written', () => {
  it('counts each order, own ones too, and is all the specialist learns', async () => {
    const { client, breeder, her, him } = await office();
    const other = await specialist();
    expect((await client.order(breeder, her, him)).status).toBe(201);
    expect((await client.order(other, her, him)).status).toBe(201);
    const [ownMare, ownStallion] = [await mare(breeder), await stallion(breeder)];
    expect((await breeder.order(breeder, ownMare, ownStallion)).status).toBe(201);

    const res = await breeder.desk();
    expect(res.body).toEqual(deskBody(80, true, 2));
    const saved = await breeder.saveDesk({ price: 90, isOpen: true });
    expect(saved.body).toEqual(deskBody(90, true, 2));
    expect((await other.desk()).body).toEqual(deskBody(80, true, 1));
  });

  it('stands in no list, neither for others nor for the specialist', async () => {
    const { client, breeder, her, him } = await office();
    const ordered = await client.order(breeder, her, him);
    expect(ordered.status).toBe(201);
    for (const viewer of [client, breeder]) {
      const entry = await entryFor(viewer, breeder);
      expect(keysOf(entry)).toEqual(['id', 'isYou', 'name', 'price']);
    }
    expect(keysOf([ordered.body, (await client.reportsOf(her)).body])).not.toContain('reportsWritten');
  });
});

describe('who has a desk', () => {
  it.each([
    ['who never had Premium', { premium: null }],
    ['whose Premium has ended', { premium: lapsedPremium }],
    ['with another job', { job: 'herbalist' }],
    ['with no job', { job: null }],
    ['who is staff without the job', { job: null, premium: null, role: 'admin' }],
  ])('not a player %s: neither read nor saved', async (_label, options) => {
    const without = await specialist({ ...options, desk: false });
    expect(answer(await without.desk())).toEqual(notSpecialist);
    expect(answer(await without.saveDesk({ price: 1, isOpen: true }))).toEqual(notSpecialist);
    expect(await storedDesk(without)).toBeNull();

    const before = await specialist({ ...options, price: 80 });
    expect(answer(await before.desk())).toEqual(notSpecialist);
    expect(answer(await before.saveDesk({ price: 1, isOpen: false }))).toEqual(notSpecialist);
    expect(await storedDesk(before)).toEqual({ price: 80, isOpen: true });
  });

  it('nobody who is signed out, and nothing is saved without the CSRF token', async () => {
    const path = '/api/v1/breeding-specialists/mine';
    expect((await request(app).get(path)).status).toBe(401);
    const own = await specialist();
    expect((await own.saveDesk({ price: 1, isOpen: false }, { csrf: false })).status).toBe(403);
    expect(await storedDesk(own)).toEqual({ price: 80, isOpen: true });
  });

  it.each([
    [
      'Premium ends',
      ({ id }) => prisma.premiumMembership.update({ where: { userId: id }, data: lapsedPremium }),
      ({ id }) => prisma.premiumMembership.update({ where: { userId: id }, data: alwaysPremium }),
    ],
    [
      'the job changes',
      ({ id }) => prisma.playerJob.update({ where: { userId: id }, data: { job: 'herbalist' } }),
      ({ id }) => prisma.playerJob.update({ where: { userId: id }, data: { job: 'breeder' } }),
    ],
  ])(
    'when %s the specialist leaves the list at once; reports, price and count are kept',
    async (_label, stop, start) => {
      const { client, breeder, her, him } = await office();
      const ordered = await client.order(breeder, her, him);
      expect(ordered.status).toBe(201);

      await stop(breeder);
      expect(await entryFor(client, breeder)).toBeUndefined();
      expect(answer(await breeder.desk())).toEqual(notSpecialist);
      expect(answer(await client.order(breeder, her, him))).toMatchObject({
        status: 409,
        code: 'notTakingOrders',
      });
      const kept = await client.report(ordered.body.data.report.id);
      expect(kept.body.data).toEqual(ordered.body.data);

      await start(breeder);
      expect((await breeder.desk()).body).toEqual(deskBody(80, true, 1));
      expect((await entryFor(client, breeder)).price).toBe(80);
    },
  );
});
