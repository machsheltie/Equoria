/**
 * A club's crest is saved by its president and nobody else (Equoria-0npnn.1; owner ruling
 * Q-DESK-914). Real database, real locks, real validator, real routes, no mocks. The real catalog
 * stays closed until the crest art lands, so a save that succeeds is tested at the service with
 * the test catalog, and over HTTP a president hears that the workshop is closed.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { callController, clubVoteFixture } from './helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { transferLeadership } from '../modules/community/controllers/clubController.mjs';
import { decideClubElection } from '../modules/community/index.mjs';
import { crestRefusals } from '../modules/users/rules/crestValidation.mjs';
import { saveClubCrest } from '../modules/users/services/clubCrestService.mjs';
import { crestTestCatalog as catalog, testCrest } from '../modules/users/__tests__/fixtures/crestTestCatalog.mjs';

const origin = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const unknownClubId = 2_000_000_000;
const notPresident = {
  ok: false,
  reason: 'notPresident',
  message: 'Only the club president can change the crest.',
};
const savedCrest = () => ({ ...testCrest(), shape: 'tshap2' });

const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  f = clubVoteFixture('0npnncrest', cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60_000);

const storedCrest = async club =>
  (await prisma.club.findUnique({ where: { id: club.id }, select: { crest: true } })).crest;
const storeCrest = (client, club, crest) =>
  client.club.update({ where: { id: club.id }, data: { crest }, select: { id: true } });
const save = (club, player, crest = testCrest()) => saveClubCrest(club.id, player.id, crest, catalog);
const handOver = (club, from, to) =>
  callController(transferLeadership, {
    params: { id: String(club.id) },
    body: { newPresidentId: to.id },
    user: { id: from.id },
  });

/** A club that already has a crest, so a refused save that wrote anything would show. */
async function makeClubWithCrest(...labels) {
  const made = await f.makeClub(...labels);
  await storeCrest(prisma, made.club, savedCrest());
  return made;
}

describe('the president saves the club crest', () => {
  it('saves a first crest, exactly as the validator made it, on that club only', async () => {
    const { club, president } = await f.makeClub();
    const other = await f.makeClub();

    expect(await save(club, president)).toEqual({ ok: true, document: testCrest() });

    expect(await storedCrest(club)).toEqual(testCrest());
    expect(await storedCrest(other.club)).toBeNull();
    const own = await prisma.user.findUnique({ where: { id: president.id }, select: { stableCrest: true } });
    expect(own.stableCrest).toBeNull();
  });

  it('replaces the whole crest', async () => {
    const { club, president } = await makeClubWithCrest();
    const next = { ...testCrest(), emblem: null, bannerCut: 'tcut02' };

    expect((await save(club, president, next)).ok).toBe(true);

    expect(await storedCrest(club)).toEqual(next);
  });

  it('a crest the validator refuses changes nothing', async () => {
    const { club, president } = await makeClubWithCrest();

    const result = await save(club, president, { ...testCrest(), shape: 'nosuchid' });

    expect(result).toEqual({ ok: false, reason: 'unavailable', message: crestRefusals.unavailable });
    expect(await storedCrest(club)).toEqual(savedCrest());
  });

  it('keeps a retired part the club already holds, and refuses it when only the president does', async () => {
    const holding = await f.makeClub();
    const without = await makeClubWithCrest();
    const retired = { ...testCrest(), emblem: 'temb04' };
    await storeCrest(prisma, holding.club, retired);
    await prisma.user.update({ where: { id: without.president.id }, data: { stableCrest: retired } });
    const reshaped = { ...retired, shape: 'tshap2' };

    expect((await save(holding.club, holding.president, reshaped)).ok).toBe(true);
    expect(await storedCrest(holding.club)).toEqual(reshaped);

    expect(await save(without.club, without.president, reshaped)).toMatchObject({ reason: 'unavailable' });
    expect(await storedCrest(without.club)).toEqual(savedCrest());
  });
});

describe('nobody else saves it, and nothing is written', () => {
  it.each([
    ['a member', ({ member }) => member],
    ['an outsider', () => f.makePlayer('outsider')],
    ["another club's president", async () => (await f.makeClub()).president],
    [
      'a player the club row names as leader without the role',
      async ({ club, member }) => {
        await prisma.club.update({ where: { id: club.id }, data: { leaderId: member.id } });
        return member;
      },
    ],
    [
      'a president who handed the club over',
      async ({ club, president, member }) => {
        expect((await handOver(club, president, member)).status).toBe(200);
        return president;
      },
    ],
  ])('%s is refused', async (_who, pick) => {
    const made = await makeClubWithCrest('member');
    const player = await pick(made);

    expect(await save(made.club, player)).toEqual(notPresident);

    expect(await storedCrest(made.club)).toEqual(savedCrest());
  });

  it('a president who lost the monthly vote is refused, and the winner saves', async () => {
    const { club, president, winner } = await makeClubWithCrest('winner');
    const election = await f.makeVote(club, [[winner, [winner]]]);
    expect(await decideClubElection(election.id, new Date())).toBe('won');

    expect(await save(club, president)).toEqual(notPresident);
    expect(await storedCrest(club)).toEqual(savedCrest());

    expect((await save(club, winner)).ok).toBe(true);
    expect(await storedCrest(club)).toEqual(testCrest());
  });

  it('an unknown club gets the same answer', async () => {
    const player = await f.makePlayer('seeker');
    expect(await save({ id: unknownClubId }, player)).toEqual(notPresident);
  });
});

