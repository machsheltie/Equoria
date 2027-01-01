/**
 * typedNames.integration.test.mjs (Equoria-h67fe)
 *
 * A first or last name is stored with its special characters escaped and reads back exactly as
 * typed: from registration, from the profile and as a foal's owner. Names stored before this
 * change read correctly, and every name is unescaped exactly once.
 *
 * Real HTTP, real DB, no mocks.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { resetRateLimitStore } from '../../../__tests__/config/test-helpers.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const origin = 'http://localhost:3000';
const tag = `tn${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
let made = 0;

beforeAll(() => {
  const owned = () => ({ userId: { in: userIds } });
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: owned() }), 'refresh tokens');
  cleanup.add(() => prisma.emailVerificationToken.deleteMany({ where: owned() }), 'email tokens');
  cleanup.add(() => prisma.horse.deleteMany({ where: owned() }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
});
beforeEach(() => resetRateLimitStore());
afterAll(() => cleanup.run(), 60_000);

/** Register through the real route. */
async function register(firstName, lastName) {
  made += 1;
  const username = `${tag}_${made}`;
  const res = await request(app)
    .post('/api/v1/auth/register')
    .set('Origin', origin)
    .send({
      username,
      email: `${username}@example.com`,
      password: 'SecurePass123!',
      firstName,
      lastName,
      dateOfBirth: '1990-01-01',
    });
  expect(res.status).toBe(201);
  expect(res.headers['content-type']).toMatch(/application\/json/);
  userIds.push(res.body.data.user.id);
  return res.body.data.user;
}

const signedIn = (id, path) =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${generateTestToken({ id, role: 'user' })}`);

async function profileNames(id) {
  const res = await signedIn(id, '/api/v1/auth/profile');
  expect(res.status).toBe(200);
  return [res.body.data.user.firstName, res.body.data.user.lastName];
}

const storedNames = async id => {
  const row = await prisma.user.findUnique({
    where: { id },
    select: { firstName: true, lastName: true },
  });
  return [row.firstName, row.lastName];
};

describe('INTEGRATION: a name is what the player typed (Equoria-h67fe)', () => {
  it('registers O’Brien and reads it back, still stored escaped', async () => {
    const typed = ["O'Brien", '<b>D\'Arcy</b> & "Sons" / \\ `'];
    const user = await register(...typed);

    expect([user.firstName, user.lastName]).toEqual(typed);
    expect(await profileNames(user.id)).toEqual(typed);
    expect(await storedNames(user.id)).toEqual([
      'O&#x27;Brien',
      '&lt;b&gt;D&#x27;Arcy&lt;&#x2F;b&gt; &amp; &quot;Sons&quot; &#x2F; &#x5C; &#96;',
    ]);
  }, 60_000);

  it('reads a row stored before this change, and one stored unescaped, correctly', async () => {
    const { id } = await register('Old', 'Row');
    await prisma.user.update({
      where: { id },
      data: { firstName: 'O&#x27;Brien', lastName: '<i>Raw</i> & Co' },
    });

    expect(await profileNames(id)).toEqual(["O'Brien", '<i>Raw</i> & Co']);
  }, 60_000);

  it('unescapes once: a name typed as an escape code reads back as that code', async () => {
    const typed = ['&lt;b&gt;', 'Amp &amp; Sons'];
    const user = await register(...typed);

    expect([user.firstName, user.lastName]).toEqual(typed);
    expect(await profileNames(user.id)).toEqual(typed);
    expect(await storedNames(user.id)).toEqual(['&amp;lt;b&amp;gt;', 'Amp &amp;amp; Sons']);
  }, 60_000);

  it("names a foal's owner as they typed their name", async () => {
    const { id } = await register("O'Brien", 'Foals');
    // Foal pages ask for a confirmed email, which a new account does not have yet.
    await prisma.user.update({ where: { id }, data: { emailVerified: true } });
    const foal = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-${tag}-Foal`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(new Date(), -9),
        age: 1,
        userId: id,
      }),
    });

    const res = await signedIn(id, `/api/v1/foals/${foal.id}/development`);

    expect(res.status).toBe(200);
    expect(res.body.data.foal.owner).toBe("O'Brien");
  }, 60_000);
});

/** Save through the real profile route. */
async function putProfile(id, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .put('/api/v1/auth/profile')
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${generateTestToken({ id, role: 'user' })}`)
    .send(body);
}

