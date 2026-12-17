/**
 * decorationRemovalAuthoredName.integration.test.mjs (Equoria-g5mya)
 *
 * Taking a decoration off a horse that has no inventory record for it derives
 * one, and the Inventory page shows its name. That record used to be named with
 * the raw item id whenever the id was not a shop catalogue item. Players never
 * see a code name (owner ruling 2026-10-23): the record carries the authored
 * name (the one the horse page Tack tab shows), or "Unnamed decorative" for an
 * id the game no longer knows.
 *
 * What is returned does not change: one record, off the horse, the decoration
 * gone from the horse.
 *
 * Real DB, real HTTP + CSRF, real tack-shop endpoint, scoped fixtures.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { authoredTackName } from '../../index.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { seedLegacyShopTack } from '../../../../__tests__/helpers/tackShopBuy.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-g5mya-decoration';
const uniq = () => randomBytes(6).toString('hex');

describe('a decoration taken off a horse is returned under its authored name (Equoria-g5mya)', () => {
  const cleanup = createCleanupTracker();
  let owner;
  let token;
  let horse;

  beforeEach(async () => {
    const tag = uniq();
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse?.id ?? -1 } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: owner?.id ?? 'none' } }), 'user');
    owner = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${tag}`,
        email: `${fixturePrefix}-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Decoration',
        lastName: 'Removal',
        money: 0,
        settings: {},
      },
    });
    token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${tag}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: owner.id,
        healthStatus: 'Excellent',
      }),
    });
  }, 60000);

  afterEach(() => cleanup.run(), 30000);

  async function takeOff(itemId) {
    await seedLegacyShopTack(horse.id, { id: itemId, category: 'decorative' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/tack-shop/unequip-decoration')
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, itemId });
    expect(res.status).toBe(200);

    const user = await prisma.user.findUnique({ where: { id: owner.id }, select: { settings: true } });
    const inventory = Array.isArray(user?.settings?.inventory) ? user.settings.inventory : [];
    const after = await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } });
    expect(after.tack.decorations ?? []).not.toContain(itemId);
    expect(inventory).toHaveLength(1);
    return inventory[0];
  }

  it('a catalogue decoration keeps its catalogue name', async () => {
    const record = await takeOff('floral-browband');
    expect(record).toMatchObject({
      id: `${horse.id}-floral-browband`,
      itemId: 'floral-browband',
      category: 'decorative',
      equippedToHorseId: null,
    });
    expect(record.name).toBe(authoredTackName('floral-browband'));
    expect(record.name).not.toBe('floral-browband');
  });

  it('a decoration the game no longer knows reads "Unnamed decorative", never the id', async () => {
    const record = await takeOff('forgottenRibbon');
    expect(record).toMatchObject({
      id: `${horse.id}-forgottenRibbon`,
      category: 'decorative',
      name: 'Unnamed decorative',
      equippedToHorseId: null,
    });
  });
});
