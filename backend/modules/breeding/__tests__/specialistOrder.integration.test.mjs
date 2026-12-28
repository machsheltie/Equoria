/**
 * Ordering a Breeding Specialist's report (Equoria-omqzc.5): the list, the order and its refusals.
 *
 *   - Q-DESK-631 A: any whole price, free included, and the specialist keeps all of it.
 *   - Q-DESK-633 B: the specialist never learns who ordered or on which horses.
 *   - Q-DESK-634 A: only a pair that could breed: the player's own mare, and a stallion of theirs or at stud.
 *   - Q-DESK-636: the list says a name and a price, nothing else about them.
 *
 * Real routes, sign-in, CSRF and database. Reading is in specialistReports, two requests at once in
 * specialistOrderRace, the specialist's own price and count in specialistDesk.
 */

import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { answer, lapsedPremium, specialistOffice } from './helpers/specialistOffice.mjs';

const { rows, player, specialist, mare, stallion, atStud, office, stateOf, savedReports, cleanUp } =
  specialistOffice('TestFixture-omqzc5');
afterEach(cleanUp, 60000);

const badHealth = { healthStatus: 'Critical', lastFedDate: null, lastVettedDate: null };
const closed = {
  status: 409,
  code: 'notTakingOrders',
  message: "This Breeding Specialist isn't taking orders now.",
};
const noMare = { status: 404, code: undefined, message: 'Mare not found' };
const noStallion = { status: 404, code: undefined, message: 'Stallion not available at stud' };

describe('the list of specialists', () => {
  const listFor = async (viewer, path = '?limit=100') => {
    const res = await viewer.get(`/breeding-specialists${path}`);
    expect(res.status).toBe(200);
    return res.body.data;
  };

  it('names who is open and holds the job now, with a price, A to Z, and nothing else', async () => {
    const viewer = await player();
    const [one, two] = [await specialist({ price: 0 }), await specialist({ price: 2147483647 })];
    const hidden = [
      await specialist({ isOpen: false }),
      await specialist({ premium: lapsedPremium }),
      await specialist({ premium: null }),
      await specialist({ job: 'herbalist' }),
      await specialist({ job: null }),
    ];
    const { specialists } = await listFor(viewer);
    const made = [one, two, ...hidden].map(({ specialistId }) => specialistId);
    expect(specialists.filter(({ id }) => made.includes(id))).toEqual(
      [one, two]
        .sort((a, b) => (a.username < b.username ? -1 : 1))
        .map(({ specialistId, username, price }) => ({ id: specialistId, name: username, price, isYou: false })),
    );
  });

  it('shows a closed specialist only to themselves', async () => {
    const own = await specialist({ isOpen: false, price: 12 });
    const { specialists } = await listFor(own);
    expect(specialists.filter(({ isYou }) => isYou)).toEqual([
      { id: own.specialistId, name: own.username, price: 12, isYou: true },
    ]);
  });

  it('comes a page at a time', async () => {
    const [viewer] = [await player(), await specialist(), await specialist()];
    const first = await listFor(viewer, '?limit=1');
    const second = await listFor(viewer, '?limit=1&page=2');
    expect(first.specialists).toHaveLength(1);
    expect(second.specialists).toHaveLength(1);
    expect(second.specialists[0].id).not.toBe(first.specialists[0].id);
    expect(second.pagination).toMatchObject({ page: 2, limit: 1 });
    expect(second.pagination.total).toBeGreaterThanOrEqual(2);
    expect((await viewer.get('/breeding-specialists?limit=101')).status).toBe(400);
    expect((await viewer.get('/breeding-specialists?page=0')).status).toBe(400);
  });

  it('is for signed-in players', async () => {
    expect((await request(app).get('/api/v1/breeding-specialists')).status).toBe(401);
  });
});

