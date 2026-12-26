/**
 * A horse on a Horse Sales thread (Equoria-m2jpv.1, owner ruling Q-DESK-910 A): a player starting
 * a thread there may attach one of their own horses that is for sale or at stud, and the thread
 * answers with a card worked out at every read.
 *
 * Nothing of the horse is copied into the thread, so a sale just after the check gives the same
 * thread as posting first and selling second. Both orders are tested here through the real routes.
 *
 * Real HTTP, real auth and CSRF, the test database; nothing is mocked.
 * (Cross-module: forum, Marketplace, stud listing and blocks, so it lives in backend/__tests__.)
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { testHorseData } from './helpers/createTestHorse.mjs';
import { studStatuses } from '../constants/schema.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import {
  cookiesFor,
  createUserFactory,
  get,
  ORIGIN,
  post,
  uid,
} from '../modules/staff/__tests__/helpers/staffFixtures.mjs';

const threadsUrl = '/api/v1/forum/threads';
const prefix = 'TestFixture-m2jpv1';
const hiddenTrait = 'm2jpvHiddenTrait';
const revealedTrait = 'm2jpvRevealedTrait';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('saleshorse');
const horseIds = [];
const words = [];
let writer;
let reader;
let breed;

beforeAll(async () => {
  const users = () => ({ in: createdUserIds });
  const horses = () => ({ in: horseIds });
  cleanup.add(() => prisma.forumWord.deleteMany({ where: { word: { in: words } } }), 'words');
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: users() } }), 'threads');
  cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: users() } }), 'blocks');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: users() } }), 'notifications');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: users() } }), 'ledger');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: horses() } }), 'sales');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horses() } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: users() } }), 'users');

  breed = await prisma.breed.findFirstOrThrow({ where: { name: 'Thoroughbred' } });
  writer = await makeUser('user');
  reader = await makeUser('user');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

const forSale = (salePrice = 500) => ({ forSale: true, salePrice });
const atStud = (studFee = 250, studStatus = studStatuses.public) => ({ studStatus, studFee });
const aged = years => ({ age: years, dateOfBirth: birthDateForAge(years) });

async function makeHorse(extra = {}, owner = writer) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-${uid()}`,
      sex: 'Stallion',
      ...aged(5),
      breedId: breed.id,
      userId: owner.id,
      imageUrl: '/images/m2jpv.webp',
      epigeneticModifiers: { positive: [revealedTrait], negative: [], hidden: [hiddenTrait] },
      ...extra,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

/** PUT, PATCH or DELETE as this player, with a real CSRF pair. */
async function send(method, url, user, body = {}) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(user) });
  const call = request(app)[method](url);
  return call.set('Origin', ORIGIN).set('Cookie', csrf.cookieHeader).set('X-CSRF-Token', csrf.csrfToken).send(body);
}

const startThread = (user, body = {}) =>
  post(threadsUrl, user, { section: 'sales', title: `${prefix}-${uid()}`, content: 'Come and look.', ...body });

async function postedThread(body, user = writer) {
  const res = await startThread(user, body);
  expect(res.body).toMatchObject({ success: true });
  expect(res.status).toBe(201);
  return res.body.data.thread.id;
}

const readThread = (threadId, user = reader) => get(`${threadsUrl}/${threadId}`, user);

async function cardOf(threadId, user = reader) {
  const res = await readThread(threadId, user);
  expect(res.status).toBe(200);
  expect(res.body.data).toHaveProperty('horseCard');
  return res.body.data.horseCard;
}

const listedCard = (horse, extra = {}) => ({
  state: 'listed',
  horseId: horse.id,
  name: horse.name,
  breed: breed.name,
  age: 5,
  sex: 'Stallion',
  color: horse.phenotype.colorName,
  imageUrl: '/images/m2jpv.webp',
  sale: null,
  stud: null,
  ...extra,
});

