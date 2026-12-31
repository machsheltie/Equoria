/**
 * GET /api/v1/breeds/registry/mine and /registry/:id (Equoria-2xni0.1): the breed registry books.
 * Real database, real app, real sign-in.
 *
 * Owner rulings: a horse is in its breed's registry by itself, with no fee, and no genetics are
 * exposed (Q-DESK-764 A); a Camarillo White Horse that is not white is not registered
 * (Q-DESK-753). A champion of the breed has the Conformation title Grand Champion or Champion.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma, { PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { walkPages } from '../../../__tests__/helpers/keysetWalk.mjs';
import { checkMemory } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { createQueryEventRecorder } from '../../../__tests__/helpers/queryEventRecorder.mjs';
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import {
  getBreedRegistryBook,
  isInBreedRegistry,
  listRegistryBooksOfPlayer,
} from '../services/breedRegistryService.mjs';
import { visibleWhitePattern } from '../services/storedMarkings.mjs';

const rows = schemaRows('TestFixture-2xni01');
const champion = { currentTitle: 'Champion', titlePoints: 100 };
const grandChampion = { currentTitle: 'Grand Champion', titlePoints: 200 };
const white = { colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'W4/w' } };
const notWhite = { colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'w/w' } };

let reader;
let keeper;

const get = (path, user = reader) => {
  const req = request(app).get(`/api/v1/breeds/registry${path}`).set('Origin', 'http://localhost:3000');
  return user
    ? req.set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`)
    : req;
};

async function pageOf(breedId, cursor) {
  const res = await get(`/${breedId}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
  expect(res.status).toBe(200);
  return res.body.data;
}

/** Every champion of the breed's book, page by page. */
const wholeBook = breedId =>
  walkPages({
    fetchPage: cursor => pageOf(breedId, cursor),
    idsOf: book => book.champions.map(horse => horse.id),
    pageInfoOf: book => book.pageInfo,
  });

const booksOf = async user => {
  const res = await get('/mine', user);
  expect(res.status).toBe(200);
  return res.body.data.books;
};

const seededBreed = name => prisma.breed.findUniqueOrThrow({ where: { name }, select: { id: true } });
const makeHorse = (breedId, extra) => rows.horse({ userId: keeper.id, breedId, ...extra });

beforeAll(async () => {
  reader = await rows.player();
  keeper = await rows.player();
}, 60_000);

afterEach(checkMemory);
afterAll(() => rows.cleanUp(), 60_000);

describe("one breed's book", () => {
  it('holds the champions of its own breed with no action by their owner, and no others', async () => {
    const [breed, otherBreed] = [await rows.breed(), await rows.breed()];
    const first = await makeHorse(breed.id, champion);
    const second = await makeHorse(breed.id, grandChampion);
    await makeHorse(breed.id, { currentTitle: 'Distinguished', titlePoints: 50 });
    await makeHorse(breed.id);
    const other = await makeHorse(otherBreed.id, champion);

    expect((await wholeBook(breed.id)).ids).toEqual([second.id, first.id]);
    expect((await wholeBook(otherBreed.id)).ids).toEqual([other.id]);
  });

  it('sends exactly the public facts of the breed and its champions', async () => {
    const breed = await prisma.breed.update({
      where: { id: (await rows.breed()).id },
      data: { description: 'A breed of the hills.', defaultTrait: 'secretTrait' },
    });
    const horse = await makeHorse(breed.id, {
      ...champion,
      epigeneticModifiers: { positive: [], negative: [], hidden: ['secretTrait'] },
    });
    const { phenotype } = horse;

    const res = await get(`/${breed.id}`);
    expect(res.body.data).toEqual({
      id: breed.id,
      name: breed.name,
      description: 'A breed of the hills.',
      champions: [
        {
          id: horse.id,
          name: horse.name,
          sex: 'Mare',
          breed: breed.name,
          colorName: phenotype.colorName,
          shade: phenotype.shade ?? null,
          // The word for a pattern that shows, or null; never the genes behind it.
          whitePattern: visibleWhitePattern(horse),
          dateOfBirth: horse.dateOfBirth.toISOString(),
          imageUrl: horse.imageUrl ?? null,
          title: 'Champion',
          hallOfFame: false,
        },
      ],
      pageInfo: { nextCursor: null, hasMore: false },
    });
    expect(JSON.stringify(res.body)).not.toContain('secretTrait');
  });

  it('keeps a sold and a retired champion, 24 a page in one steady order, Grand Champions first', async () => {
    const breed = await rows.breed();
    const champions = [];
    const grandChampions = [];
    for (let i = 0; i < 26; i += 1) {
      const isGrand = i % 5 === 0;
      const { id } = await makeHorse(breed.id, isGrand ? grandChampion : champion);
      (isGrand ? grandChampions : champions).push(id);
    }
    await prisma.horse.update({ where: { id: champions[0] }, data: { userId: reader.id } });
    await prisma.horse.update({
      where: { id: champions[1] },
      data: { dateOfBirth: new Date('2003-01-01T00:00:00Z'), age: 23 },
    });

    const { ids, sizes } = await wholeBook(breed.id);
    expect(ids).toEqual([...grandChampions, ...champions]);
    expect(sizes).toEqual([24, 2]);

    // The marker holds the title and the id, so it cannot tell a horse's points.
    const { pageInfo } = await pageOf(breed.id);
    const marker = JSON.parse(Buffer.from(pageInfo.nextCursor.slice(3), 'base64url').toString());
    expect(marker).toEqual(['Champion', ids[23]]);
  }, 60_000);

  it('has a Welara in the Welara book only', async () => {
    const [welara, arabian] = [await seededBreed('Welara'), await seededBreed('Arabian')];
    const horse = await makeHorse(welara.id, champion);
    expect((await wholeBook(welara.id)).ids).toContain(horse.id);
    expect((await wholeBook(arabian.id)).ids).not.toContain(horse.id);
  });

  it('has a white Camarillo champion and not one of another color', async () => {
    const camarillo = await seededBreed('Camarillo White Horse');
    const eligible = await makeHorse(camarillo.id, { ...champion, ...white });
    const ineligible = await makeHorse(camarillo.id, { ...champion, ...notWhite });
    const { ids } = await wholeBook(camarillo.id);
    expect(ids).toContain(eligible.id);
    expect(ids).not.toContain(ineligible.id);
  });

  it('is empty for a breed without champions, 404 for an unknown breed, 400 for a bad id or marker', async () => {
    const breed = await rows.breed();
    expect((await pageOf(breed.id)).champions).toEqual([]);
    expect((await get('/2147483647')).status).toBe(404);
    expect((await get('/0')).status).toBe(400);
    expect((await get('/2147483648')).status).toBe(400);
    expect((await get(`/${breed.id}?cursor=nonsense`)).status).toBe(400);
    expect((await get(`/${breed.id}?cursor=a&cursor=b`)).status).toBe(400);
  });
});