describe('an order', () => {
  it('moves the whole price to the specialist, saves one report and shows it at once', async () => {
    const { client, breeder, studOwner, her, him } = await office();
    const key = randomUUID();
    const res = await client.order(breeder, her, him, { key });

    expect(res.status).toBe(201);
    expect(res.body.data.report).toMatchObject({
      preparedBy: breeder.username,
      mare: { name: her.name, sex: 'Mare' },
      stallion: { name: him.name, sex: 'Stallion' },
      sharedAncestors: [],
      foalNote: null,
    });
    expect(await client.moneyNow()).toBe(920);
    expect(await breeder.moneyNow()).toBe(1080);
    expect(await studOwner.moneyNow()).toBe(1000);
    expect(await client.ledger()).toEqual([
      {
        type: 'debit',
        category: 'specialistReportPaid',
        amount: 80,
        description: 'Breeding Specialist report',
        metadata: { requestKey: key, counterpartyId: breeder.id },
        balanceAfter: 920,
      },
    ]);
    expect(await savedReports(her)).toEqual([
      {
        id: res.body.data.report.id,
        specialistId: breeder.specialistId,
        clientId: client.id,
        stallionId: him.id,
        snapshot: expect.objectContaining({ version: 1, specialistName: breeder.username }),
      },
    ]);
  });

  it('tells the specialist nothing: not in their coin row, their history or a notice', async () => {
    const { client, breeder, her, him } = await office();
    const key = randomUUID();
    expect((await client.order(breeder, her, him, { key })).status).toBe(201);

    expect(await breeder.ledger()).toEqual([
      {
        type: 'credit',
        category: 'specialistReportReceived',
        amount: 80,
        description: 'Breeding Specialist report',
        metadata: {},
        balanceAfter: 1080,
      },
    ]);
    const history = await breeder.get('/users/transactions');
    expect(history.status).toBe(200);
    const text = JSON.stringify(history.body);
    expect(text).toContain('Breeding Specialist report');
    for (const secret of [client.id, client.username, her.name, him.name, key]) {
      expect(text).not.toContain(secret);
    }
    expect(await prisma.notification.count({ where: { userId: breeder.id } })).toBe(0);
  });

  it.each([
    ['free', 0, false],
    ['their own, though they are closed to others', 80, true],
  ])('that is %s moves no coins and saves the report', async (_label, price, own) => {
    const breeder = await specialist({ price, isOpen: !own });
    const client = own ? breeder : await player();
    const [her, him] = [await mare(client), await stallion(client)];
    const res = await client.order(breeder, her, him);
    expect(res.status).toBe(201);
    expect(await savedReports(her)).toHaveLength(1);
    expect([await client.moneyNow(), await breeder.moneyNow()]).toEqual([1000, 1000]);
    expect([await client.ledger(), await breeder.ledger()]).toEqual([[], []]);
  });

  it('needs exactly the price and no more', async () => {
    const { client, breeder, her, him } = await office({ money: 80 });
    expect((await client.order(breeder, her, him)).status).toBe(201);
    expect(await client.moneyNow()).toBe(0);
  });

  it.each([
    ['a stallion at private stud', {}, { studStatus: studStatuses.private }],
    ['a mare in foal', { inFoalSinceDate: new Date() }, {}],
    ['a mare resting after a foal', { lastBredDate: gameCalendarDate(new Date(), 0) }, {}],
    ['a mare and a stallion in Bad health', badHealth, badHealth],
    ['the youngest and the oldest that breed', { age: 3 }, { age: 20 }],
  ])('may be on %s', async (_label, ofHer, ofHim) => {
    const [client, breeder, studOwner] = [await player(), await specialist(), await player()];
    const her = await mare(client, ofHer);
    const him = await stallion(studOwner, { ...atStud, ...ofHim });
    expect(answer(await client.order(breeder, her, him))).toMatchObject({ status: 201 });
  });

  it('breeds nothing: both horses stay as they were', async () => {
    const { client, breeder, her, him } = await office();
    const both = () => prisma.horse.findMany({ where: { id: { in: [her.id, him.id] } }, orderBy: { id: 'asc' } });
    const before = await both();
    expect((await client.order(breeder, her, him)).status).toBe(201);
    expect(await both()).toEqual(before);
    expect(await prisma.breedingRecord.count({ where: { damId: her.id } })).toBe(0);
  });
});

