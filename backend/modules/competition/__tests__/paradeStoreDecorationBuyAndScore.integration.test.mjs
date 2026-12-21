/**
 * paradeStoreDecorationBuyAndScore.integration.test.mjs (Equoria-6y89o)
 *
 * The five store decorations are on sale and score in Parades (orchestrator
 * decision 2026-12-21 under owner rulings Q-DESK-486: up to four items, no cap;
 * Q-DESK-519: store-bought 2.5 each). Before this, they were sold marked Coming
 * soon and scored nothing while Parades did not score (Equoria-dqnz1).
 *
 * One player buys a Show Ribbon from the Tack Shop, puts it on a horse from the
 * inventory, and the nightly executor settles a Parade: the stored score inputs
 * show the open launch gate and 2.5 points, exactly 2.5 above an identical horse
 * that wears nothing. A ribbon bought while it was Coming soon (stored with
 * `comingSoon: true`) no longer reads Coming soon in the inventory.
 *
 * Real DB, real routes via supertest + CSRF, real executor; TestFixture- rows,
 * id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { careForHealth } from '../../../__tests__/helpers/healthFixture.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const origin = 'http://localhost:3000';
const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
const today = gameDayIndex(new Date());
const noonOf = dayIndex => new Date(startOfGameDayIndex(dayIndex).getTime() + 12 * 60 * 60 * 1000);
const regions72 = Object.fromEntries(
  ['head', 'neck', 'shoulders', 'back', 'legs', 'hooves', 'topline', 'hindquarters'].map(r => [r, 72]),
);
const gaits = { walk: 70, trot: 69, canter: 70, gallop: 69, gaiting: null };
const startMoney = 2000;

let owner;
let token;
const horseIds = [];
const showIds = [];
const horses = {};

async function post(path, body) {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const get = path => request(app).get(path).set('Origin', origin).set('Authorization', `Bearer ${token}`);

const readUser = () => prisma.user.findUnique({ where: { id: owner.id }, select: { money: true, settings: true } });

async function makeHorse(label) {
  horses[label] = await createTestHorse(
    prisma,
    {
      name: `TestFixture-6y89o-${label}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: owner.id,
      ...careForHealth('Very Good'),
      lastFedDate: new Date(),
      temperament: 'Calm',
      bondScore: 60,
      conformationScores: regions72,
      gaitScores: gaits,
    },
    horseIds,
  );
}

beforeAll(async () => {
  // Callbacks run in registration order.
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'competitionResult');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'showEntry');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: owner.id } }), 'userTransaction');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: owner.id } }), 'user');
  const tag = uid();
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-6y89o-${tag}@test.local`,
      username: `tf6y89o${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Ribbon',
      money: startMoney,
    },
  });
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  await makeHorse('decorated');
  await makeHorse('plain');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('a store decoration is on sale and scores 2.5 in a Parade (Q-DESK-486/519)', () => {
  it('the Tack Shop lists the five store decorations without Coming soon', async () => {
    const res = await get('/api/v1/tack-shop/inventory');
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.data.items.map(item => [item.id, item]));
    for (const id of ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'glitter-spray', 'floral-browband']) {
      expect(byId[id]).toBeDefined();
      expect(byId[id].comingSoon).toBeUndefined();
    }
  });

  it('buying a Show Ribbon charges its price and puts it in the inventory, not Coming soon', async () => {
    const res = await post('/api/v1/tack-shop/purchase', { itemId: 'show-ribbon' });
    expect(res.status).toBe(200);
    const after = await readUser();
    // Tack is 500 coins (owner ruling 2026-10-26, shops are just shops).
    expect(res.body.data.cost).toBe(500);
    expect(res.body.data.remainingMoney).toBe(startMoney - 500);
    expect(after.money).toBe(startMoney - 500);
    const records = after.settings.inventory.filter(r => r.itemId === 'show-ribbon');
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ category: 'decorative', equippedToHorseId: null });
    expect(records[0].comingSoon).toBeUndefined();
  });

  it('the ribbon goes on the horse from the inventory', async () => {
    const ribbon = (await readUser()).settings.inventory.find(r => r.itemId === 'show-ribbon');
    const res = await post('/api/v1/inventory/equip', { inventoryItemId: ribbon.id, horseId: horses.decorated.id });
    expect(res.status).toBe(200);
    const row = await prisma.horse.findUnique({ where: { id: horses.decorated.id }, select: { tack: true } });
    expect(row.tack.decorations).toEqual(['show-ribbon']);
  });

  it('a settled Parade records the open gate and adds exactly 2.5 over an identical horse wearing nothing', async () => {
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-6y89o-parade-${uid()}`,
        discipline: 'Dressage',
        showType: 'parade',
        entryFee: 0,
        levelMin: 0,
        levelMax: 999,
        prize: 0,
        runDate: noonOf(today - 1),
        status: 'open',
        openDate: noonOf(today - 8),
        closeDate: noonOf(today - 1),
        createdByUserId: owner.id,
      },
    });
    showIds.push(show.id);
    await prisma.showEntry.createMany({
      data: [horses.decorated, horses.plain].map(h => ({
        showId: show.id,
        horseId: h.id,
        userId: owner.id,
        feePaid: 0,
      })),
    });
    await executeClosedShows({ body: { showIds: [show.id] } }, null, {
      scoreRng: () => 0,
      statGainRng: () => 0.999,
    });
    const rows = await prisma.competitionResult.findMany({
      where: { showId: show.id },
      select: { horseId: true, scoreInputs: true },
    });
    const byHorse = new Map(rows.map(r => [r.horseId, r.scoreInputs]));
    const decorated = byHorse.get(horses.decorated.id);
    const plain = byHorse.get(horses.plain.id);
    expect(decorated.decorations).toEqual({ gateOpen: true, worn: ['show-ribbon'], points: 2.5 });
    expect(plain.decorations).toEqual({ gateOpen: true, worn: [], points: 0 });
    expect(decorated.base - plain.base).toBeCloseTo(2.5, 10);
  }, 60000);

  it('a ribbon stored while it was Coming soon no longer reads Coming soon in the inventory', async () => {
    const { settings } = await readUser();
    const stale = {
      id: 'stale-show-ribbon',
      itemId: 'show-ribbon',
      category: 'decorative',
      name: 'Show Ribbon',
      comingSoon: true,
      quantity: 1,
      equippedToHorseId: null,
      equippedToHorseName: null,
    };
    await prisma.user.update({
      where: { id: owner.id },
      data: { settings: { ...settings, inventory: [...settings.inventory, stale] } },
    });
    const res = await get('/api/v1/inventory');
    expect(res.status).toBe(200);
    const listed = res.body.data.items.find(item => item.id === 'stale-show-ribbon');
    expect(listed).toMatchObject({ itemId: 'show-ribbon', name: 'Show Ribbon' });
    expect(listed.comingSoon).toBeUndefined();
  });
});
