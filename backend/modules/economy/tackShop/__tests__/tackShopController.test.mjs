/**
 * tackShopController integration tests (Equoria-rr7 coverage sprint).
 *
 * Covers: getTackInventory, purchaseTackItem, unequipDecoration.
 * Routes live under authRouter at /api/v1/tack-shop (the unversioned /api/*
 * mount was removed in Equoria-4bs3s).
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
// merged from legacy backend/tests, Equoria-wvuin — pure catalog + bonus + controller-direct
import { tackInventory, purchaseTackItem, unequipDecoration } from '../controllers/tackShopController.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';

const cleanup = createCleanupTracker();

let user;
let token;
let horse;

beforeAll(async () => {
  // Scoped, fail-loud cleanup (Equoria-9jv9c).
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tack-${randomBytes(4).toString('hex')}-${randomBytes(4).toString('hex')}@test.com`,
      username: `tack${randomBytes(4).toString('hex')}${randomBytes(4).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'Tack',
      lastName: 'Tester',
      money: 50000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-TackHorse-${Date.now()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-01-01'),
      age: 6,
      userId: user.id,
    }),
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

// ─── GET /api/tack-shop/inventory ─────────────────────────────────────────────

describe('GET /api/tack-shop/inventory', () => {
  it('returns 200 with items and categories', async () => {
    const res = await request(app)
      .get('/api/v1/tack-shop/inventory')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('items');
    expect(res.body.data).toHaveProperty('categories');
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/v1/tack-shop/inventory').set('Origin', ORIGIN);

    expect(res.status).toBe(401);
  });
});

// ─── POST /api/tack-shop/purchase ─────────────────────────────────────────────

describe('POST /api/tack-shop/purchase', () => {
  // Owner ruling 2026-10-26 (q78, Equoria-dslww). Old contract: horseId was
  // required (400 without it) and the item went onto that horse. New: the Tack
  // Shop buys into the inventory and no horse is involved, so a purchase needs
  // only an itemId (an unknown one is a 404).
  it('accepts a purchase without a horseId (validation passes, unknown item is 404)', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/purchase')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ itemId: 'some-item' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 when itemId is missing', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/purchase')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 for an unknown itemId', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/purchase')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ itemId: 'nonexistent-tack-xyz-99999' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('purchasing a known item answers 200 or 400 (funds)', async () => {
    // Get the first available item from inventory
    const inventoryRes = await request(app)
      .get('/api/v1/tack-shop/inventory')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`);

    const firstItem = inventoryRes.body.data?.items?.[0];
    if (!firstItem) {
      return; // No items in the shop — skip
    }

    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/purchase')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ itemId: firstItem.id });

    // 200 success or 400 (insufficient funds)
    expect([200, 400]).toContain(res.status);
    expect(res.body.success !== undefined).toBe(true);
  });

  it('returns 401 without auth', async () => {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/tack-shop/purchase')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, itemId: 'some-item' });

    expect(res.status).toBe(401);
  });
});

// ─── POST /api/tack-shop/unequip-decoration ──────────────────────────────────

describe('POST /api/tack-shop/unequip-decoration', () => {
  it('returns 400 when horseId is missing', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/unequip-decoration')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ itemId: 'some-item' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('returns 404 for a horse not owned by user', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/unequip-decoration')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: 999999999, itemId: 'some-item' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('returns 401 without auth', async () => {
    const csrf = await fetchCsrf(app);
    const res = await request(app)
      .post('/api/v1/tack-shop/unequip-decoration')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, itemId: 'some-item' });

    expect(res.status).toBe(401);
  });
});

// ─── merged from legacy backend/tests, Equoria-wvuin ──────────────────────────
// Pure tackInventory decorative-item invariants and controller-direct decorative purchase/unequip
// behaviors (decorations-array append/dedup, ledger-sync, unequip) — none
// covered by the HTTP shells above.
describe('tackInventory — decorative items (merged from legacy backend/tests, Equoria-wvuin)', () => {
  const decorativeItems = tackInventory.filter(i => i.category === 'decorative');

  it('includes at least 5 decorative items with the required core IDs', () => {
    expect(decorativeItems.length).toBeGreaterThanOrEqual(5);
    const ids = decorativeItems.map(i => i.id);
    ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'glitter-spray', 'floral-browband'].forEach(id => {
      expect(ids).toContain(id);
    });
  });

  // Old contract: each decoration carried a presenceBonus 1–10. Owner q32/q23
  // (2026-10-23, Equoria-dqnz1): keep the items, strip what they claim to do;
  // every decoration marked comingSoon while parades did not score. New
  // (Equoria-6y89o, Q-DESK-486/519, orchestrator 2026-12-21): Parades score, so
  // the five store decorations are on sale (no comingSoon flag); the
  // monthly-theme item keeps the flag. Still no effect label: their 2.5 lives
  // in the Parade scorer.
  const storeDecorationIds = ['show-ribbon', 'braided-mane-wrap', 'parade-blanket', 'glitter-spray', 'floral-browband'];

  it('every decorative item is cosmetic with no bonus, presenceBonus or numericBonus; the five store decorations are on sale, the theme item Coming soon (Equoria-lsudd, Equoria-6y89o)', () => {
    for (const item of decorativeItems) {
      expect(item.isCosmetic).toBe(true);
      expect(item.comingSoon).toBe(storeDecorationIds.includes(item.id) ? undefined : true);
      expect(item).not.toHaveProperty('numericBonus');
      expect(item).not.toHaveProperty('presenceBonus');
      expect(item).not.toHaveProperty('bonus');
    }
  });

  // Owner ruling q359 (2026-11-17). Old contract: Snowflake Parade Tack was a
  // 'seasonalTag: winter' item sold in the shop under a Seasonal heading. New:
  // it is a monthly-theme item, kept in the catalogue but not sold in the shop.
  it('keeps snowflake-parade-tack as a monthly-theme item with no season wording', () => {
    const item = decorativeItems.find(i => i.id === 'snowflake-parade-tack');
    expect(item).toBeDefined();
    expect(item.monthlyThemeItem).toBe(true);
    expect(item).not.toHaveProperty('seasonalTag');
    expect(item.description).not.toMatch(/frost|season/i);
    expect(decorativeItems.filter(i => i.monthlyThemeItem).map(i => i.id)).toEqual(['snowflake-parade-tack']);
  });

  it('glitter-spray is used once on one horse and lasts a week (Q-DESK-486)', () => {
    const item = decorativeItems.find(i => i.id === 'glitter-spray');
    expect(item.limitedUse).toBe(1);
    expect(item.description).toMatch(/one horse/i);
    expect(item.description).toMatch(/a week/i);
    expect(item.description).not.toMatch(/applications/i);
  });
});

// Catalogue shape (merged from the marketplace tack catalogue unit suites, Equoria-k1vly).
describe('tackInventory — catalogue shape', () => {
  it('is an array of at least 10 items, each with a non-empty string id', () => {
    expect(Array.isArray(tackInventory)).toBe(true);
    expect(tackInventory.length).toBeGreaterThanOrEqual(10);
    for (const item of tackInventory) {
      expect(typeof item.id).toBe('string');
      expect(item.id.length).toBeGreaterThan(0);
    }
  });

  it('gives every non-legacy item a category, and every category is a non-empty string', () => {
    for (const item of tackInventory) {
      if (!item.isLegacyAlias) {
        expect(typeof item.category).toBe('string');
      }
      if (item.category !== undefined) {
        expect(typeof item.category).toBe('string');
        expect(item.category.length).toBeGreaterThan(0);
      }
    }
  });

  it('includes at least one saddle, one bridle and one decorative item', () => {
    expect(tackInventory.some(i => i.category === 'saddle' && !i.isLegacyAlias)).toBe(true);
    expect(tackInventory.some(i => i.category === 'bridle')).toBe(true);
    expect(tackInventory.some(i => i.category === 'decorative')).toBe(true);
  });

  // numericBonus retired (Equoria-lsudd, owner decision A, 2026-10-23): the item in the slot decides the tack points.
  it('no item carries a numericBonus', () => {
    for (const item of tackInventory) {
      expect(item).not.toHaveProperty('numericBonus');
    }
  });

  it('keeps the known saddle, bridle and decoration ids', () => {
    const ids = new Set(tackInventory.map(i => i.id));
    ['dressage-saddle', 'all-purpose-saddle', 'all-purpose-bridle', 'show-ribbon'].forEach(id => {
      expect(ids.has(id)).toBe(true);
    });
  });
});

describe('purchaseTackItem / unequipDecoration — controller-direct decorative behavior (merged from legacy backend/tests, Equoria-wvuin)', () => {
  const makeReq = (overrides = {}) => ({ user: { id: user.id }, body: {}, params: {}, ...overrides });
  const makeRes = () => {
    const res = { _status: null, _body: null };
    res.status = code => {
      res._status = code;
      return res;
    };
    res.json = body => {
      res._body = body;
      return res;
    };
    return res;
  };

  const inventoryRecords = async itemId => {
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { settings: true } });
    return (row.settings?.inventory ?? []).filter(r => r.itemId === itemId);
  };

  // Owner ruling 2026-10-26 (q78, Equoria-dslww). Old contract: a purchase
  // appended the decoration to a horse's tack.decorations[] (deduplicated). New:
  // it adds an unequipped record to the inventory; equipping is separate.
  it('adds a purchased decorative item to the inventory, unequipped, and touches no horse', async () => {
    await prisma.horse.update({ where: { id: horse.id }, data: { tack: {} } });
    await prisma.user.update({ where: { id: user.id }, data: { money: 50000, settings: {} } });
    const res = makeRes();
    await purchaseTackItem(makeReq({ body: { itemId: 'show-ribbon' } }), res);
    expect(res._status).toBe(200);
    expect(res._body.success).toBe(true);
    const records = await inventoryRecords('show-ribbon');
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ category: 'decorative', equippedToHorseId: null, quantity: 1 });
    const h = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(h.tack).toEqual({});
  });

  it('keeps a second purchase of the same decoration as its own record', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { money: 50000, settings: {} } });
    await purchaseTackItem(makeReq({ body: { itemId: 'floral-browband' } }), makeRes());
    await purchaseTackItem(makeReq({ body: { itemId: 'show-ribbon' } }), makeRes());
    await purchaseTackItem(makeReq({ body: { itemId: 'show-ribbon' } }), makeRes());
    const ribbons = await inventoryRecords('show-ribbon');
    expect(ribbons).toHaveLength(2);
    expect(new Set(ribbons.map(r => r.id)).size).toBe(2);
    expect(await inventoryRecords('floral-browband')).toHaveLength(1);
  });

  it('writes the tackPurchase ledger transaction synchronously before resolving', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { money: 50000 } });
    const before = await prisma.userTransaction.count({ where: { userId: user.id, category: 'tackPurchase' } });
    const res = makeRes();
    await purchaseTackItem(makeReq({ body: { itemId: 'show-ribbon' } }), res);
    expect(res._status).toBe(200);
    const after = await prisma.userTransaction.count({ where: { userId: user.id, category: 'tackPurchase' } });
    expect(after).toBe(before + 1);
    const row = await prisma.userTransaction.findFirst({
      where: { userId: user.id, category: 'tackPurchase' },
      orderBy: { createdAt: 'desc' },
    });
    expect(row.type).toBe('debit');
    // Owner ruling 2026-10-26: every tack item costs 500 (old contract: 120).
    expect(row.amount).toBe(500);
    await prisma.userTransaction.deleteMany({ where: { userId: user.id, category: 'tackPurchase' } });
  });

  it('returns 400 on insufficient funds', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { money: 50 } });
    const res = makeRes();
    await purchaseTackItem(makeReq({ body: { itemId: 'show-ribbon' } }), res);
    expect(res._status).toBe(400);
    expect(res._body.message).toMatch(/Insufficient funds/);
    await prisma.user.update({ where: { id: user.id }, data: { money: 50000 } });
  });

  it('unequipDecoration removes an item ID from tack.decorations[]', async () => {
    await prisma.horse.update({
      where: { id: horse.id },
      data: { tack: { decorations: ['show-ribbon', 'floral-browband'] } },
    });
    const res = makeRes();
    await unequipDecoration(makeReq({ body: { horseId: horse.id, itemId: 'show-ribbon' } }), res);
    expect(res._status).toBe(200);
    expect(res._body.data.removedItemId).toBe('show-ribbon');
    const h = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(h.tack.decorations).toEqual(['floral-browband']);
  });

  it('unequipDecoration returns 400 when the decoration is not equipped', async () => {
    await prisma.horse.update({ where: { id: horse.id }, data: { tack: { decorations: ['parade-blanket'] } } });
    const res = makeRes();
    await unequipDecoration(makeReq({ body: { horseId: horse.id, itemId: 'show-ribbon' } }), res);
    expect(res._status).toBe(400);
    expect(res._body.message).toMatch(/not equipped/i);
  });

  it('unequipDecoration returns 404 for a horse not found / not owned', async () => {
    const res = makeRes();
    await unequipDecoration(makeReq({ body: { horseId: 999999999, itemId: 'show-ribbon' } }), res);
    expect(res._status).toBe(404);
    expect(res._body.message).toMatch(/Horse not found/i);
  });
});