describe('the same press sent again', () => {
  it('is answered with the same report and charged once', async () => {
    const { client, breeder, her, him } = await office();
    const key = randomUUID();
    const first = await client.order(breeder, her, him, { key });
    const again = await client.order(breeder, her, him, { key });
    expect(again.status).toBe(first.status);
    expect(again.body).toEqual(first.body);
    expect(await client.moneyNow()).toBe(920);
    expect(await savedReports(her)).toHaveLength(1);
  });

  it.each([
    [
      'the price changed',
      ({ breeder }) => prisma.breedingSpecialist.update({ where: { id: breeder.specialistId }, data: { price: 900 } }),
    ],
    [
      'the specialist closed',
      ({ breeder }) =>
        prisma.breedingSpecialist.update({ where: { id: breeder.specialistId }, data: { isOpen: false } }),
    ],
    ['the specialist lost the job', ({ breeder }) => prisma.playerJob.delete({ where: { userId: breeder.id } })],
    [
      'the stallion left stud',
      ({ him }) => prisma.horse.update({ where: { id: him.id }, data: { studStatus: studStatuses.none } }),
    ],
    ['the coins are gone', ({ client }) => prisma.user.update({ where: { id: client.id }, data: { money: 0 } })],
  ])('still brings the paid report after %s', async (_label, change) => {
    const made = await office();
    const { client, breeder, her, him } = made;
    const key = randomUUID();
    const first = await client.order(breeder, her, him, { key });
    expect(first.status).toBe(201);
    await change(made);
    const before = await stateOf(made);
    const again = await client.order(breeder, her, him, { key });
    expect(again.body).toEqual(first.body);
    expect(await stateOf(made)).toEqual(before);
  });

  it("still brings the paid report after the specialist's account is gone", async () => {
    const { client, breeder, her, him } = await office();
    const key = randomUUID();
    const first = await client.order(breeder, her, him, { key });
    await prisma.userTransaction.deleteMany({ where: { userId: breeder.id } });
    await prisma.user.delete({ where: { id: breeder.id } });
    const again = await client.order(breeder, her, him, { key });
    expect(again.body).toEqual(first.body);
    expect(await client.moneyNow()).toBe(920);
  });

  it('shows nothing once the mare is sold', async () => {
    const { client, breeder, studOwner, her, him } = await office();
    const key = randomUUID();
    await client.order(breeder, her, him, { key });
    await prisma.horse.update({ where: { id: her.id }, data: { userId: studOwner.id } });
    const again = await client.order(breeder, her, him, { key });
    expect(answer(again)).toEqual(noMare);
    expect(again.body.data).toBeUndefined();
    expect(await client.moneyNow()).toBe(920);
  });

  it.each([['mare'], ['stallion'], ['specialist']])('for another %s is refused, uncharged', async what => {
    const made = await office();
    const { client, breeder, studOwner, her, him } = made;
    const key = randomUUID();
    await client.order(breeder, her, him, { key });
    const other = {
      mare: async () => [breeder, await mare(client), him],
      stallion: async () => [breeder, her, await stallion(studOwner, atStud)],
      specialist: async () => [await specialist(), her, him],
    }[what];
    const [toWhom, onHer, onHim] = await other();
    const before = await stateOf(made);
    expect(answer(await client.order(toWhom, onHer, onHim, { key }))).toEqual({
      status: 409,
      code: 'requestKeyUsed',
      message: 'Reload the page and try again.',
    });
    expect(await stateOf(made)).toEqual(before);
    expect(await savedReports(onHer)).toHaveLength(what === 'mare' ? 0 : 1);
  });

  it('with a new key is a new order, and one key serves two players', async () => {
    const { client, breeder, her, him } = await office();
    const key = randomUUID();
    const ids = [];
    for (const press of [{ key }, {}]) {
      ids.push((await client.order(breeder, her, him, press)).body.data.report.id);
    }
    const other = await player();
    const theirs = await mare(other);
    ids.push((await other.order(breeder, theirs, him, { key })).body.data.report.id);
    expect(new Set(ids).size).toBe(3);
    expect(await client.moneyNow()).toBe(840);
    expect(await other.moneyNow()).toBe(920);
    expect(await breeder.moneyNow()).toBe(1240);
  });
});

