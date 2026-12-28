/**
 * A Breeding Specialist's report ordered, or their desk saved, while something else happens
 * (Equoria-omqzc.5, .6).
 *
 * Each case holds a real row lock on a second connection, sends the orders one at a time so the
 * order they queue in is known, then lets them through. Real routes, sign-in, CSRF and database.
 */

import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { answer, lapsedPremium, specialistOffice } from './helpers/specialistOffice.mjs';

const { specialist, mare, stallion, atStud, office, stateOf, savedReports, cleanUp } =
  specialistOffice('TestFixture-omqzc5race');
const barrierClient = createBarrierClient();
afterEach(cleanUp, 60000);
afterAll(() => barrierClient.$disconnect());

const playerRow = id => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;

/** Hold `lock`, queue the requests in this order, let them run; the answers in the same order. */
async function inOrder(lock, ...senders) {
  const held = await holdLock(barrierClient, lock);
  const inFlight = [];
  try {
    for (const send of senders) {
      // A supertest request is thenable, not a Promise; Promise.resolve starts it.
      inFlight.push(Promise.resolve(send()));
      await held.waitForQueued(inFlight.length);
    }
  } finally {
    await held.release();
  }
  return Promise.all(inFlight);
}

describe('two presses at once', () => {
  it.each([
    ['paid', 80, 1000],
    ['paid, with EQ for one only', 80, 80],
    ['free', 0, 1000],
  ])(
    'with one key are one report and one charge: %s',
    async (_label, price, money) => {
      const { client, breeder, her, him } = await office({ price, money });
      const key = randomUUID();
      const press = () => client.order(breeder, her, him, { key });
      const [first, second] = await inOrder(playerRow(client.id), press, press);

      expect([first.status, second.status]).toEqual([201, 201]);
      expect(second.body).toEqual(first.body);
      expect(await savedReports(her)).toHaveLength(1);
      expect([await client.moneyNow(), await breeder.moneyNow()]).toEqual([money - price, 1000 + price]);
      expect(await client.ledger()).toHaveLength(price > 0 ? 1 : 0);
      expect(await breeder.ledger()).toHaveLength(price > 0 ? 1 : 0);
    },
    60000,
  );

  it('with one key for two pairs are one report; the other is refused, uncharged', async () => {
    const { client, breeder, studOwner, her, him } = await office();
    const other = await stallion(studOwner, atStud);
    const key = randomUUID();
    const [first, second] = await inOrder(
      playerRow(client.id),
      () => client.order(breeder, her, him, { key }),
      () => client.order(breeder, her, other, { key }),
    );
    expect(first.status).toBe(201);
    expect(answer(second)).toMatchObject({ status: 409, code: 'requestKeyUsed' });
    expect(await savedReports(her)).toHaveLength(1);
    expect([await client.moneyNow(), await breeder.moneyNow()]).toEqual([920, 1080]);
  }, 60000);

  it('with two keys and EQ for one, the second is refused for want of EQ', async () => {
    const { client, breeder, her, him } = await office({ money: 100 });
    const press = () => client.order(breeder, her, him);
    const [first, second] = await inOrder(playerRow(client.id), press, press);
    expect(first.status).toBe(201);
    expect(answer(second)).toMatchObject({ status: 400, code: 'insufficientFunds' });
    expect([await client.moneyNow(), await breeder.moneyNow()]).toEqual([20, 1080]);
    expect(await savedReports(her)).toHaveLength(1);
  }, 60000);
});

