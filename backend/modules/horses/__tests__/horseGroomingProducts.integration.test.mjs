/**
 * What the owner of a horse can use on it (Equoria-crjaj.1, owner rulings Q-DESK-975 A and
 * Q-DESK-1135 A).
 * GET /api/v1/horses/:id/grooming-products
 *
 * The products are not on sale yet, so each test puts them in the inventory itself.
 * Real database, real HTTP with sign-in.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate, gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-crjaj1';
const uniq = () => randomBytes(6).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;

const today = () => gameDayIndex(new Date());
/** The Eastern date `days` after today. */
const dateIn = days => gameDateKey(startOfGameDayIndex(today() + days));
/** The instant at `hour` Eastern-ish of the game day `days` after today. */
const instantIn = (days, hour) => new Date(startOfGameDayIndex(today() + days).getTime() + (hour * dayMs) / 24);

const plainBay = {
  colorName: 'Bay',
  shade: 'Standard',
  faceMarking: 'none',
  legMarkings: { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' },
};

describe('the grooming products a horse owner can use (Equoria-crjaj.1)', () => {
  const cleanup = createCleanupTracker();
  let players;
  let owner;
  let horse;

  async function makePlayer(label) {
    const tag = uniq();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${label}-${tag}`.slice(0, 30),
        email: `${fixturePrefix}-${label}-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Grooming',
        lastName: 'Player',
        settings: {},
      },
    });
    players.push(user.id);
    return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  const makeHorse = async (userId, data = {}) =>
    prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix} ${uniq()}`,
        sex: 'Mare',
        dateOfBirth: gameCalendarDate(new Date(), -6 * 7),
        age: 6,
        userId,
        healthStatus: 'Excellent',
        phenotype: plainBay,
        ...data,
      }),
    });

  async function makeShow({ showType = 'conformation', status = 'open', closeDate }) {
    return prisma.show.create({
      data: {
        name: `${fixturePrefix} ${uniq()}`,
        discipline: showType === 'conformation' ? 'Conformation' : 'Dressage',
        levelMin: 0,
        levelMax: 999,
        entryFee: 0,
        prize: 0,
        runDate: closeDate,
        closeDate,
        showType,
        status,
      },
    });
  }
  const enter = async (entered, options) => {
    const show = await makeShow(options);
    await prisma.showEntry.create({
      data: { showId: show.id, horseId: entered.id, userId: entered.userId, feePaid: 0 },
    });
  };

  const read = (player = owner, horseId = horse.id) =>
    request(app)
      .get(`/api/v1/horses/${horseId}/grooming-products`)
      .set('Authorization', `Bearer ${player.token}`)
      .set('Origin', origin);
  const setInventory = inventory => prisma.user.update({ where: { id: owner.id }, data: { settings: { inventory } } });
  const record = (itemId, id, quantity = 1) => ({
    id,
    itemId,
    category: 'grooming',
    name: itemId,
    quantity,
    equippedToHorseId: null,
  });
  const whitenerRefusal = async () => (await read()).body.data.products.find(p => p.itemId === 'whitener').refusal;

  beforeEach(async () => {
    players = [];
    const mine = field => ({ where: { [field]: { in: players } } });
    cleanup.add(() => prisma.show.deleteMany({ where: { name: { startsWith: fixturePrefix } } }), 'shows');
    cleanup.add(() => prisma.horse.deleteMany(mine('userId')), 'horses');
    cleanup.add(() => prisma.user.deleteMany(mine('id')), 'users');
    owner = await makePlayer('own');
    horse = await makeHorse(owner.id);
  }, 60000);

  afterEach(() => cleanup.run(), 30000);

  it('lists all four, with nothing held and nothing used', async () => {
    const res = await read();
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body.data).toEqual({
      lastDayIfUsedToday: dateIn(6),
      products: [
        ['coat-oil', 'Coat Oil', 'Coat: gleaming'],
        ['mane-tail-conditioner', 'Mane and Tail Conditioner', 'Mane and tail: silky'],
        ['braiding-bands', 'Braiding Bands', 'Mane: braided'],
        ['whitener', 'Whitener', 'Markings: bright white'],
      ].map(([itemId, name, line]) => ({
        itemId,
        name,
        line,
        count: 0,
        inventoryItemId: null,
        lastDay: null,
        refusal:
          itemId === 'whitener' ? `Whitener brightens white you can see on a horse, and ${horse.name} has none.` : null,
      })),
      showsJudgedOn: [],
    });
  });

  it('counts a product held as two records, and names the first that can be used', async () => {
    await setInventory([record('coat-oil', 'inv-empty', 0), record('coat-oil', 'inv-a'), record('coat-oil', 'inv-b')]);
    const [coatOil] = (await read()).body.data.products;
    expect(coatOil).toMatchObject({ count: 2, inventoryItemId: 'inv-a', refusal: null });
  });

  it('counts every unit of a pile, not the records', async () => {
    await setInventory([record('coat-oil', 'inv-pile', 3), record('coat-oil', 'inv-one')]);
    const [coatOil] = (await read()).body.data.products;
    expect(coatOil).toMatchObject({ count: 4, inventoryItemId: 'inv-pile', refusal: null });
  });

  it('gives an active product its last day and its refusal', async () => {
    await prisma.horse.update({
      where: { id: horse.id },
      data: { tack: { groomingProducts: { coatOil: { usedAt: new Date().toISOString() } } } },
    });
    const [coatOil, conditioner] = (await read()).body.data.products;
    expect(coatOil.lastDay).toBe(dateIn(6));
    expect(coatOil.refusal).toContain(`Coat Oil is still working on ${horse.name}.`);
    expect(conditioner).toMatchObject({ lastDay: null, refusal: null });
  });

  it('says the same of Whitener on a plain bay and on a horse that only carries a pattern', async () => {
    const plain = await whitenerRefusal();
    await prisma.horse.update({
      where: { id: horse.id },
      data: {
        phenotype: { ...plainBay, hasFrameOvero: true },
        colorGenotype: { O_FrameOvero: 'O/n' },
      },
    });
    expect(plain).toBe(`Whitener brightens white you can see on a horse, and ${horse.name} has none.`);
    expect(await whitenerRefusal()).toBe(plain);
  });

  it('lets Whitener be used on a white pattern that shows', async () => {
    await prisma.horse.update({
      where: { id: horse.id },
      data: {
        phenotype: { ...plainBay, hasTobiano: true },
        colorGenotype: { TO_Tobiano: 'TO/to' },
      },
    });
    expect(await whitenerRefusal()).toBeNull();
  });

  it('lets Whitener be used on a horse whose color is a white pattern', async () => {
    await prisma.horse.update({
      where: { id: horse.id },
      data: { phenotype: { ...plainBay, colorName: 'Blanket' } },
    });
    expect(await whitenerRefusal()).toBeNull();
  });

  it("lists the judging days of this horse's open Conformation Shows, each once, in order", async () => {
    // Closed after the nightly run hour: judged the next day.
    await enter(horse, { closeDate: instantIn(9, 23.5) });
    await enter(horse, { closeDate: instantIn(3, 0.25) });
    await enter(horse, { closeDate: instantIn(3, 0.5) });
    await enter(horse, { showType: 'ridden', closeDate: instantIn(4, 0.25) });
    await enter(horse, { status: 'completed', closeDate: instantIn(5, 0.25) });
    const other = await makeHorse(owner.id);
    await enter(other, { closeDate: instantIn(6, 0.25) });

    expect((await read()).body.data.showsJudgedOn).toEqual([dateIn(3), dateIn(10)]);
  });

  it("answers 404 for another player's horse and for a missing one", async () => {
    const other = await makePlayer('oth');
    expect((await read(other)).status).toBe(404);
    expect((await read(owner, 2147483647)).status).toBe(404);
  });
});