describe('an order that is refused costs nothing and writes nothing', () => {
  /** Run the order `press` makes of an office and hold everything against what it was. */
  async function refusal(press, options) {
    const made = await office(options);
    let before;
    const send = async (...order) => {
      before = await stateOf(made);
      return made.client.order(...order);
    };
    const res = await press({ ...made, send });
    expect(await stateOf(made)).toEqual(before);
    return answer(res);
  }

  it("on a mare who is not the player's, or not there", async () => {
    const theirs = async ({ send, breeder, studOwner, him }) => send(breeder, await mare(studOwner), him);
    expect(await refusal(theirs)).toEqual(noMare);
    expect(await refusal(({ send, breeder, him }) => send(breeder, { id: 2147483647 }, him))).toEqual(noMare);
  });

  it("on a stallion who is another player's and not at stud, or nobody's, or not there", async () => {
    const other =
      extra =>
      async ({ send, breeder, studOwner, her }) =>
        send(breeder, her, await stallion(extra.owner === null ? null : studOwner, extra.horse));
    expect(await refusal(other({ horse: { studStatus: studStatuses.none } }))).toEqual(noStallion);
    expect(await refusal(other({ owner: null, horse: atStud }))).toEqual(noStallion);
    expect(await refusal(({ send, breeder, her }) => send(breeder, her, { id: 2147483647 }))).toEqual(noStallion);
  });

  it.each([
    ['too young', { age: 2 }, {}, /too young/],
    ['past breeding', {}, { age: 21 }, /retired/],
  ])('on a horse %s', async (_label, ofHer, ofHim, words) => {
    const said = await refusal(async ({ send, client, breeder }) =>
      send(breeder, await mare(client, ofHer), await stallion(client, ofHim)),
    );
    expect(said).toMatchObject({ status: 400, message: expect.stringMatching(words) });
  });

  it('on two breeds, two mares, or one horse twice', async () => {
    const breeds = await refusal(async ({ send, client, breeder, her }) =>
      send(breeder, her, await stallion(client, { breedId: (await rows.breed()).id })),
    );
    expect(breeds).toMatchObject({ status: 400, message: expect.stringMatching(/not the same breed/) });
    const mares = await refusal(async ({ send, client, breeder, her }) => send(breeder, her, await mare(client)));
    expect(mares).toMatchObject({ status: 400, message: expect.stringMatching(/must be a Stallion/) });
    expect(await refusal(({ send, breeder, her }) => send(breeder, her, her))).toMatchObject({
      status: 400,
      message: 'Choose two different horses to compare.',
    });
  });

  it.each([
    ['less', 79],
    ['more', 81],
    ['free', 0],
    ['text', '80'],
    ['nothing', undefined],
  ])('when the button showed another price: %s', async (_label, shown) => {
    const made = await office();
    const { client, breeder, her, him } = made;
    const before = await stateOf(made);
    const res = await client.post(
      `/breeding-specialists/${breeder.specialistId}/reports`,
      { mareId: her.id, stallionId: him.id, price: shown },
      { 'Idempotency-Key': randomUUID() },
    );
    expect(res.status).toBe(409);
    expect(res.body.data).toEqual({ code: 'priceChanged', currentPrice: 80 });
    expect(await stateOf(made)).toEqual(before);
  });

  it('when the player has too few EQ', async () => {
    expect(await refusal(({ send, breeder, her, him }) => send(breeder, her, him), { money: 79 })).toEqual({
      status: 400,
      code: 'insufficientFunds',
      message: 'Not enough EQ for that.',
    });
  });

  it.each([
    ['closed', { isOpen: false }],
    ['without the job', { job: null }],
    ['in another job', { job: 'herbalist' }],
    ['without Premium', { premium: null }],
    ['past the end of Premium', { premium: lapsedPremium }],
  ])('by a specialist who is %s, all in the same words', async (_label, options) => {
    const said = await refusal(async ({ send, her, him }) => send(await specialist(options), her, him));
    expect(said).toEqual(closed);
  });

  it('by a specialist who is not there, or who is themselves and no longer Premium', async () => {
    const nobody = { specialistId: 2147483647, price: 0 };
    expect(await refusal(({ send, her, him }) => send(nobody, her, him))).toEqual(closed);
    const own = await specialist({ premium: lapsedPremium });
    expect(answer(await own.order(own, await mare(own), await stallion(own)))).toEqual(closed);
  });

  it.each([
    ['no key', null, 428],
    ['an empty key', '', 428],
    ['a blank key', '   ', 428],
    ['a key of 101 characters', 'k'.repeat(101), 428],
  ])('with %s', async (_label, key, status) => {
    expect(await refusal(({ send, breeder, her, him }) => send(breeder, her, him, { key }))).toEqual({
      status,
      code: undefined,
      message: 'Reload the page and try again.',
    });
  });

  it('with a key of 100 characters it is taken', async () => {
    const { client, breeder, her, him } = await office();
    expect((await client.order(breeder, her, him, { key: 'k'.repeat(100) })).status).toBe(201);
  });

  it.each([
    ['a mare that is text', { mareId: 'mare' }],
    ['a mare past the largest id', { mareId: 2147483648 }],
    ['a list of mares', { mareId: [1, 2] }],
    ['a list of one mare', { mareId: [1] }],
    ['a stallion that is an object', { stallionId: { gt: 0 } }],
    ['no stallion', { stallionId: undefined }],
  ])('for %s', async (_label, wrong) => {
    const made = await office();
    const before = await stateOf(made);
    const res = await made.client.post(
      `/breeding-specialists/${made.breeder.specialistId}/reports`,
      { mareId: made.her.id, stallionId: made.him.id, price: 80, ...wrong },
      { 'Idempotency-Key': randomUUID() },
    );
    expect(res.status).toBe(400);
    expect(await stateOf(made)).toEqual(before);
  });
});