describe('something changes while the order waits', () => {
  const closed = { status: 409, code: 'notTakingOrders' };
  const noStallion = { status: 404, message: 'Stallion not available at stud' };
  const changeHorse = (id, data) => tx => tx.horse.update({ where: { id }, data });
  const changeDesk = (id, data) => tx => tx.breedingSpecialist.update({ where: { id }, data });

  it.each([
    ['the mare is sold', made => changeHorse(made.her.id, { userId: made.studOwner.id }), { status: 404 }],
    ['the stallion leaves stud', made => changeHorse(made.him.id, { studStatus: studStatuses.none }), noStallion],
    ['the stallion is deleted', made => tx => tx.horse.delete({ where: { id: made.him.id } }), noStallion],
    [
      'the mare turns 21',
      made => changeHorse(made.her.id, { age: 21, dateOfBirth: birthDateForAge(21, new Date()) }),
      { status: 400, message: expect.stringMatching(/retired/) },
    ],
    ['the specialist closes', made => changeDesk(made.breeder.specialistId, { isOpen: false }), closed],
    [
      'the price goes up',
      made => changeDesk(made.breeder.specialistId, { price: 900 }),
      { status: 409, code: 'priceChanged' },
    ],
    [
      'the price goes down',
      made => changeDesk(made.breeder.specialistId, { price: 1 }),
      { status: 409, code: 'priceChanged' },
    ],
    [
      'the specialist gives up the job',
      made => async tx => {
        await playerRow(made.breeder.id)(tx);
        await tx.playerJob.delete({ where: { userId: made.breeder.id } });
      },
      closed,
    ],
    [
      'the specialist blocks the player',
      made => async tx => {
        await playerRow(made.breeder.id)(tx);
        await tx.playerBlock.create({
          data: { blockerId: made.breeder.id, blockedId: made.client.id, kind: 'block' },
        });
      },
      { status: 403, code: 'notTakingYourRequests' },
    ],
  ])(
    '%s: refused, and no coin moves',
    async (_label, change, refusal) => {
      const made = await office();
      const { client, breeder, her, him } = made;
      const before = await stateOf(made);
      const [res] = await inOrder(change(made), () => client.order(breeder, her, him));
      expect(answer(res)).toMatchObject(refusal);
      expect(await stateOf(made)).toEqual(before);
    },
    60000,
  );

  it('the player spends the EQ: refused, and only that was spent', async () => {
    const made = await office();
    const { client, breeder, her, him } = made;
    const before = await stateOf(made);
    const [res] = await inOrder(
      tx => tx.user.update({ where: { id: client.id }, data: { money: 79 } }),
      () => client.order(breeder, her, him),
    );
    expect(answer(res)).toMatchObject({ status: 400, code: 'insufficientFunds' });
    expect(await stateOf(made)).toEqual({ ...before, money: [79, 1000, 1000] });
  }, 60000);

  it("the specialist's account goes: refused, and no coin moves", async () => {
    const { client, breeder, her, him } = await office();
    const [res] = await inOrder(
      tx => tx.user.delete({ where: { id: breeder.id } }),
      () => client.order(breeder, her, him),
    );
    expect(answer(res)).toMatchObject(closed);
    expect(await client.moneyNow()).toBe(1000);
    expect(await client.ledger()).toEqual([]);
    expect(await savedReports(her)).toEqual([]);
  }, 60000);
});

describe('the specialist saves their desk', () => {
  const deskRow = id => prisma.breedingSpecialist.findUnique({ where: { id } });

  it('before a waiting order: the order sees the new price, and no coin moves', async () => {
    const made = await office();
    const { client, breeder, her, him } = made;
    const before = await stateOf(made);
    const [saved, ordered] = await inOrder(
      playerRow(breeder.id),
      () => breeder.saveDesk({ price: 90, isOpen: true }),
      () => client.order(breeder, her, him),
    );
    expect(saved.status).toBe(200);
    expect(answer(ordered)).toMatchObject({ status: 409, code: 'priceChanged' });
    expect(ordered.body.data.currentPrice).toBe(90);
    expect(await stateOf(made)).toEqual(before);
  }, 60000);

  it('after a waiting order: the order keeps the price it showed, and the count has it', async () => {
    const { client, breeder, her, him } = await office();
    const [ordered, saved] = await inOrder(
      playerRow(breeder.id),
      () => client.order(breeder, her, him),
      () => breeder.saveDesk({ price: 90, isOpen: false }),
    );
    expect(ordered.status).toBe(201);
    expect(saved.body.data).toEqual({ price: 90, isOpen: false, reportsWritten: 1 });
    expect([await client.moneyNow(), await breeder.moneyNow()]).toEqual([920, 1080]);
  }, 60000);

  it('for the first time twice at once: both are answered, and the last one stands', async () => {
    const own = await specialist({ desk: false });
    const [first, second] = await inOrder(
      playerRow(own.id),
      () => own.saveDesk({ price: 10, isOpen: true }),
      () => own.saveDesk({ price: 20, isOpen: false }),
    );
    expect([first.status, second.status]).toEqual([200, 200]);
    expect((await own.desk()).body.data).toEqual({ price: 20, isOpen: false, reportsWritten: 0 });
  }, 60000);

  it.each([
    ['Premium ends', userId => tx => tx.premiumMembership.update({ where: { userId }, data: lapsedPremium })],
    ['the job goes', userId => tx => tx.playerJob.delete({ where: { userId } })],
  ])(
    'while %s: refused, and the desk stays as it was',
    async (_label, change) => {
      const own = await specialist();
      const before = await deskRow(own.specialistId);
      const [res] = await inOrder(
        async tx => {
          await playerRow(own.id)(tx);
          await change(own.id)(tx);
        },
        () => own.saveDesk({ price: 1, isOpen: false }),
      );
      expect(answer(res)).toMatchObject({ status: 403, code: 'notSpecialist' });
      expect(await deskRow(own.specialistId)).toEqual(before);
    },
    60000,
  );

  it('waiting for their own row, it does not hold the desk: players come first', async () => {
    const own = await specialist();
    const held = await holdLock(barrierClient, playerRow(own.id));
    const inFlight = Promise.resolve(own.saveDesk({ price: 1, isOpen: true }));
    let free;
    try {
      await held.waitForQueued(1);
      free = await prisma.$queryRaw`
        SELECT "id" FROM "breeding_specialists" WHERE "id" = ${own.specialistId}
        FOR UPDATE SKIP LOCKED`;
    } finally {
      await held.release();
    }
    expect(free).toHaveLength(1);
    expect((await inFlight).status).toBe(200);
  }, 60000);
});

