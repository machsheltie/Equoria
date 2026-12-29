/**
 * Shared real-DB fixtures for the stud-booking suites (Equoria-q4uem.9).
 *
 * Every fixture is scoped by a per-suite prefix and a random tag, created
 * through Prisma against the real test database, and removed by the
 * fail-loud cleanup tracker the suite owns. No mocks.
 *
 * `holdRowLockUntil` is the interleaving tool: instead of a production test
 * seam (capped by owner ruling, .claude/rules/INTERLEAVING_TEST_SEAMS.md), a
 * test-held Postgres transaction writes a row and keeps it uncommitted. A
 * request that later writes the same row BLOCKS on the real row lock; the
 * test sees that wait in pg_locks, then commits, and the request's
 * guarded UPDATE re-evaluates its WHERE against the newly committed row —
 * exactly the production interleaving, with nothing in production code.
 */

import { randomBytes } from 'node:crypto';
import { URLSearchParams } from 'node:url';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma, { PrismaClient } from '../../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { birthDateForAge } from '../../../../utils/horseAge.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';

export const ORIGIN = 'http://localhost:3000';

export function tag() {
  return randomBytes(6).toString('hex');
}

export async function sharedBreed() {
  return prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'Shared test breed' },
  });
}

export async function makePlayer(prefix, role, money) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${prefix}-${role}-${suffix}`,
      email: `${prefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Stud',
      lastName: role,
      money,
    },
  });
  return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