/** A refused post, and proof that it left neither a thread nor a post. */
async function refusedPost(body, user = writer) {
  const title = `${prefix}-refused-${uid()}`;
  const content = `${prefix}-refused-${uid()}`;
  const res = await startThread(user, { title, content, ...body });
  expect(await prisma.forumThread.count({ where: { title } })).toBe(0);
  expect(await prisma.forumPost.count({ where: { content } })).toBe(0);
  return { status: res.status, body: res.body };
}

const horseNotFound = {
  status: 404,
  body: {
    success: false,
    code: 'forumHorseNotFound',
    message: 'That horse could not be found in your stable.',
  },
};
const horseNotListed = horse => ({
  status: 409,
  body: {
    success: false,
    code: 'forumHorseNotListed',
    message: `${horse.name} is not for sale or at stud any more. Choose another horse, or post without one.`,
  },
});

const buy = (horse, buyer) => post(`/api/v1/marketplace/buy/${horse.id}`, buyer, { price: 500 });

describe('starting a Horse Sales thread with a horse', () => {
  it.each([
    ['for sale', forSale(), { sale: { price: 500 } }],
    ['at public stud', atStud(), { stud: { mode: 'public', fee: 250 } }],
    ['at private stud', atStud(75, studStatuses.private), { stud: { mode: 'private', fee: 75 } }],
    [
      'for sale and at stud',
      { ...forSale(900), ...atStud(0) },
      { sale: { price: 900 }, stud: { mode: 'public', fee: 0 } },
    ],
  ])('%s: posted, and every reader gets exactly the public facts', async (_label, listing, terms) => {
    const horse = await makeHorse(listing);
    const res = await startThread(writer, { horseId: horse.id });
    expect(res.status).toBe(201);
    expect(res.body.data.thread).not.toHaveProperty('horseId');
    const threadId = res.body.data.thread.id;

    for (const viewer of [reader, writer]) {
      const read = await readThread(threadId, viewer);
      expect(read.body.data.horseCard).toEqual(listedCard(horse, terms));
      expect(Object.keys(read.body.data).sort()).toEqual(['hiddenPostCount', 'horseCard', 'posts', 'thread']);
      expect(read.body.data.thread).not.toHaveProperty('horse');
      expect(read.body.data.thread).not.toHaveProperty('horseId');
      const sent = JSON.stringify(read.body);
      for (const secret of [hiddenTrait, revealedTrait, 'colorGenotype', 'phenotype', 'epigenetic']) {
        expect(sent).not.toContain(secret);
      }
    }
  });

  it('without a horse: posts as before, and the card is null', async () => {
    expect(await cardOf(await postedThread({}))).toBeNull();
    expect(await cardOf(await postedThread({ section: 'general' }))).toBeNull();
  });

  it("another player's horse, one nobody owns and a missing one get the same answer", async () => {
    const theirs = await makeHorse(forSale(), reader);
    const nobodys = await makeHorse({ ...forSale(), userId: null });
    for (const horseId of [theirs.id, nobodys.id, 2147483647]) {
      expect(await refusedPost({ horseId })).toEqual(horseNotFound);
    }
  });

  it('a steward may not attach a horse that is not theirs either', async () => {
    const moderator = await makeUser('moderator');
    const horse = await makeHorse(forSale());
    expect(await refusedPost({ horseId: horse.id }, moderator)).toEqual(horseNotFound);
  });

  it.each([
    ['neither for sale nor at stud', {}],
    ['a mare with a stud status', { sex: 'Mare', ...atStud() }],
    ['at stud but only 2', { sex: 'Colt', ...aged(2), ...atStud() }],
    ['at stud but 21', { ...aged(21), ...atStud() }],
  ])('%s: refused', async (_label, state) => {
    const horse = await makeHorse(state);
    expect(await refusedPost({ horseId: horse.id })).toEqual(horseNotListed(horse));
  });

  it.each(['general', 'art', 'services', 'clubs', 'venting'])('refused in %s', async section => {
    const horse = await makeHorse(forSale());
    expect(await refusedPost({ section, horseId: horse.id })).toEqual({
      status: 400,
      body: {
        success: false,
        code: 'forumHorseSection',
        message: 'A horse can only be shown on a thread in Horse Sales.',
      },
    });
  });

  it('anything but one whole number is refused', async () => {
    const { id } = await makeHorse(forSale());
    for (const horseId of [[id], [], String(id), { id }, true, 0, -1, 1.5, 2147483648, null]) {
      const refused = await refusedPost({ horseId });
      expect(refused.status).toBe(400);
      expect(refused.body.errors.map(problem => problem.path)).toEqual(['horseId']);
    }
  });
});

