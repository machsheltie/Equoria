/**
 * The two books of the Sale Catalog (Equoria-aqxv4.1, Q-DESK-1251 A):
 *   GET /api/v1/marketplace/my-listings?page=N: the player's own horses for sale and at stud,
 *   30 a page; without `page`, the list of horses for sale the present page reads.
 *   GET /api/v1/marketplace/history: the player's own sales, each with the horse's number,
 *   picture and breed beside the name it had at the sale.
 *
 * Real DB, real HTTP, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const PREFIX = 'TestFixture-aqxv41-books';
const SECRET = 'aqxv41BooksSecretTrait';

const tag = () => randomBytes(6).toString('hex');

describe('Sale Catalog books (Equoria-aqxv4.1)', () => {
  const cleanup = createCleanupTracker();
  let userIds;
  let breed;
  let owner;
  let other;

  async function player(role) {
    const suffix = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${PREFIX}-${role}-${suffix}`,
        email: `${PREFIX}-${role}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Books',
        lastName: role,
      },
    });
    userIds.push(user.id);
    return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  const horseData = ({ label, ageYears = 5, ownerId = owner.user.id, ...overrides }) =>
    testHorseData(prisma, {
      name: `${PREFIX}-${label}`,
      sex: 'Stallion',
      dateOfBirth: birthDateForAge(ageYears),
      age: ageYears,
      breedId: breed.id,
      userId: ownerId,
      imageUrl: `/images/${label}.webp`,
      phenotype: { colorName: 'Standard Bay' },
      ...overrides,
    });
  const horse = async spec => prisma.horse.create({ data: await horseData(spec) });

  const forSale = salePrice => ({ forSale: true, salePrice });
  const atStud = (studFee, studStatus = studStatuses.public) => ({ studStatus, studFee });

  const get = (path, who = owner) =>
    request(app).get(`/api/v1/marketplace/${path}`).set('Authorization', `Bearer ${who.token}`);
  const labelOf = row => row.name.replace(`${PREFIX}-`, '');

  beforeEach(async () => {
    userIds = [];
    const own = { in: userIds };
    cleanup.add(() => prisma.horseSale.deleteMany({ where: { OR: [{ sellerId: own }, { buyerId: own }] } }), 'sales');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: own } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: own } }), 'users');
    breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared test breed' },
    });
    owner = await player('owner');
    other = await player('other');
  });

  afterEach(async () => {
    await cleanup.run();
  });

  describe('My listings', () => {
    it('shows sale and stud offers together, with their terms and nothing private', async () => {
      const both = await horse({
        label: 'both',
        ...forSale(900),
        ...atStud(250, studStatuses.private),
        epigeneticModifiers: { positive: [], negative: [], hidden: [SECRET] },
      });
      await horse({ label: 'sale', sex: 'Mare', ...forSale(500) });
      await horse({ label: 'stud', ...atStud(300) });
      await horse({ label: 'plain' });
      await horse({ label: 'theirs', ownerId: other.user.id, ...forSale(1), ...atStud(1) });

      const res = await get('my-listings?page=1');

      expect(res.status).toBe(200);
      expect(res.body.data.map(labelOf).sort()).toEqual(['both', 'sale', 'stud']);
      expect(res.body.data.find(row => row.id === both.id)).toEqual({
        id: both.id,
        name: both.name,
        breed: 'Thoroughbred',
        age: 5,
        sex: 'Stallion',
        imageUrl: '/images/both.webp',
        sale: { price: 900 },
        stud: { mode: 'private', fee: 250 },
      });
      const terms = label => {
        const { sale, stud } = res.body.data.find(row => labelOf(row) === label);
        return { sale, stud };
      };
      expect(terms('sale')).toEqual({ sale: { price: 500 }, stud: null });
      expect(terms('stud')).toEqual({ sale: null, stud: { mode: 'public', fee: 300 } });
      expect(JSON.stringify(res.body)).not.toContain(SECRET);
    });

    it('never shows a stallion under 3 or over 20 as standing at stud', async () => {
      await horse({ label: 'age20', ageYears: 20, ...atStud(100) });
      await horse({ label: 'old21', ageYears: 21, ...atStud(100) });
      await horse({ label: 'colt2', ageYears: 2, sex: 'Colt', ...atStud(100) });
      await horse({ label: 'oldForSale', ageYears: 21, ...forSale(700), ...atStud(100) });

      const { body } = await get('my-listings?page=1');

      expect(body.data.map(labelOf).sort()).toEqual(['age20', 'oldForSale']);
      expect(body.data.find(row => labelOf(row) === 'oldForSale')).toMatchObject({
        sale: { price: 700 },
        stud: null,
      });
      expect(body.pagination.total).toBe(2);
    });

    it('turns 30 a page, each horse once, in the same order after a horse is changed', async () => {
      const createdAt = new Date('2026-01-01T00:00:00Z');
      await prisma.horse.createMany({
        data: await Promise.all(
          Array.from({ length: 31 }, (_, i) =>
            horseData({ label: `many${i}`, ...(i % 2 ? forSale(500) : atStud(500)), createdAt }),
          ),
        ),
      });

      const first = await get('my-listings?page=1');
      expect(first.body.data).toHaveLength(30);
      expect(first.body.pagination).toEqual({ page: 1, limit: 30, total: 31, totalPages: 2 });

      // Care, training and the nightly jobs all write to a listed horse.
      await prisma.horse.update({ where: { id: first.body.data[10].id }, data: { bondScore: 41 } });
      const second = await get('my-listings?page=2');
      expect(second.body.data).toHaveLength(1);
      const ids = [...first.body.data, ...second.body.data].map(row => row.id);
      expect(new Set(ids).size).toBe(31);
      expect((await get('my-listings?page=1')).body.data).toEqual(first.body.data);
      expect((await get('my-listings?page=3')).body.data).toEqual([]);
    });

    it.each(['page=abc', 'page=-1', 'page=1&page=2'])('refuses %s with a 400', async query => {
      expect((await get(`my-listings?${query}`)).status).toBe(400);
    });

    it('without a page number still answers the whole list of horses for sale, as today', async () => {
      const sale = await horse({ label: 'sale', ...forSale(500), ...atStud(200) });
      await horse({ label: 'stud', ...atStud(300) });

      const res = await get('my-listings');

      expect(res.body).toEqual({
        success: true,
        data: [
          {
            id: sale.id,
            name: sale.name,
            breed: 'Thoroughbred',
            age: 5,
            sex: 'Stallion',
            salePrice: 500,
            imageUrl: '/images/sale.webp',
          },
        ],
      });
    });
  });

  describe('Sales book', () => {
    const sell = (sold, seller, buyer) =>
      prisma.horseSale.create({
        data: {
          horseId: sold.id,
          sellerId: seller.user.id,
          buyerId: buyer.user.id,
          salePrice: 2500,
          horseName: sold.name,
        },
      });

    it('gives each sale the horse number, picture and breed, and keeps the name it was sold under', async () => {
      const sold = await horse({ label: 'sold', ownerId: other.user.id });
      const sale = await sell(sold, owner, other);
      await prisma.horse.update({ where: { id: sold.id }, data: { name: `${PREFIX}-renamed` } });

      const row = {
        id: sale.id,
        horseId: sold.id,
        horseName: `${PREFIX}-sold`,
        breedName: 'Thoroughbred',
        imageUrl: '/images/sold.webp',
        salePrice: 2500,
        soldAt: sale.soldAt.toISOString(),
      };
      expect((await get('history')).body.data).toEqual([{ ...row, type: 'sold', counterparty: other.user.username }]);
      expect((await get('history', other)).body.data).toEqual([
        { ...row, type: 'bought', counterparty: owner.user.username },
      ]);
    });

    it("shows only the signed-in player's own sales, whatever the query asks for", async () => {
      const third = await player('third');
      const sold = await horse({ label: 'private', ownerId: third.user.id });
      await sell(sold, other, third);

      const asked = `history?sellerId=${other.user.id}&userId=${other.user.id}&horseId=${sold.id}`;
      const res = await get(asked);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect((await get('history', third)).body.data).toHaveLength(1);
    });
  });
});