async function confirmedPlayer() {
  const { id } = await register('Before', 'Change');
  await prisma.user.update({ where: { id }, data: { emailVerified: true } });
  return id;
}

describe('INTEGRATION: the profile saves a first and last name (Equoria-h67fe)', () => {
  it('saves a first name sent alone, stored escaped once', async () => {
    const id = await confirmedPlayer();

    const res = await putProfile(id, { firstName: "O'Brien" });

    expect(res.status).toBe(200);
    const { firstName, lastName } = res.body.data.user;
    expect([firstName, lastName]).toEqual(["O'Brien", 'Change']);
    expect(await profileNames(id)).toEqual(["O'Brien", 'Change']);
    expect(await storedNames(id)).toEqual(['O&#x27;Brien', 'Change']);
  }, 60_000);

  it('saves both names together with a bio', async () => {
    const id = await confirmedPlayer();

    const res = await putProfile(id, { firstName: '&lt;b&gt;', lastName: "D'Arcy", bio: 'Bays' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.bio).toBe('Bays');
    expect(await profileNames(id)).toEqual(['&lt;b&gt;', "D'Arcy"]);
    expect(await storedNames(id)).toEqual(['&amp;lt;b&amp;gt;', 'D&#x27;Arcy']);
  }, 60_000);

  it('refuses a name that is not text, and changes nothing', async () => {
    const id = await confirmedPlayer();

    for (const body of [{ firstName: { a: 1 } }, { lastName: ['x'] }, { firstName: 7 }]) {
      const res = await putProfile(id, { ...body, bio: 'Bays' });
      expect(res.status).toBe(400);
    }

    expect(await storedNames(id)).toEqual(['Before', 'Change']);
  }, 60_000);
});

/** Names neither door takes, and the words each is refused with. */
const refusedNames = (field, label) => [
  [{ [field]: 'Nu\u0000l' }, `${label} has a character that cannot be saved`],
  [{ [field]: 7 }, `${label} must be between 1 and 50 characters`],
  [{ [field]: ['x'] }, `${label} must be between 1 and 50 characters`],
];
const everyRefusedName = [...refusedNames('firstName', 'First name'), ...refusedNames('lastName', 'Last name')];

describe('INTEGRATION: sign-up and the profile refuse the same names (Equoria-h67fe)', () => {
  it('refuses them at sign-up and stores no account', async () => {
    for (const [body, message] of everyRefusedName) {
      resetRateLimitStore();
      made += 1;
      const username = `${tag}_${made}`;

      const res = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', origin)
        .send({
          username,
          email: `${username}@example.com`,
          password: 'SecurePass123!',
          firstName: 'Good',
          lastName: 'Name',
          dateOfBirth: '1990-01-01',
          ...body,
        });
      // Anything wrongly stored is still removed afterwards.
      if (res.body.data?.user?.id) {
        userIds.push(res.body.data.user.id);
      }

      expect([res.status, res.body.message]).toEqual([400, message]);
      expect(await prisma.user.count({ where: { username } })).toBe(0);
    }
  }, 60_000);

  it('refuses them on the profile and changes nothing', async () => {
    const id = await confirmedPlayer();

    for (const [body, message] of everyRefusedName) {
      resetRateLimitStore();
      const res = await putProfile(id, { ...body, bio: 'Bays' });

      expect([res.status, res.body.message]).toEqual([400, message]);
    }

    expect(await storedNames(id)).toEqual(['Before', 'Change']);
    const row = await prisma.user.findUnique({ where: { id }, select: { settings: true } });
    expect(row.settings?.bio).not.toBe('Bays');
  }, 60_000);
});