describe('the card follows the horse', () => {
  it('sold before the post: refused as not theirs', async () => {
    const horse = await makeHorse(forSale());
    const buyer = await makeUser('user', { money: 1000 });
    expect((await buy(horse, buyer)).status).toBe(200);
    expect(await refusedPost({ horseId: horse.id })).toEqual(horseNotFound);
  });

  it('withdrawn before the post: refused as not listed', async () => {
    const horse = await makeHorse(forSale());
    expect((await send('delete', `/api/v1/marketplace/list/${horse.id}`, writer)).status).toBe(200);
    expect(await refusedPost({ horseId: horse.id })).toEqual(horseNotListed(horse));
  });

  it('sold after the post, renamed and listed again by the buyer: says only that it is sold', async () => {
    const horse = await makeHorse(forSale());
    const threadId = await postedThread({ horseId: horse.id });
    const buyer = await makeUser('user', { money: 1000 });
    expect((await buy(horse, buyer)).status).toBe(200);
    expect(await cardOf(threadId)).toEqual({ state: 'sold' });

    const newName = `${prefix}-${uid()}`;
    const renamed = await send('patch', `/api/v1/horses/${horse.id}/name`, buyer, { name: newName });
    expect(renamed.status).toBe(200);
    const listed = await post('/api/v1/marketplace/list', buyer, { horseId: horse.id, price: 700 });
    expect(listed.status).toBe(200);
    for (const viewer of [reader, writer, buyer]) {
      expect(await cardOf(threadId, viewer)).toEqual({ state: 'sold' });
    }
  });

  it('a new price, a new fee, withdrawn and listed again all show at the next read', async () => {
    const horse = await makeHorse(forSale());
    const threadId = await postedThread({ horseId: horse.id });
    const stud = `/api/v1/horses/${horse.id}/stud-listing`;

    expect((await post(stud, writer, { studFee: 300, mode: 'private' })).status).toBe(200);
    expect(await cardOf(threadId)).toEqual(
      listedCard(horse, { sale: { price: 500 }, stud: { mode: 'private', fee: 300 } }),
    );
    expect((await send('delete', `/api/v1/marketplace/list/${horse.id}`, writer)).status).toBe(200);
    expect(await cardOf(threadId)).toEqual(listedCard(horse, { stud: { mode: 'private', fee: 300 } }));
    expect((await send('delete', stud, writer)).status).toBe(200);
    expect(await cardOf(threadId)).toEqual({ state: 'withdrawn', name: horse.name });
    const again = await post('/api/v1/marketplace/list', writer, { horseId: horse.id, price: 800 });
    expect(again.status).toBe(200);
    expect(await cardOf(threadId)).toEqual(listedCard(horse, { sale: { price: 800 } }));
  });

  it('a horse nobody owns any more is withdrawn, without a name', async () => {
    const horse = await makeHorse(forSale());
    const threadId = await postedThread({ horseId: horse.id });
    await prisma.horse.update({ where: { id: horse.id }, data: { userId: null } });
    expect(await cardOf(threadId)).toEqual({ state: 'withdrawn' });
  });

  it('a colt on his third birthday, before the nightly job: a stallion of 3 at stud', async () => {
    const horse = await makeHorse({ sex: 'Colt', age: 2, dateOfBirth: birthDateForAge(3), ...atStud() });
    const threadId = await postedThread({ horseId: horse.id });
    expect(await cardOf(threadId)).toEqual(
      listedCard(horse, { age: 3, sex: 'Stallion', stud: { mode: 'public', fee: 250 } }),
    );
  });

  it('a filly of 2 for sale is shown as a filly', async () => {
    const horse = await makeHorse({ sex: 'Filly', ...aged(2), ...forSale() });
    const threadId = await postedThread({ horseId: horse.id });
    expect(await cardOf(threadId)).toEqual(listedCard(horse, { age: 2, sex: 'Filly', sale: { price: 500 } }));
  });

  it('at stud until 20; from 21 retired, or for sale only', async () => {
    const horse = await makeHorse({ ...aged(20), ...atStud() });
    const threadId = await postedThread({ horseId: horse.id });
    expect(await cardOf(threadId)).toEqual(listedCard(horse, { age: 20, stud: { mode: 'public', fee: 250 } }));

    // His birthday, before the nightly job: the stored age is still 20.
    await prisma.horse.update({ where: { id: horse.id }, data: { dateOfBirth: birthDateForAge(21) } });
    expect(await cardOf(threadId)).toEqual({ state: 'retired', name: horse.name });

    await prisma.horse.update({ where: { id: horse.id }, data: forSale() });
    expect(await cardOf(threadId)).toEqual(listedCard(horse, { age: 21, sale: { price: 500 } }));
  });
});

