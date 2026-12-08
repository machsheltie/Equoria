/**
 * showControllerErrorCodes.integration.test.mjs (Equoria-576c0 B9 round 2)
 *
 * showController's server-error responses carry stable codes like every other
 * refusal: 500 -> internalError, 503 (retryable transaction) -> serviceBusy.
 * Old contract: { success: false, message } with no code.
 *
 * The 500 paths are reached through real HTTP with failures the database itself
 * raises (an unknown show status in the browse filter; at entry, a row-scoped
 * trigger that refuses this suite's ShowEntry insert). The 503 path needs a
 * forced retryable transaction error and is covered by the same response shape
 * in the source.
 *
 * The entry case ran on POST /api/v1/shows/:id/enter (500 internalError,
 * 'Failed to enter show') until owner ruling Q-DESK-511 A removed that duplicate
 * door (Equoria-xfzxz). It now runs on the game's door, POST
 * /api/v1/competition/enter, which carries the same stable code with its own
 * message. Until Equoria-mp5su the entry case sent a show id outside the Int
 * column range; that input is now refused at validation with 400 (tested in
 * competitionController.test.mjs), so the entry case enters an eligible horse
 * (age, rider, health) in this suite's open show and the database refuses the
 * ShowEntry insert, the transaction's last required write before the commit.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file creates and drops a
 * trigger on show_entries. A table-level lock beside another file queues behind
 * that file's held row lock and holds up its next write to the table, which
 * that file's row-lock barrier would count as queued.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  competitionDateOfBirth,
  giveEligibleRider,
  healthyAndFed,
} from '../../../__tests__/helpers/eligibleCompetitor.mjs';

const rand = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();
let user;
let token;
let show;
let horse;
const riderIds = [];

beforeAll(async () => {
  cleanup.add(() => prisma.show.deleteMany({ where: { id: show.id } }), 'show');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse?.id ?? -1 } }), 'horse');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `b9err-${rand()}@test.local`,
      username: `b9err${rand()}`,
      password: 'irrelevant-hash',
      firstName: 'Error',
      lastName: 'Codes',
      money: 0,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  horse = await createTestHorse(prisma, {
    name: `TestFixture-b9err-horse-${rand()}`,
    sex: 'Mare',
    dateOfBirth: competitionDateOfBirth(),
    age: 7,
    userId: user.id,
    ...healthyAndFed(),
  });
  await giveEligibleRider(prisma, { horseId: horse.id, userId: user.id }, riderIds);
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  show = await prisma.show.create({
    data: {
      name: `TestFixture-b9err-${rand()}`,
      discipline: 'Dressage',
      entryFee: 0,
      prize: 0,
      levelMin: 1,
      levelMax: 999,
      runDate: future,
      closeDate: future,
      openDate: new Date(Date.now() - 60 * 1000),
      status: 'open',
      createdByUserId: user.id,
    },
  });
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('showController server errors carry stable codes', () => {
  it('GET /api/v1/shows answers a database failure with 500 internalError', async () => {
    const res = await request(app)
      .get('/api/v1/shows?status=not-a-status')
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`);
    expect({ status: res.status, code: res.body.code, message: res.body.message }).toEqual({
      status: 500,
      code: 'internalError',
      message: 'Failed to fetch shows',
    });
  });

  it('POST /api/v1/competition/enter answers a database failure with 500 internalError', async () => {
    const suffix = randomBytes(4).toString('hex');
    const fn = `mp5suFailEntry${suffix}`;
    const trg = `mp5suFailEntryTrg${suffix}`;
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION ${fn}() RETURNS trigger AS $$
      BEGIN
        IF NEW."showId" = ${Number(show.id)} THEN
          RAISE EXCEPTION 'injected test failure (TestFixture-mp5su)';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    let res;
    try {
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER ${trg} BEFORE INSERT ON show_entries FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
      );
      const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
      res = await request(app)
        .post('/api/v1/competition/enter')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({ horseId: horse.id, showId: show.id });
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${trg} ON show_entries`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    }
    expect({ status: res.status, code: res.body.code, message: res.body.message }).toEqual({
      status: 500,
      code: 'internalError',
      message: 'Internal server error',
    });
  });

  // Control for the case above (Equoria-mp5su review): the same request with no
  // trigger enters the horse, so the 500 above came from the refused insert and
  // not from an ineligible fixture. Runs after it: the refused transaction
  // rolled back, so the horse is not yet entered in this show.
  it('POST /api/v1/competition/enter enters the same horse once the database accepts the insert', async () => {
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .post('/api/v1/competition/enter')
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ horseId: horse.id, showId: show.id });
    expect(res.status).toBe(201);
    const rows = await prisma.showEntry.findMany({
      where: { showId: show.id },
      select: { horseId: true },
    });
    expect(rows).toEqual([{ horseId: horse.id }]);
  });
});