describe('orders that cross', () => {
  it.each([
    ['the lower id first', true],
    ['the higher id first', false],
  ])(
    'two specialists order from each other on the same two horses, and neither waits for ever (%s)',
    async (_label, lowFirst) => {
      const pair = [await specialist({ price: 30 }), await specialist({ price: 50 })];
      const [low, high] = pair.sort((a, b) => (a.id < b.id ? -1 : 1));
      const [herLow, himLow] = [await mare(low), await stallion(low, atStud)];
      const [herHigh, himHigh] = [await mare(high), await stallion(high, atStud)];
      const senders = [() => low.order(high, herLow, himHigh), () => high.order(low, herHigh, himLow)];
      const answers = await inOrder(playerRow(low.id), ...(lowFirst ? senders : senders.reverse()));
      expect(answers.map(({ status }) => status)).toEqual([201, 201]);
      expect(await low.moneyNow()).toBe(1000 - high.price + low.price);
      expect(await high.moneyNow()).toBe(1000 - low.price + high.price);
    },
    60000,
  );

  it('an order that waits for a player holds neither horse', async () => {
    const { client, breeder, her, him } = await office();
    const held = await holdLock(barrierClient, playerRow(breeder.id));
    const inFlight = Promise.resolve(client.order(breeder, her, him));
    let free;
    try {
      await held.waitForQueued(1);
      free = await prisma.$queryRaw`
        SELECT "id" FROM "horses" WHERE "id" IN (${her.id}, ${him.id})
        ORDER BY "id" FOR NO KEY UPDATE SKIP LOCKED`;
    } finally {
      await held.release();
    }
    expect(free).toHaveLength(2);
    expect((await inFlight).status).toBe(201);
  }, 60000);
});

describe('an order that fails half way', () => {
  it('stopped at its last step, it leaves coins, coin rows and reports as they were', async () => {
    const made = await office();
    const { client, breeder, her, him } = made;
    const before = await stateOf(made);
    const key = randomUUID();
    // An unfinished report with the same key on another connection: the order's own insert, which
    // comes after the coins have moved, waits to see whether it stays.
    const held = await holdLock(barrierClient, tx =>
      tx.specialistReport.create({
        data: {
          clientId: client.id,
          mareId: her.id,
          stallionId: him.id,
          snapshot: { version: 1 },
          requestKey: key,
          requestFingerprint: 'unfinished',
        },
      }),
    );
    const inFlight = Promise.resolve(client.order(breeder, her, him, { key }));
    let seen;
    let free;
    let failed;
    try {
      await held.waitForQueued(1);
      seen = await stateOf(made);
      // It waits with both players and both horses in hand.
      free = [
        await prisma.$queryRaw`
          SELECT "id" FROM "User" WHERE "id" IN (${client.id}, ${breeder.id})
          FOR NO KEY UPDATE SKIP LOCKED`,
        await prisma.$queryRaw`
          SELECT "id" FROM "horses" WHERE "id" IN (${her.id}, ${him.id})
          FOR NO KEY UPDATE SKIP LOCKED`,
      ];
      const [pid] = await blockedSessionPids(barrierClient, held.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      failed = await inFlight;
    } finally {
      await held.release();
    }
    expect(free).toEqual([[], []]);
    // Until all of it is done, nobody sees any of it.
    expect(seen).toEqual(before);
    expect(failed.status).toBe(500);
    // No database words and no ids for the player.
    expect(failed.body).toEqual({ success: false, message: 'Internal Server Error' });
    // `release` let the unfinished report through; of the order there is nothing.
    const { reports, ...after } = await stateOf(made);
    expect(reports.map(({ snapshot }) => snapshot)).toEqual([{ version: 1 }]);
    expect({ ...after, reports: [] }).toEqual(before);
    expect((await client.order(breeder, her, him)).status).toBe(201);
  }, 60000);
});