describe('who gets the card', () => {
  it.each(['block', 'mute'])("a viewer's own %s of the writer hides it with the thread", async kind => {
    const horse = await makeHorse(forSale());
    const threadId = await postedThread({ horseId: horse.id });
    const viewer = await makeUser('user');
    expect((await send('put', `/api/v1/player-blocks/${writer.id}`, viewer, { kind })).status).toBe(200);
    const res = await readThread(threadId, viewer);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { threadHidden: true } });
  });

  it('a viewer the writer blocked gets the answer of a missing thread', async () => {
    const seller = await makeUser('user');
    const horse = await makeHorse(forSale(), seller);
    const threadId = await postedThread({ horseId: horse.id }, seller);
    const viewer = await makeUser('user');
    const blocked = await send('put', `/api/v1/player-blocks/${viewer.id}`, seller, { kind: 'block' });
    expect(blocked.status).toBe(200);
    const res = await readThread(threadId, viewer);
    const missing = await readThread(2147483647, viewer);
    expect(missing.status).toBe(404);
    expect({ status: res.status, body: res.body }).toEqual({ status: missing.status, body: missing.body });
  });

  it('a held thread keeps its horse, for its writer only', async () => {
    const word = `zq${uid()}`;
    words.push(word);
    await prisma.forumWord.create({ data: { list: 'review', word } });
    const horse = await makeHorse(forSale());
    const threadId = await postedThread({ horseId: horse.id, content: `A ${word} horse.` });
    const own = await readThread(threadId, writer);
    expect(own.body.data.thread.status).toBe('held');
    expect(own.body.data.horseCard).toEqual(listedCard(horse, { sale: { price: 500 } }));
    expect((await readThread(threadId)).status).toBe(404);
  });

  it('the thread list and the community feed say nothing of the horse', async () => {
    const horse = await makeHorse(forSale());
    const threadId = await postedThread({ horseId: horse.id });
    const list = await get(`${threadsUrl}?section=sales&limit=100`, reader);
    expect(list.body.data.threads.map(thread => thread.id)).toContain(threadId);
    const feed = await get('/api/v1/users/community/activity', reader);
    expect(feed.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toContain(horse.name);
    expect(JSON.stringify(list.body)).not.toMatch(/"horse/);
    expect(JSON.stringify(feed.body)).not.toContain(horse.name);
  });
});