describe('a hand-over beside a save, both held at the Club lock', () => {
  const clubRow = club => tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${club.id} FOR NO KEY UPDATE`;

  /** Queue `first`, then `second`, behind `lock`, each seen waiting; release; both answers. */
  async function inOrder(lock, first, second) {
    const barrier = await holdLock(barrierClient, lock);
    const inFlight = [];
    let settled;
    try {
      inFlight.push(first());
      await barrier.waitForQueued(1);
      inFlight.push(second());
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
      settled = await Promise.allSettled(inFlight);
    }
    return settled.map(({ value, reason }) => {
      if (reason) {
        throw reason;
      }
      return value;
    });
  }

  it('save first: it is saved, then the club changes hands', async () => {
    const { club, president, heir } = await makeClubWithCrest('heir');

    const [saved, handed] = await inOrder(
      clubRow(club),
      () => save(club, president),
      () => handOver(club, president, heir),
    );

    expect([saved.ok, handed.status]).toEqual([true, 200]);
    expect(await storedCrest(club)).toEqual(testCrest());
    expect((await f.leadershipOf(club)).presidents).toEqual([heir.id]);
  }, 60_000);

  it('hand-over first: the old president is refused and the crest stays', async () => {
    const { club, president, heir } = await makeClubWithCrest('heir');

    const [handed, saved] = await inOrder(
      clubRow(club),
      () => handOver(club, president, heir),
      () => save(club, president),
    );

    expect(handed.status).toBe(200);
    expect(saved).toEqual(notPresident);
    expect(await storedCrest(club)).toEqual(savedCrest());
    expect((await f.leadershipOf(club)).presidents).toEqual([heir.id]);
  }, 60_000);

  it('a save that waited reads the crest stored while it waited', async () => {
    const { club, president } = await makeClubWithCrest();
    const retired = { ...testCrest(), emblem: 'temb04' };
    const reshaped = { ...retired, shape: 'tshap2' };
    // The holder writes the retired emblem and holds the row: only a read behind the lock sees it.
    const barrier = await holdLock(barrierClient, tx => storeCrest(tx, club, retired));
    const saving = save(club, president, reshaped);
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
      await Promise.allSettled([saving]);
    }

    expect((await saving).ok).toBe(true);
    expect(await storedCrest(club)).toEqual(reshaped);
  }, 60_000);
});

describe('PUT /api/v1/crest/clubs/:clubId', () => {
  let made;
  let president;
  let member;
  let outsider;

  async function signIn(player) {
    const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    return { token, csrf };
  }

  const put = (clubId, session, body = testCrest()) =>
    request(app)
      .put(`/api/v1/crest/clubs/${clubId}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${session.token}`)
      .set('Cookie', session.csrf.cookieHeader)
      .set('X-CSRF-Token', session.csrf.csrfToken)
      .send(body);

  beforeAll(async () => {
    made = await makeClubWithCrest('member');
    president = await signIn(made.president);
    member = await signIn(made.member);
    outsider = await signIn(await f.makePlayer('outsider'));
  }, 30_000);

  afterEach(async () => {
    expect(await storedCrest(made.club)).toEqual(savedCrest());
  });

  it('tells the president the workshop is closed (409)', async () => {
    const res = await put(made.club.id, president);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ success: false, message: crestRefusals.notOpen });
  });

  it.each([
    ['a member', () => put(made.club.id, member)],
    ['an outsider', () => put(made.club.id, outsider)],
    ['a member with a body that makes no sense', () => put(made.club.id, member, { crestUrl: 'x' })],
    ['anyone naming an unknown club', () => put(unknownClubId, president)],
  ])('refuses %s with 403 before it looks at the workshop', async (_who, send) => {
    const res = await send();
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ success: false, message: notPresident.message });
  });

  it.each(['abc', '0', '-1', '1.5', '2147483648'])('refuses the club id %s with 400', async clubId => {
    const res = await put(clubId, president);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: "That club can't be found" });
  });

  it('needs a signed-in player, the CSRF token and a body of at most 2 KB', async () => {
    const path = `/api/v1/crest/clubs/${made.club.id}`;
    // Valid signed-out CSRF credentials, so only the sign-in check can refuse this request.
    const anonymous = await fetchCsrf(app, { origin });
    const signedOut = await request(app)
      .put(path)
      .set('Origin', origin)
      .set('Cookie', anonymous.cookieHeader)
      .set('X-CSRF-Token', anonymous.csrfToken)
      .send(testCrest());
    expect(signedOut.status).toBe(401);
    expect(signedOut.body.message).not.toBe(notPresident.message);

    const noCsrf = await request(app)
      .put(path)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${president.token}`)
      .send(testCrest());
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.message).not.toBe(notPresident.message);

    const tooLong = await put(made.club.id, president, { ...testCrest(), pad: 'x'.repeat(3000) });
    expect(tooLong.status).toBe(413);
  });
});