describe('a player and a specialist with a block between them', () => {
  const wall = (blocker, blocked, kind = 'block') =>
    prisma.playerBlock.create({ data: { blockerId: blocker.id, blockedId: blocked.id, kind } });
  const refused = {
    status: 403,
    code: 'notTakingYourRequests',
    message: "This player isn't taking your requests.",
  };

  it.each([
    ['the specialist blocked the player', true],
    ['the player blocked the specialist', false],
  ])('%s: refused in the same words, nothing charged', async (_label, theirs) => {
    const made = await office();
    const { client, breeder, her, him } = made;
    await (theirs ? wall(breeder, client) : wall(client, breeder));
    const before = await stateOf(made);
    expect(answer(await client.order(breeder, her, him))).toEqual(refused);
    expect(await stateOf(made)).toEqual(before);
  });

  it('a mute refuses nothing', async () => {
    const { client, breeder, her, him } = await office();
    await wall(breeder, client, 'mute');
    expect((await client.order(breeder, her, him)).status).toBe(201);
  });

  it.each([['client'], ['breeder']])('an old block refuses nothing once the %s is staff', async who => {
    const made = await office();
    const { client, breeder, her, him } = made;
    await wall(breeder, client);
    await prisma.user.update({ where: { id: made[who].id }, data: { role: 'moderator' } });
    expect((await client.order(breeder, her, him)).status).toBe(201);
  });
});
