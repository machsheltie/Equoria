/**
 * GET /api/v1/marketplace/search — the Marketplace all-horses search
 * (Equoria-q4uem.9.1).
 *
 * Owner ruling 2026-10-27 (q104): the search covers all horses; the player ticks
 * "for sale", "at stud" or both; filters are age, breed, gender, color, sale
 * price range, stud price range and Public/Private stud; sort is price high to
 * low or low to high; one horse can be both for sale and at stud; stallions are
 * at stud from age 3 (breeding ages 3-20); only revealed traits are shown.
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
import { horseSearchPage, parseHorseSearch } from '../services/horseSearchQuery.mjs';

const PREFIX = 'TestFixture-q4uem91-search';
const SECRET = 'q4uem91SearchSecretTrait';
const REVEALED = 'q4uem91SearchRevealedTrait';

function tag() {
  return randomBytes(6).toString('hex');
}

describe('marketplace all-horses search (Equoria-q4uem.9.1)', () => {
  const cleanup = createCleanupTracker();
  const userIds = [];
  const horseIds = [];
  const breedIds = [];
  let breed;
  let otherBreed;
  let viewer;
  let seller;
  let run;

  async function player(role) {
    const suffix = tag();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${PREFIX}-${role}-${suffix}`,
        email: `${PREFIX}-${role}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Search',
        lastName: role,
        money: 1000,
      },
    });
    userIds.push(user.id);
    return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  async function horse({ ownerId = seller.user.id, label, ageYears = 5, ...overrides }) {
    const h = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `${PREFIX}-${run}-${label}`,
        sex: 'Stallion',
        dateOfBirth: birthDateForAge(ageYears),
        age: ageYears,
        breedId: breed.id,
        userId: ownerId,
        healthStatus: 'Good',
        lastFedDate: new Date(),
        phenotype: { colorName: 'Standard Bay' },
        ...overrides,
      }),
    });
    horseIds.push(h.id);
    return h;
  }

  const forSale = (salePrice, extra = {}) => ({ forSale: true, salePrice, ...extra });
  const atStud = (studFee, studStatus = studStatuses.public) => ({ studStatus, studFee });

  function search(query = '', token = viewer.token) {
    return request(app)
      .get(`/api/v1/marketplace/search?name=${run}&limit=100${query}`)
      .set('Authorization', `Bearer ${token}`);
  }

  /** Like search, but the caller sets limit and page itself (a repeated limit is a 400). */
  const pagedSearch = (query, token = viewer.token) =>
    request(app)
      .get(`/api/v1/marketplace/search?name=${run}&forSale=true&${query}`)
      .set('Authorization', `Bearer ${token}`);

  const labels = res => res.body.data.horses.map(h => h.name.replace(`${PREFIX}-${run}-`, ''));

  beforeEach(async () => {
    userIds.length = 0;
    horseIds.length = 0;
    breedIds.length = 0;
    run = tag();
    // A foal holds its parents in place, so the links go first.
    cleanup.add(
      () => prisma.horse.updateMany({ where: { id: { in: horseIds } }, data: { sireId: null, damId: null } }),
      'parent links',
    );
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
    cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
    breed = await prisma.breed.create({
      data: { name: `${PREFIX}-main-${run}`, description: 'search fixture breed' },
    });
    breedIds.push(breed.id);
    otherBreed = await prisma.breed.create({
      data: { name: `${PREFIX}-breed-${run}`, description: 'search fixture breed' },
    });
    breedIds.push(otherBreed.id);
    viewer = await player('viewer');
    seller = await player('seller');
  });

  afterEach(async () => {
    await cleanup.run();
  });

  it('forSale ticked lists horses for sale, never studs that are not for sale', async () => {
    await horse({ label: 'sale', ...forSale(500) });
    await horse({ label: 'stud', ...atStud(300) });
    await horse({ label: 'plain' });

    const res = await search('&forSale=true');

    expect(res.status).toBe(200);
    expect(labels(res)).toEqual(['sale']);
  });

  it('atStud ticked lists stallions at stud, public and private, never plain horses', async () => {
    await horse({ label: 'sale', ...forSale(500) });
    await horse({ label: 'pub', ...atStud(300) });
    await horse({ label: 'priv', ...atStud(400, studStatuses.private) });

    const res = await search('&atStud=true');

    expect(labels(res).sort()).toEqual(['priv', 'pub']);
  });

  it('both ticked lists the union once, and a horse both for sale and at stud shows both terms', async () => {
    await horse({ label: 'both', ...forSale(900), ...atStud(250) });
    await horse({ label: 'sale', ...forSale(500) });
    await horse({ label: 'stud', ...atStud(300) });
    await horse({ label: 'plain' });

    const res = await search('&forSale=true&atStud=true');

    expect(labels(res).sort()).toEqual(['both', 'sale', 'stud']);
    const both = res.body.data.horses.find(h => h.name.endsWith('-both'));
    expect(both.sale).toEqual({ price: 900 });
    expect(both.stud).toEqual({ mode: 'public', fee: 250 });
    const sale = res.body.data.horses.find(h => h.name.endsWith('-sale'));
    expect(sale.stud).toBeNull();
    const stud = res.body.data.horses.find(h => h.name.endsWith('-stud'));
    expect(stud.sale).toBeNull();
  });

  // Old contract (q104): neither ticked returned 400.
  // Owner ruling 2026-12-04 (Equoria-h3b6u / BF-02): Marketplace Horse Search
  // searches ANY and ALL owned horses in Equoria (for sale, at stud, unlisted,
  // and the viewer's own horses) when neither market filter is ticked.
  it('neither ticked (including explicit false flags) searches ALL owned horses without leaking hidden traits or ownerless horses (Equoria-h3b6u)', async () => {
    const mine = await horse({ label: 'mine', ownerId: viewer.user.id, ...forSale(400) });
    await horse({
      label: 'plain',
      epigeneticModifiers: { positive: [REVEALED], negative: [], hidden: [SECRET] },
    });
    await horse({ label: 'sale', ...forSale(500) });
    await horse({ label: 'stud', ...atStud(300) });
    const stray = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `${run}-stray`,
        sex: 'Mare',
        dateOfBirth: birthDateForAge(5),
        age: 5,
        breedId: breed.id,
        userId: null,
        phenotype: { colorName: 'Standard Bay' },
      }),
    });
    horseIds.push(stray.id);

    const res = await search('&forSale=false&atStud=false');
    expect(res.status).toBe(200);
    expect(labels(res).sort()).toEqual(['mine', 'plain', 'sale', 'stud']);
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    const mineRow = res.body.data.horses.find(h => h.id === mine.id);
    expect(mineRow.isOwnHorse).toBe(true);
    expect(mineRow.sale).toEqual({ price: 400 });
    expect(mineRow).not.toHaveProperty('userId');
    const plainRow = res.body.data.horses.find(h => h.name.endsWith('-plain'));
    expect(plainRow.isOwnHorse).toBe(false);
    expect(plainRow.sale).toBeNull();
    expect(plainRow.stud).toBeNull();
  });

  it('finds any horse by exact horseId in all-horses mode and rejects horseId=0 (Equoria-h3b6u)', async () => {
    const target = await horse({ label: 'byid' });
    await horse({ label: 'other' });

    const found = await request(app)
      .get(`/api/v1/marketplace/search?horseId=${target.id}`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(found.status).toBe(200);
    expect(found.body.data.horses).toHaveLength(1);
    expect(found.body.data.horses[0].id).toBe(target.id);

    const zero = await request(app)
      .get('/api/v1/marketplace/search?horseId=0')
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(zero.status).toBe(400);
  });

  it("never lists the viewer's own horses in marketplace listing mode (forSale / atStud)", async () => {
    await horse({ label: 'mine', ownerId: viewer.user.id, ...forSale(500) });
    await horse({ label: 'theirs', ...forSale(500) });

    const res = await search('&forSale=true');

    expect(labels(res)).toEqual(['theirs']);
  });

  it('stallions are at stud from 3 to 20: a 2-year-old colt and a 21-year-old are never offered at stud', async () => {
    await horse({ label: 'age3', ageYears: 3, ...atStud(100) });
    await horse({ label: 'age20', ageYears: 20, ...atStud(100) });
    await horse({ label: 'colt2', ageYears: 2, sex: 'Colt', ...atStud(100) });
    await horse({ label: 'old21', ageYears: 21, ...atStud(100) });

    const res = await search('&atStud=true');

    expect(labels(res).sort()).toEqual(['age20', 'age3']);
  });

  it('a mare at "stud" is never offered at stud', async () => {
    await horse({ label: 'mare', sex: 'Mare', ...atStud(100) });

    const res = await search('&atStud=true');

    expect(labels(res)).toEqual([]);
  });

  it('filters by Public or Private stud', async () => {
    await horse({ label: 'pub', ...atStud(300) });
    await horse({ label: 'priv', ...atStud(400, studStatuses.private) });

    expect(labels(await search('&atStud=true&studMode=public'))).toEqual(['pub']);
    expect(labels(await search('&atStud=true&studMode=private'))).toEqual(['priv']);
  });

  it('filters by sale price range and by stud price range, each on its own side', async () => {
    await horse({ label: 's100', ...forSale(100) });
    await horse({ label: 's500', ...forSale(500) });
    await horse({ label: 's900', ...forSale(900) });
    await horse({ label: 'f50', ...atStud(50) });
    await horse({ label: 'f800', ...atStud(800) });

    expect(labels(await search('&forSale=true&minPrice=200&maxPrice=600'))).toEqual(['s500']);
    expect(labels(await search('&atStud=true&minStudFee=100'))).toEqual(['f800']);
    // Both ticked: two searches merged. Each range narrows only its own side.
    const both = await search('&forSale=true&atStud=true&maxPrice=200&minStudFee=100');
    expect(labels(both).sort()).toEqual(['f800', 's100']);
  });

  it('filters by age, breed, gender and color', async () => {
    await horse({ label: 'a4', ageYears: 4, ...forSale(500) });
    await horse({ label: 'a10', ageYears: 10, ...forSale(500) });
    await horse({
      label: 'other',
      ageYears: 4,
      breedId: otherBreed.id,
      sex: 'Mare',
      phenotype: { colorName: 'Steel Grey' },
      ...forSale(500),
    });
    await horse({ label: 'filly', ageYears: 1, sex: 'Filly', ...forSale(500) });

    expect(labels(await search('&forSale=true&minAge=8')).sort()).toEqual(['a10']);
    expect(labels(await search('&forSale=true&maxAge=4&minAge=3')).sort()).toEqual(['a4', 'other']);
    expect(labels(await search(`&forSale=true&breedId=${otherBreed.id}`))).toEqual(['other']);
    expect(labels(await search('&forSale=true&sex=Mare')).sort()).toEqual(['filly', 'other']);
    // Equoria-merxy (owner ruling 2026-10-28, q190): color is a dropdown of every coat
    // color, so it matches one color exactly (any case), never part of a name.
    // Equoria-7woyj: the owner's names (q311 grey; Bay is Standard Bay...).
    expect(labels(await search('&forSale=true&color=steel%20grey'))).toEqual(['other']);
    expect(labels(await search('&forSale=true&color=Dapple%20Grey'))).toEqual([]);
    expect(labels(await search('&forSale=true&color=Standard%20Bay')).sort()).toEqual(['a10', 'a4', 'filly']);
  });

  // Owner ruling 2026-12-07 (Equoria-mg8dm): Light Yellow Chestnut is now Light
  // Chestnut. A search that still sends the old name finds the Light Chestnut horses.
  it('finds Light Chestnut horses by the new name and by the retired Light Yellow Chestnut', async () => {
    await horse({ label: 'light', phenotype: { colorName: 'Light Chestnut' }, ...forSale(500) });
    await horse({ label: 'golden', phenotype: { colorName: 'Golden Chestnut' }, ...forSale(500) });

    expect(labels(await search('&forSale=true&color=Light%20Chestnut'))).toEqual(['light']);
    expect(labels(await search('&forSale=true&color=Light%20Yellow%20Chestnut'))).toEqual(['light']);

    const res = await request(app).get('/api/v1/marketplace/colors').set('Authorization', `Bearer ${viewer.token}`);
    expect(res.body.data).toContain('Light Chestnut');
    expect(res.body.data).not.toContain('Light Yellow Chestnut');
  });

  // Owner rulings 2026-12-23 (Equoria-jrqpy, chat-1223-no-sealskin and Q-DESK-1084): Sealskin is Seal Buckskin. A
  // search that still sends the old name finds the Seal Buckskin horses, and the dropdown never offers it.
  it('finds Seal Buckskin horses by their name and by the retired Sealskin', async () => {
    await horse({ label: 'sealBuckskin', phenotype: { colorName: 'Seal Buckskin' }, ...forSale(500) });
    await horse({ label: 'sealBrown', phenotype: { colorName: 'Dark Seal Brown' }, ...forSale(500) });

    expect(labels(await search('&forSale=true&color=Seal%20Buckskin'))).toEqual(['sealBuckskin']);
    expect(labels(await search('&forSale=true&color=Sealskin'))).toEqual(['sealBuckskin']);

    const res = await request(app).get('/api/v1/marketplace/colors').set('Authorization', `Bearer ${viewer.token}`);
    expect(res.body.data).toContain('Seal Buckskin');
    expect(res.body.data).not.toContain('Sealskin');
  });

  it.each(['Near Leopard', 'Peacock Leopard'])('lists %s and finds a horse of it (Equoria-2kyao)', async name => {
    const label = name.replace(' ', '');
    await horse({ label, phenotype: { colorName: name }, ...forSale(500) });
    await horse({ label: `plain${label}`, phenotype: { colorName: 'Leopard' }, ...forSale(500) });
    expect(labels(await search(`&forSale=true&color=${encodeURIComponent(name)}`))).toEqual([label]);

    const res = await request(app).get('/api/v1/marketplace/colors').set('Authorization', `Bearer ${viewer.token}`);
    expect(res.body.data).toContain(name);
  });

  it('refuses a color that is not a coat color in the game (Equoria-merxy)', async () => {
    const res = await search('&forSale=true&color=grey');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('That color is not a coat color in the game');
  });

  it('GET /marketplace/colors lists every coat color for the dropdown (Equoria-merxy)', async () => {
    const res = await request(app).get('/api/v1/marketplace/colors').set('Authorization', `Bearer ${viewer.token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const colors = res.body.data;
    expect(colors).toEqual(
      expect.arrayContaining(['Standard Bay', 'Standard Chestnut', 'Steel Grey', 'Cremello', 'Brindle']),
    );
    expect(colors).not.toContain('Unknown');
    expect(colors).not.toContain('Bay');
    expect(colors.some(c => /gray|colour/i.test(c))).toBe(false);
    expect([...colors].sort((a, b) => a.localeCompare(b, 'en'))).toEqual(colors);
    expect((await request(app).get('/api/v1/marketplace/colors')).status).toBe(401);
  });

  // Old contract (q104): with both ticked, horses for sale came first and studs after them.
  // Q-DESK-1251 A (Equoria-aqxv4.1): All offers is one price order, sale prices and stud fees mixed.
  it('sorts by price both ways; both ticked mixes sale prices and stud fees in one order', async () => {
    await horse({ label: 's100', ...forSale(100) });
    await horse({ label: 's900', ...forSale(900) });
    await horse({ label: 'f50', ...atStud(50) });
    await horse({ label: 'f800', ...atStud(800) });

    expect(labels(await search('&forSale=true&sort=priceAsc'))).toEqual(['s100', 's900']);
    expect(labels(await search('&forSale=true&sort=priceDesc'))).toEqual(['s900', 's100']);
    expect(labels(await search('&atStud=true&sort=priceAsc'))).toEqual(['f50', 'f800']);
    expect(labels(await search('&atStud=true&sort=priceDesc'))).toEqual(['f800', 'f50']);
    expect(labels(await search('&forSale=true&atStud=true&sort=priceAsc'))).toEqual(['f50', 's100', 'f800', 's900']);
    expect(labels(await search('&forSale=true&atStud=true&sort=priceDesc'))).toEqual(['s900', 'f800', 's100', 'f50']);
  });

  describe('All offers in price order (Equoria-aqxv4.1)', () => {
    const allOffers = '&forSale=true&atStud=true';

    it('places a horse offered both ways once, at the lower of its two prices', async () => {
      await horse({ label: 's250', ...forSale(250) });
      await horse({ label: 'feeLower', ...forSale(900), ...atStud(200) });
      await horse({ label: 'priceLower', ...forSale(300), ...atStud(700) });
      await horse({ label: 'f500', ...atStud(500) });

      const lowest = ['feeLower', 's250', 'priceLower', 'f500'];
      expect(labels(await search(`${allOffers}&sort=priceAsc`))).toEqual(lowest);
      expect(labels(await search(`${allOffers}&sort=priceDesc`))).toEqual([...lowest].reverse());
    });

    it('never places a horse by a stud fee he is not standing for', async () => {
      await horse({ label: 's500', ...forSale(500) });
      await horse({ label: 'retired', ageYears: 21, ...forSale(900), ...atStud(10) });
      await horse({ label: 'colt', ageYears: 2, sex: 'Colt', ...forSale(800), ...atStud(10) });
      await horse({ label: 'mare', sex: 'Mare', ...forSale(700), ...atStud(10) });
      await horse({ label: 'notStanding', ...forSale(600), studFee: 10, studStatus: null });

      const res = await search(`${allOffers}&sort=priceAsc`);

      expect(labels(res)).toEqual(['s500', 'notStanding', 'mare', 'colt', 'retired']);
      expect(res.body.data.horses.every(h => h.stud === null)).toBe(true);
    });

    it('reads a missing price or stud fee as 0 and loses no horse', async () => {
      await horse({ label: 's100', ...forSale(100) });
      await horse({ label: 'noFee', ...atStud(null) });
      await horse({ label: 'saleNoFee', ...forSale(900), ...atStud(null) });
      await horse({ label: 'noPrice', ...forSale(null), ...atStud(50) });
      await horse({ label: 'free', ...forSale(0), ...atStud(null) });

      const res = await search(`${allOffers}&sort=priceAsc`);

      expect(labels(res)).toEqual(['noFee', 'saleNoFee', 'noPrice', 'free', 's100']);
      expect(res.body.data.pagination.total).toBe(5);
      const highest = await search(`${allOffers}&sort=priceDesc`);
      expect(labels(highest)).toEqual(['s100', 'free', 'noFee', 'saleNoFee', 'noPrice']);
    });

    it('keeps each price range on its own side', async () => {
      await horse({ label: 's100', ...forSale(100) });
      await horse({ label: 's900', ...forSale(900) });
      await horse({ label: 'f50', ...atStud(50) });
      await horse({ label: 'f800', ...atStud(800) });

      const res = await search(`${allOffers}&sort=priceDesc&maxPrice=200&minStudFee=100`);

      expect(labels(res)).toEqual(['f800', 's100']);
      expect(res.body.data.pagination.total).toBe(2);
    });

    it.each(['priceAsc', 'priceDesc'])(
      'walks equal sale prices and stud fees by page and by cursor, each horse once (%s)',
      async sort => {
        const created = [];
        for (let i = 0; i < 7; i += 1) {
          const terms = i % 2 ? atStud(500) : forSale(500);
          created.push(await horse({ label: `t${i}`, ...terms }));
        }
        const cheap = await horse({ label: 'cheap', ...atStud(100) });
        const dear = await horse({ label: 'dear', ...forSale(900) });
        const tied = created.map(h => h.id).sort((a, b) => a - b);
        const expected = sort === 'priceAsc' ? [cheap.id, ...tied, dear.id] : [dear.id, ...tied, cheap.id];
        const page = query => pagedSearch(`atStud=true&sort=${sort}&limit=2&${query}`);

        const byPage = [];
        for (let n = 1; n <= 5; n += 1) {
          const res = await page(`page=${n}`);
          expect(res.status).toBe(200);
          expect(res.body.data.pagination).toMatchObject({ page: n, total: 9, totalPages: 5 });
          expect(res.body.data.pageInfo.hasMore).toBe(n < 5);
          byPage.push(...res.body.data.horses.map(h => h.id));
        }
        expect(byPage).toEqual(expected);
        expect((await page('page=6')).body.data.horses).toEqual([]);

        const byCursor = [];
        let cursor = '';
        do {
          const res = await page(`cursor=${encodeURIComponent(cursor)}`);
          expect(res.status).toBe(200);
          byCursor.push(...res.body.data.horses.map(h => h.id));
          cursor = res.body.data.pageInfo.nextCursor;
        } while (cursor && byCursor.length < 20);
        expect(byCursor).toEqual(expected);
      },
    );

    it('reads no more than one page and one row from the database, however deep the page', async () => {
      const ids = [];
      for (let i = 0; i < 12; i += 1) {
        ids.push((await horse({ label: `d${i}`, ...(i % 2 ? atStud(500) : forSale(500)) })).id);
      }
      let mostRows = 0;
      const counting = prisma.$extends({
        query: {
          async $allOperations({ args, query }) {
            const answer = await query(args);
            mostRows = Math.max(mostRows, Array.isArray(answer) ? answer.length : 0);
            return answer;
          },
        },
      });
      const deep = async page => {
        const query = { name: run, forSale: 'true', atStud: 'true', sort: 'priceAsc', limit: '2', page };
        const { items } = await horseSearchPage(parseHorseSearch(query), viewer.user.id, { client: counting });
        return items.map(h => h.id);
      };

      expect(await deep('5')).toEqual(ids.slice(8, 10));
      expect(mostRows).toBe(3);
      expect(await deep('6')).toEqual(ids.slice(10));
      expect(await deep('2147483647')).toEqual([]);
      expect(mostRows).toBe(3);
    });

    it('finds the same horses in price order as in any other order, whatever the filter', async () => {
      const grey = { phenotype: { colorName: 'Steel Grey' } };
      const first = await horse({ label: 'first', ageYears: 3, ...forSale(100), ...grey });
      await horse({ label: 'mare', ageYears: 6, sex: 'Mare', breedId: otherBreed.id, ...forSale(300) });
      await horse({ label: 'filly', ageYears: 1, sex: 'Filly', ...forSale(900) });
      await horse({ label: 'private', ageYears: 20, ...atStud(400, studStatuses.private), ...grey });
      await horse({ label: 'free', ageYears: 12, ...atStud(null) });
      await horse({ label: 'both', ageYears: 9, breedId: otherBreed.id, ...forSale(700), ...atStud(50) });
      await horse({ label: 'retired', ageYears: 21, ...atStud(100) });
      await horse({ label: 'mine', ownerId: viewer.user.id, ...forSale(100) });
      const filters = [
        ['', 6],
        [`&horseId=${first.id}`, 1],
        [`&find=%23${first.id}`, 1],
        ['&find=%2399999999999', 0],
        ['&find=-PRIV', 1],
        [`&breedId=${otherBreed.id}`, 2],
        ['&color=Steel%20Grey', 2],
        ['&sex=Mare', 2],
        ['&sex=Stallion', 4],
        ['&minAge=9', 3],
        ['&maxAge=6', 3],
        ['&minAge=6&maxAge=12', 3],
        ['&minPrice=300', 5],
        ['&maxPrice=300', 5],
        ['&minStudFee=50', 5],
        ['&maxStudFee=0', 5],
        ['&studMode=private', 5],
        ['&studMode=public&maxPrice=100&minStudFee=1', 2],
      ];
      for (const [filter, count] of filters) {
        const byPrice = await search(`${allOffers}&sort=priceAsc${filter}`);
        const newest = await search(`${allOffers}&sort=newest${filter}`);
        expect([filter, byPrice.status]).toEqual([filter, 200]);
        expect([filter, labels(byPrice).sort()]).toEqual([filter, labels(newest).sort()]);
        expect([filter, labels(byPrice).length]).toEqual([filter, count]);
      }
    });

    it('answers a far-off page with no horses and a broken cursor with a 400', async () => {
      await horse({ label: 'one', ...forSale(100) });
      const far = await search(`${allOffers}&sort=priceAsc&page=2147483647`);
      expect(far.status).toBe(200);
      expect(far.body.data.horses).toEqual([]);
      expect((await search(`${allOffers}&sort=priceAsc&cursor=c1:nope`)).status).toBe(400);
    });
  });

  // Equoria-aqxv4.1: the stored age is written once a night, so it can lag the birth date.
  it('sorts youngest first by the birth date, not by the stored age', async () => {
    await horse({ label: 'four', ageYears: 4, age: 3, ...forSale(100) });
    await horse({ label: 'three', ageYears: 3, age: 5, ...forSale(100) });
    await horse({ label: 'ten', ageYears: 10, age: 1, ...forSale(100) });

    const youngest = query => pagedSearch(`sort=youngest&limit=2${query}`);
    const first = await youngest('');
    expect(labels(first)).toEqual(['three', 'four']);
    const cursor = encodeURIComponent(first.body.data.pageInfo.nextCursor);
    expect(labels(await youngest(`&cursor=${cursor}`))).toEqual(['ten']);
  });

  describe('parents (Equoria-aqxv4.1)', () => {
    it('names the sire and the dam, by id and name only', async () => {
      const secret = { epigeneticModifiers: { positive: [], negative: [], hidden: [SECRET] } };
      const sire = await horse({ label: 'father', ageYears: 9, ...secret });
      const dam = await horse({ label: 'mother', ageYears: 9, sex: 'Mare', ...secret });
      await horse({ label: 'foal', ...forSale(500), sireId: sire.id, damId: dam.id });

      const res = await search('&forSale=true');

      expect(labels(res)).toEqual(['foal']);
      expect(res.body.data.horses[0].sire).toEqual({ id: sire.id, name: sire.name });
      expect(res.body.data.horses[0].dam).toEqual({ id: dam.id, name: dam.name });
      expect(JSON.stringify(res.body)).not.toContain(SECRET);

      const byPrice = await search('&forSale=true&atStud=true&sort=priceAsc');
      expect(byPrice.body.data.horses).toEqual(res.body.data.horses);
    });

    it('answers null for each parent a horse does not have', async () => {
      const dam = await horse({ label: 'mother', ageYears: 9, sex: 'Mare' });
      await horse({ label: 'store', ageYears: 3, ...forSale(500) });
      await horse({ label: 'half', ageYears: 4, ...forSale(500), damId: dam.id });

      const res = await search('&forSale=true&sort=youngest');

      expect(res.body.data.horses.map(h => [h.sire, h.dam])).toEqual([
        [null, null],
        [null, { id: dam.id, name: dam.name }],
      ]);
    });
  });

  describe('one box for a name or a number (Equoria-aqxv4.1)', () => {
    const find = value =>
      request(app)
        .get('/api/v1/marketplace/search')
        .query({ find: value, breedId: otherBreed.id })
        .set('Authorization', `Bearer ${viewer.token}`);
    const found = async value => {
      const res = await find(value);
      expect(res.status).toBe(200);
      return res.body.data.horses.map(h => h.name).sort();
    };
    // Names of their own: the shared fixture prefix holds digits.
    const named = name => horse({ label: name, name, breedId: otherBreed.id });

    it('takes # and digits as that number, bare digits as the number or a name, the rest as a name', async () => {
      const target = await named('Target');
      const star = `Star ${target.id} Rising`;
      await named(star);
      await named('Bramble');

      expect(await found(`#${target.id}`)).toEqual(['Target']);
      expect(await found(` #${target.id} `)).toEqual(['Target']);
      expect(await found(String(target.id))).toEqual([star, 'Target']);
      expect(await found('bramBLE')).toEqual(['Bramble']);
      expect(await found(`${target.id} rising`)).toEqual([star]);
      expect(await found('#bramble')).toEqual([]);
      expect(await found('')).toHaveLength(3);
    });

    it('answers a number no horse can have with no horses, not an error', async () => {
      await named('Nine 99999999999');

      expect(await found('#99999999999')).toEqual([]);
      expect(await found('#0')).toEqual([]);
      expect(await found('99999999999')).toEqual(['Nine 99999999999']);
    });

    it('narrows a market search too, and refuses a box that is sent twice or too long', async () => {
      const target = await horse({ label: 'sale', ...forSale(500) });
      await horse({ label: 'other', ...forSale(500) });

      expect(labels(await search(`&forSale=true&find=%23${target.id}`))).toEqual(['sale']);
      expect((await search('&find=a&find=b')).status).toBe(400);
      expect((await search(`&find=${'a'.repeat(101)}`)).status).toBe(400);
    });

    // Equoria-aqxv4.2. The price order of both offers is its own database query.
    it.each([
      ['all horses', {}],
      ['all offers by price', { forSale: true, atStud: true, sort: 'priceAsc' }],
    ])('reads %%, _ and \\ in a name as those characters: %s', async (_label, market) => {
      const names = ['Ash%Bay', 'Ash_Bay', 'Ash\\Bay'];
      for (const name of [...names, 'AshBay', 'AshXBay']) {
        await horse({ label: name, name, breedId: otherBreed.id, ...forSale(500) });
      }
      for (const key of ['find', 'name']) {
        for (const name of names) {
          const res = await request(app)
            .get('/api/v1/marketplace/search')
            .query({ [key]: name, breedId: otherBreed.id, ...market })
            .set('Authorization', `Bearer ${viewer.token}`);
          expect([key, name, res.status]).toEqual([key, name, 200]);
          expect([key, name, res.body.data.horses.map(h => h.name)]).toEqual([key, name, [name]]);
        }
      }
    });

    it.each(['find', 'name'])('refuses a NUL character in %s with a 400', async key => {
      const res = await request(app)
        .get(`/api/v1/marketplace/search?${key}=Star%00Rising`)
        .set('Authorization', `Bearer ${viewer.token}`);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ success: false, message: `${key} holds a character no name can have` });
    });
  });

  it('pages by keyset cursor without repeating or skipping a horse', async () => {
    for (let i = 1; i <= 5; i += 1) {
      await horse({ label: `p${i}`, ...forSale(i * 100) });
    }
    const first = await request(app)
      .get(`/api/v1/marketplace/search?name=${run}&forSale=true&sort=priceAsc&limit=2`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(labels(first)).toEqual(['p1', 'p2']);
    expect(first.body.data.pageInfo.hasMore).toBe(true);

    const second = await request(app)
      .get(
        `/api/v1/marketplace/search?name=${run}&forSale=true&sort=priceAsc&limit=2&cursor=${encodeURIComponent(first.body.data.pageInfo.nextCursor)}`,
      )
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(labels(second)).toEqual(['p3', 'p4']);
    const third = await request(app)
      .get(
        `/api/v1/marketplace/search?name=${run}&forSale=true&sort=priceAsc&limit=2&cursor=${encodeURIComponent(second.body.data.pageInfo.nextCursor)}`,
      )
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(labels(third)).toEqual(['p5']);
    expect(third.body.data.pageInfo.hasMore).toBe(false);
  });

  it('shows revealed traits only, never hidden ones, and no owner id or money', async () => {
    await horse({
      label: 'traits',
      ...forSale(500),
      epigeneticModifiers: { positive: [REVEALED], negative: [], hidden: [SECRET] },
    });

    const res = await search('&forSale=true');
    const row = res.body.data.horses[0];

    expect(row.revealedTraits).toEqual({ positive: [REVEALED], negative: [] });
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(row.owner).toEqual({ username: expect.stringContaining(`${PREFIX}-seller`) });
    expect(row.color).toBe('Standard Bay');
    expect(row).not.toHaveProperty('userId');
  });

  it.each([
    ['studMode=bogus'],
    ['sort=bogus'],
    ['minAge=abc'],
    ['minPrice=-1'],
    ['minStudFee=99999999999'],
    ['forSale=maybe'],
    ['color[]=a&color[]=b'],
    ['cursor=not-a-cursor'],
    ['horseId=abc'],
    ['horseId=0'],
  ])('refuses %s with a 400', async query => {
    const res = await search(`&forSale=true&${query}`);
    expect(res.status).toBe(400);
  });

  it('caps a huge limit and still numbers the pages with a total (carried over from the removed browse routes)', async () => {
    for (let i = 1; i <= 5; i += 1) {
      await horse({ label: `n${i}`, ...forSale(100) });
    }
    const capped = await pagedSearch('limit=5000');
    expect(capped.status).toBe(200);
    expect(capped.body.data.horses.length).toBeLessThanOrEqual(100);

    const first = await pagedSearch('limit=2');
    const second = await pagedSearch('limit=2&page=2');
    expect(first.body.data.pagination).toMatchObject({ total: 5, totalPages: 3 });
    expect(second.body.data.pagination.page).toBe(2);
    expect(labels(second)).not.toEqual(labels(first));
  });

  it('walks tied prices page by page, each horse exactly once, ties in id order', async () => {
    const created = [];
    for (let i = 1; i <= 5; i += 1) {
      created.push(await horse({ label: `t${i}`, ...forSale(500) }));
    }
    const seen = [];
    for (let page = 1; page <= 3; page += 1) {
      const res = await pagedSearch(`sort=priceAsc&limit=2&page=${page}`);
      expect(res.status).toBe(200);
      seen.push(...res.body.data.horses.map(h => h.id));
    }
    expect(seen).toEqual(created.map(h => h.id).sort((a, b) => a - b));
  });
});
