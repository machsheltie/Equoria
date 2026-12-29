/**
 * Equoria-aqxv4.3: the shortlist and the search's `isShortlisted` mark send the database the
 * same number of statements for a long list as for a short one.
 *
 * Real database, real app. The shared client handle is pointed (before the app loads) at a REAL
 * PrismaClient with query-event logging, and the statements each request sends are counted.
 * No mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

let observedClient = null;
const appClientHandle = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);
globalThis.__prisma = appClientHandle;

const { default: prisma, PrismaClient } = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');

const PREFIX = `TestFixture-aqxv43-reads-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
let seq = 0;

cleanup.add(
  () => prisma.horse.updateMany({ where: { id: { in: horseIds } }, data: { sireId: null, damId: null } }),
  'parent links',
);
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
}, 60_000);

async function makePlayer() {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${seq}@example.com`,
      username: `${PREFIX}-${seq}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Shortlist',
      lastName: 'Reads',
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function makeHorse(owner, extra = {}) {
  seq += 1;
  const created = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `${PREFIX}-horse-${seq}`,
      sex: 'Mare',
      age: 8,
      userId: owner.id,
      ...extra,
    }),
  });
  horseIds.push(created.id);
  return created;
}

describe('Sale Catalog shortlist reads (Equoria-aqxv4.3)', () => {
  it('sends no more statements as the list grows', async () => {
    const viewer = await makePlayer();
    const run = `${PREFIX}-listed`;

    // Every row has its own owner and two parents, so a read for each row would show.
    async function star(count) {
      for (let i = 0; i < count; i += 1) {
        const owner = await makePlayer();
        const sire = await makeHorse(owner, { sex: 'Stallion' });
        const dam = await makeHorse(owner);
        const starred = await makeHorse(owner, {
          name: `${run}-${seq}`,
          sireId: sire.id,
          damId: dam.id,
        });
        await prisma.horseShortlist.create({ data: { userId: viewer.id, horseId: starred.id } });
      }
    }

    const get = path => request(app).get(`/api/v1/marketplace/${path}`).set('Authorization', `Bearer ${viewer.token}`);

    async function measure(path, rows) {
      // The first request of a session may write when the player was last seen.
      await get(path);
      const { result, statements } = await recorder.measure(() => get(path));
      expect(result.status).toBe(200);
      expect(result.body.data.horses).toHaveLength(rows);
      expect(result.body.data.horses.every(row => row.isShortlisted)).toBe(true);
      return statements.length;
    }

    await star(2);
    const short = [await measure('shortlist', 2), await measure(`search?name=${run}`, 2)];
    await star(10);
    const long = [await measure('shortlist', 12), await measure(`search?name=${run}`, 12)];

    // Nothing counted would make the two lists match without proving anything.
    expect(Math.min(...short)).toBeGreaterThan(0);
    expect(long).toEqual(short);
  }, 60_000);
});