describe('the books of the breeds I keep', () => {
  it('has one book for each breed, led by the horse with the higher title, then the lowest id', async () => {
    const player = await rows.player();
    const breeds = [await rows.breed(), await rows.breed(), await rows.breed()];
    const own = (breed, extra) => makeHorse(breed.id, { userId: player.id, ...extra });
    await own(breeds[0], champion);
    const best = await own(breeds[0], grandChampion);
    await own(breeds[0], grandChampion);
    const oldest = await own(breeds[1]);
    await own(breeds[1]);
    await own(breeds[2], { currentTitle: 'Noteworthy', titlePoints: 25 });
    const distinguished = await own(breeds[2], { currentTitle: 'Distinguished', titlePoints: 50 });
    // Someone else's better horse leads nothing here, and a horse without a breed is in no book.
    await makeHorse(breeds[1].id, grandChampion);
    const breedless = await own(breeds[0], grandChampion);
    await prisma.horse.update({ where: { id: breedless.id }, data: { breedId: null } });

    const books = await booksOf(player);
    const expected = [
      [breeds[0], best],
      [breeds[1], oldest],
      [breeds[2], distinguished],
    ].map(([breed, horse]) => ({ id: breed.id, name: breed.name, leads: horse.id }));
    expect(books.map(({ id, name, horse }) => ({ id, name, leads: horse.id }))).toEqual(
      expected.toSorted((a, b) => a.name.localeCompare(b.name)),
    );
    expect(Object.keys(books[0]).toSorted()).toEqual(['horse', 'id', 'name']);
    expect(Object.keys(books[0].horse).toSorted()).toEqual([
      'breed',
      'colorName',
      'dateOfBirth',
      'hallOfFame',
      'id',
      'imageUrl',
      'name',
      'sex',
      'shade',
      'title',
      'whitePattern',
    ]);
  });

  it('is empty without horses, and has no Camarillo book for a horse of another color', async () => {
    const player = await rows.player();
    expect(await booksOf(player)).toEqual([]);
    const camarillo = await seededBreed('Camarillo White Horse');
    await makeHorse(camarillo.id, { userId: player.id, ...grandChampion, ...notWhite });
    expect(await booksOf(player)).toEqual([]);
    const registered = await makeHorse(camarillo.id, { userId: player.id, ...white });
    expect((await booksOf(player)).map(({ horse }) => horse.id)).toEqual([registered.id]);
  });
});

describe('both reads', () => {
  it.each(['/mine', '/1'])('refuse a reader who is not signed in: %s', async path => {
    // 401, not 400: the public /breeds/:id route must not be the one that answers.
    expect((await get(path, null)).status).toBe(401);
  });

  it('ask the database as many questions for twelve horses as for one', async () => {
    const [player, breed] = [await rows.player(), await rows.breed()];
    const own = () => makeHorse(breed.id, { userId: player.id, ...champion });
    const observed = new PrismaClient({
      datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
      log: [{ emit: 'event', level: 'query' }],
    });
    try {
      const recorder = createQueryEventRecorder(observed);
      const count = async () => {
        const book = await recorder.measure(() => getBreedRegistryBook(breed.id, { client: observed }));
        const mine = await recorder.measure(() => listRegistryBooksOfPlayer(player.id, { client: observed }));
        return [book.result.champions.length, book.statements.length, mine.statements.length];
      };
      await own();
      const [, ...forOne] = await count();
      for (let i = 0; i < 11; i += 1) {
        await own();
      }
      expect(await count()).toEqual([12, ...forOne]);
    } finally {
      await observed.$disconnect();
    }
  }, 60_000);
});

describe('the registry rule', () => {
  it('refuses to judge a horse whose breed or coat was not read', () => {
    const horse = { breedId: 1, breed: { name: 'Camarillo White Horse' }, ...notWhite };
    expect(isInBreedRegistry(horse)).toBe(false);
    expect(isInBreedRegistry({ ...horse, breedId: null, breed: null })).toBe(false);
    const { colorGenotype: _unread, ...withoutCoat } = horse;
    expect(() => isInBreedRegistry(withoutCoat)).toThrow('needs breedId, breed and colorGenotype');
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