export async function makeHorse(prefix, { ownerId, sex, breedId, ...overrides }) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-${sex}-${tag()}`,
      sex,
      // A 5-game-year-old (1 game year = 7 days). The old -5 * 365 days made
      // every fixture ~260 game-years old, which breeding now refuses (owner
      // ruling 2026-10-23: horses breed only at 3-20, Equoria-e7tgc.4).
      dateOfBirth: birthDateForAge(5),
      age: 5,
      breedId,
      userId: ownerId,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      ...overrides,
    }),
  });
}

async function csrfFor(token) {
  return fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
}

/** POST /api/v1/studs/:sireId/bookings (public stud). Settled: never rejects. */
export async function bookStud(token, sireId, body) {
  const csrf = await csrfFor(token);
  return request(app)
    .post(`/api/v1/studs/${sireId}/bookings`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body)
    .then(
      res => ({ status: res.status, body: res.body }),
      err => ({ status: 0, body: { message: String(err?.message ?? err) } }),
    );
}

/** POST /api/v1/horses/foals (own pair). Settled: never rejects. */
export async function breedOwnPair(token, sireId, damId) {
  const csrf = await csrfFor(token);
  return request(app)
    .post('/api/v1/horses/foals')
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ sireId, damId })
    .then(
      res => ({ status: res.status, body: res.body }),
      err => ({ status: 0, body: { message: String(err?.message ?? err) } }),
    );
}

export async function moneyOf(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  return Number(row.money);
}

/** A PENDING private-stud request on `damId`, written directly (the request endpoint is slice 3). */
export async function seedPendingRequest({ sire, dam, mareOwner, stallionOwner, fee }) {
  return prisma.breedingRecord.create({
    data: {
      kind: 'privateStud',
      status: 'PENDING',
      fee,
      sireId: sire.id,
      damId: dam.id,
      mareOwnerId: mareOwner.id,
      stallionOwnerId: stallionOwner.id,
      sireName: sire.name,
      damName: dam.name,
      mareOwnerName: mareOwner.username,
      stallionOwnerName: stallionOwner.username,
    },
  });
}

const lockWaitTimeoutMs = 20000;

/**
 * The held lock lives on its OWN client (own connection pool), as
 * tackReturnOnHorseSaleRace does with its barrier client: the app's shared
 * pool is 3 connections, and a held transaction there would starve the very
 * requests it is interleaving (a second booking's transaction would wait out
 * maxWait for a connection instead of reaching the row lock).
 */
let lockClient = null;
function getLockClient() {
  if (!lockClient) {
    lockClient = new PrismaClient({
      datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
      log: [],
      errorFormat: 'minimal',
    });
  }
  return lockClient;
}

/** Call from the suite's afterAll. */
export async function disconnectLockClient() {
  if (lockClient) {
    await lockClient.$disconnect();
    lockClient = null;
  }
}

/**
 * Run `rowWrite(tx)` in a test-held transaction, start `action()`, wait until
 * some OTHER session is blocked on a row lock (the action reached the guarded
 * write), then commit the held transaction and return the action's result.
 *
 * If the action FINISHES without ever writing the held row (code that does not
 * guard that row at all), the held change is committed afterwards and the
 * action's result is returned as-is, so the test's own assertions report what
 * the unguarded code did instead of a harness timeout.
 *
 * `blockedSessions` > 1 waits until that many sessions are queued behind the
 * held transaction at once: blocked on the held row itself, or on a session
 * that is (e.g. a double submit whose second request queues behind the first's
 * debit). It reads pg_locks, which is live; pg_stat_activity is snapshotted
 * once per transaction and would go stale inside this polling loop.
 *
 * Equoria-vygw4: only sessions in the held transaction's own wait queue count
 * (pg_blocking_pids, followed recursively). pg_locks covers the whole Postgres
 * cluster, so the earlier "every ungranted lock" count also counted lock waits
 * from other databases, such as the second gate lane's. One foreign waiter
 * plus the first booking reached 2 while the second booking had not queued
 * yet; the barrier released, the first booking committed, and the second read
 * the mare AFTER that commit and was refused at the cooldown pre-check instead
 * of losing the guarded dam claim (pre-push gate 2026-10-23).
 *
 * @param {(tx: object) => Promise<unknown>} rowWrite - the uncommitted change
 * @param {() => Promise<T>} action - the request(s) under test
 * `whileBlocked`, if given, runs after the wait is observed and BEFORE the
 * held transaction commits — e.g. a cancel that must land while an approval
 * is parked on the mare row. It receives `{ waitForBlocked(n, promise?) }` to
 * queue a SECOND action behind the first before the commit, which pins the
 * order the two reach the held row's lock queue.
 *
 * @param {{ blockedSessions?: number, whileBlocked?: () => Promise<unknown> }} [options]
 * @returns {Promise<T>}
 */
export async function holdRowLockUntil(
  rowWrite,
  action,
  { blockedSessions = 1, whileBlocked } = {},
) {
  let actionPromise;
  await getLockClient().$transaction(
    async tx => {
      await rowWrite(tx);
      let settled = false;
      actionPromise = action().finally(() => {
        settled = true;
      });
      const ownPid = (await tx.$queryRaw`SELECT pg_backend_pid() AS pid`)[0].pid;
      const waitForBlocked = async (wanted, isSettled) => {
        const deadline = Date.now() + lockWaitTimeoutMs;
        for (;;) {
          const waiting = await tx.$queryRaw`
            WITH RECURSIVE queued(pid) AS (
              SELECT l.pid
                FROM pg_locks l
               WHERE NOT l.granted
                 AND ${ownPid} = ANY(pg_blocking_pids(l.pid))
              UNION
              SELECT l.pid
                FROM pg_locks l
                JOIN queued q ON q.pid = ANY(pg_blocking_pids(l.pid))
               WHERE NOT l.granted
            )
            SELECT count(*)::int AS n FROM queued`;
          if (waiting[0].n >= wanted || isSettled()) {
            return;
          }
          if (Date.now() > deadline) {
            const sessions = await tx.$queryRaw`
              SELECT l.pid, l.locktype, l.granted, pg_blocking_pids(l.pid) AS blockers
                FROM pg_locks l
               WHERE NOT l.granted`;
            throw new Error(
              `holdRowLockUntil: ${wanted} blocked session(s) never appeared; sessions: ${JSON.stringify(sessions)}`,
            );
          }
          await new Promise(resolve => setTimeout(resolve, 25));
        }
      };
      await waitForBlocked(blockedSessions, () => settled);
      if (whileBlocked) {
        await whileBlocked({
          // Start a second action yourself, then wait until `wanted` sessions in
          // total are queued behind the held row (directly or through another
          // waiter), or until `promise` settles (code that never blocks).
          waitForBlocked: (wanted, promise) => {
            let done = false;
            const mark = () => {
              done = true;
            };
            promise?.then(mark, mark);
            return waitForBlocked(wanted, () => done);
          },
        });
      }
    },
    { timeout: lockWaitTimeoutMs + 10000 },
  );
  return actionPromise;
}

/** Remove every fixture a suite created for these users and horses (records first: SetNull FKs). */
export function registerCleanup(cleanup, { userIds, horseIds }) {
  cleanup.add(
    () =>
      prisma.breedingRecord.deleteMany({
        where: {
          OR: [
            { mareOwnerId: { in: userIds } },
            { stallionOwnerId: { in: userIds } },
            { damId: { in: horseIds } },
            { sireId: { in: horseIds } },
          ],
        },
      }),
    'breedingRecords',
  );
  cleanup.add(
    () => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }),
    'notifications',
  );
  cleanup.add(
    () => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }),
    'userTransactions',
  );
  // Sales of fixture horses (HorseSale.horse is Restrict) go before the horses.
  cleanup.add(
    () => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }),
    'horseSales',
  );
  // /api/v1/studs mutations are on the audit trail (Equoria-e7tgc.7); the rows
  // these fixture users wrote are owned by the suite.
  cleanup.add(
    () => prisma.auditLog.deleteMany({ where: { userId: { in: userIds } } }),
    'auditLogs',
  );
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
}

/** Any authenticated JSON request through the real app (real CSRF). Settled. */
export async function sendJson(method, path, token, body) {
  const csrf = await csrfFor(token);
  const agent = request(app);
  const req = agent[method](path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
  return (body === undefined ? req : req.send(body)).then(
    res => ({ status: res.status, body: res.body }),
    err => ({ status: 0, body: { message: String(err?.message ?? err) } }),
  );
}

/** POST /api/v1/studs/:sireId/requests (private stud). Settled. */
export function requestPrivateStud(token, sireId, body) {
  return sendJson('post', `/api/v1/studs/${sireId}/requests`, token, body);
}

/** POST /api/v1/studs/requests/:id/(approve|reject|cancel). Settled. */
export function actOnRequest(token, requestId, action) {
  return sendJson('post', `/api/v1/studs/requests/${requestId}/${action}`, token, {});
}

/** GET /api/v1/studs/requests?… Settled. */
export function listStudRequests(token, query) {
  const qs = new URLSearchParams(query).toString();
  return sendJson('get', `/api/v1/studs/requests?${qs}`, token);
}

/** POST /api/v1/horses/:id/stud-listing { studFee, mode }. Settled. */
export function listAtStud(token, horseId, body) {
  return sendJson('post', `/api/v1/horses/${horseId}/stud-listing`, token, body);
}

/** DELETE /api/v1/horses/:id/stud-listing. Settled. */
export function unlistAtStud(token, horseId) {
  return sendJson('delete', `/api/v1/horses/${horseId}/stud-listing`, token);
}

/** POST /api/v1/marketplace/buy/:horseId at the price on the listing. Settled. */
export function buyHorseHttp(token, horseId, price) {
  return sendJson('post', `/api/v1/marketplace/buy/${horseId}`, token, { price });
}
