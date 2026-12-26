/**
 * A Premium player's one job, changeable every 4 weeks (Equoria-1q1bz.1; Q-DESK-978, Q-DESK-1046 A).
 * Real rows in the test database; the race tests hold a row with a second client.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { playerJobList } from '../playerJobList.mjs';
import {
  choosePlayerJob,
  holdsJob,
  jobHoldersWhere,
  PlayerJobRefusedError,
  readPlayerJob,
} from '../services/playerJobs.mjs';

const rows = schemaRows('playerJobs');
const barrierClient = createBarrierClient();

afterAll(async () => {
  await barrierClient.$disconnect();
  await rows.cleanUp();
});

/** This suite's own open jobs, whichever ones the game has opened. Farrier stays closed. */
const jobs = playerJobList.map(entry => ({
  ...entry,
  open: ['herbalist', 'competitor', 'trainer'].includes(entry.key),
}));
const refusal = (code, status, message, extra = {}) =>
  expect.objectContaining({ name: 'PlayerJobRefusedError', code, status, message, ...extra });
const tooSoon = (words, canChooseFrom) =>
  refusal('tooSoon', 409, `You can choose again on ${words}.`, { canChooseFrom });
const premiumNeeded = refusal('premiumNeeded', 403, 'The trades are for Premium players.');
const notOpenYet = refusal('notOpenYet', 409, 'This trade is not open yet.');
const unknownJob = refusal('unknownJob', 400, 'There is no such trade.');

const justBefore = date => new Date(date.getTime() - 1);
const dayMs = 86_400_000;
const daysAgo = days => new Date(Date.now() - days * dayMs);
const daysAhead = days => new Date(Date.now() + days * dayMs);

const premiumStart = new Date('2026-06-01T12:00:00Z');
const premiumEnd = new Date('2028-06-01T04:00:00Z');
const pickedAt = new Date('2026-12-22T17:00:00Z');
const day27End = new Date('2027-01-19T04:59:59.999Z');
const day28 = new Date('2027-01-19T05:00:00Z');

/** A new Premium player, holding `job` since `since` when one is named. */
async function member({ job, since = pickedAt, startsAt = premiumStart, endsAt = premiumEnd } = {}) {
  const { id: userId } = await rows.player();
  await prisma.premiumMembership.create({ data: { userId, level: 1, startsAt, endsAt, monthsGiven: 1 } });
  if (job) {
    await prisma.playerJob.create({ data: { userId, job, pickedAt: since } });
  }
  return userId;
}

const savedJob = userId => prisma.playerJob.findUnique({ where: { userId }, select: { job: true, pickedAt: true } });
const choose = (userId, job, now) => choosePlayerJob(userId, job, { jobs, now });

describe('the eight jobs', () => {
  it('are the ruled ones, by key and by the name players read', () => {
    expect(playerJobList.map(({ key, name }) => [key, name])).toEqual([
      ['seamstress', 'Seamstress'],
      ['leathersmith', 'Leathersmith'],
      ['herbalist', 'Herbalist'],
      ['farrier', 'Farrier'],
      ['competitor', 'Competitor'],
      ['breeder', 'Breeding Specialist'],
      ['veterinarian', 'Veterinarian'],
      ['trainer', 'Trainer'],
    ]);
  });

  it('each say whether they are open, and cannot be changed while the server runs', () => {
    expect(playerJobList.every(entry => typeof entry.open === 'boolean')).toBe(true);
    expect(Object.isFrozen(playerJobList) && playerJobList.every(Object.isFrozen)).toBe(true);
  });

  it('are the list a choice is judged by when no other is given', async () => {
    for (const { key, open } of playerJobList) {
      const userId = await member();
      const choice = choosePlayerJob(userId, key, { now: day28 });
      if (open) {
        await expect(choice).resolves.toMatchObject({ job: key });
      } else {
        await expect(choice).rejects.toEqual(notOpenYet);
      }
      expect(await savedJob(userId)).toEqual(open ? { job: key, pickedAt: day28 } : null);
    }
  });
});

describe('choosing', () => {
  it('saves a first job for that player only, and answers what the read answers', async () => {
    const userId = await member();
    const other = await member({ job: 'trainer' });

    const answer = await choose(userId, 'herbalist', pickedAt);

    expect(answer).toEqual({ premium: true, job: 'herbalist', canChooseFrom: day28 });
    expect(await readPlayerJob(prisma, userId, pickedAt)).toEqual(answer);
    expect(await savedJob(userId)).toEqual({ job: 'herbalist', pickedAt });
    expect(await savedJob(other)).toEqual({ job: 'trainer', pickedAt });
  });

  it('uses the real clock when no moment is given', async () => {
    const userId = await member({ startsAt: daysAgo(1), endsAt: daysAhead(30) });
    const before = Date.now();
    await choosePlayerJob(userId, 'herbalist', { jobs });
    const saved = (await savedJob(userId)).pickedAt.getTime();
    expect(saved).toBeGreaterThanOrEqual(before);
    expect(saved).toBeLessThanOrEqual(Date.now());
  });

  it.each([
    ['a wrong name', 'blacksmith'],
    ['a list', ['herbalist']],
    ['nothing', undefined],
    ['a name every object has', 'constructor'],
    ['the wrong case', 'Herbalist'],
  ])('refuses %s, even before asking about Premium', async (_what, job) => {
    const { id: ordinary } = await rows.player();
    await expect(choose(ordinary, job, day28)).rejects.toEqual(unknownJob);
    expect(await savedJob(ordinary)).toBeNull();
  });

  it('refuses a player who never had Premium, and one whose Premium ended', async () => {
    const { id: ordinary } = await rows.player();
    await expect(choose(ordinary, 'herbalist', day28)).rejects.toEqual(premiumNeeded);
    expect(await savedJob(ordinary)).toBeNull();

    const ended = await member({ job: 'herbalist', endsAt: day28 });
    // The job they already have, a new one and a closed one: Premium is asked first.
    for (const job of ['herbalist', 'competitor', 'farrier']) {
      await expect(choose(ended, job, day28)).rejects.toEqual(premiumNeeded);
    }
    expect(await savedJob(ended)).toEqual({ job: 'herbalist', pickedAt });
  });

  it('refuses a job that is not open, also inside the 4 weeks', async () => {
    const userId = await member({ job: 'herbalist' });
    await expect(choose(userId, 'farrier', day27End)).rejects.toEqual(notOpenYet);
    await expect(choose(userId, 'farrier', day28)).rejects.toEqual(notOpenYet);
    expect(await savedJob(userId)).toEqual({ job: 'herbalist', pickedAt });
  });

  it.each([
    ['inside the 4 weeks', 'herbalist', day27End, day28],
    ['after them', 'herbalist', day28, null],
    ['when that job is closed', 'farrier', day28, null],
  ])('changes nothing for the job already held, %s', async (_when, job, now, canChooseFrom) => {
    const userId = await member({ job });
    expect(await choose(userId, job, now)).toEqual({ premium: true, job, canChooseFrom });
    expect(await savedJob(userId)).toEqual({ job, pickedAt });
  });

  it('refuses instead of guessing when the moment is not a real one', async () => {
    const userId = await member();
    await expect(choose(userId, 'herbalist', new Date('not a date'))).rejects.toThrow(TypeError);
    expect(await savedJob(userId)).toBeNull();
  });
});

describe('the 4 weeks', () => {
  it.each([
    ['in winter', '2026-12-22T17:00:00Z', '2027-01-19T05:00:00Z', 'January 19'],
    // Picked late on March 1 in Eastern time, already March 2 in UTC; the clocks go forward March 14.
    ['when the clocks go forward', '2027-03-02T04:30:00Z', '2027-03-29T04:00:00Z', 'March 29'],
    ['when the clocks go back', '2027-10-20T04:10:00Z', '2027-11-17T05:00:00Z', 'November 17'],
  ])('end at midnight Eastern as day 28 begins, %s', async (_when, picked, opens, words) => {
    const [since, opensAt] = [new Date(picked), new Date(opens)];
    const userId = await member({ job: 'herbalist', since });

    const lastMoment = justBefore(opensAt);
    await expect(choose(userId, 'competitor', lastMoment)).rejects.toEqual(tooSoon(words, opensAt));
    expect(await savedJob(userId)).toEqual({ job: 'herbalist', pickedAt: since });
    expect((await readPlayerJob(prisma, userId, lastMoment)).canChooseFrom).toEqual(opensAt);
    expect((await readPlayerJob(prisma, userId, opensAt)).canChooseFrom).toBeNull();

    expect(await choose(userId, 'competitor', opensAt)).toMatchObject({ premium: true, job: 'competitor' });
    expect(await savedJob(userId)).toEqual({ job: 'competitor', pickedAt: opensAt });
  });

  it('refuse with an error a route can pass on', async () => {
    const userId = await member({ job: 'herbalist' });
    const error = await choose(userId, 'competitor', day27End).catch(reason => reason);
    expect(error).toBeInstanceOf(PlayerJobRefusedError);
    expect(error).toBeInstanceOf(Error);
  });
});

describe('reading the job', () => {
  it('answers no job for a member and for an ordinary player', async () => {
    const { id: ordinary } = await rows.player();
    expect(await readPlayerJob(prisma, await member(), day28)).toEqual({
      premium: true,
      job: null,
      canChooseFrom: null,
    });
    expect(await readPlayerJob(prisma, ordinary, day28)).toEqual({ premium: false, job: null, canChooseFrom: null });
  });

  it('still names the job, and its date, when Premium has ended', async () => {
    const userId = await member({ job: 'herbalist', endsAt: day27End });
    expect(await readPlayerJob(prisma, userId, day27End)).toEqual({
      premium: false,
      job: 'herbalist',
      canChooseFrom: day28,
    });
  });
});

describe('who holds a job', () => {
  it('ends with Premium, and comes back with it, keeping its date', async () => {
    const userId = await member({ job: 'herbalist', endsAt: day27End });
    expect(await holdsJob(prisma, userId, 'herbalist', justBefore(day27End))).toBe(true);
    expect(await holdsJob(prisma, userId, 'competitor', justBefore(day27End))).toBe(false);
    expect(await holdsJob(prisma, userId, 'herbalist', day27End)).toBe(false);

    await prisma.premiumMembership.update({ where: { userId }, data: { startsAt: day28, endsAt: premiumEnd } });
    expect(await holdsJob(prisma, userId, 'herbalist', day28)).toBe(true);
    expect(await savedJob(userId)).toEqual({ job: 'herbalist', pickedAt });
  });

  it('never waits for a player or job row another transaction has locked', async () => {
    const userId = await member({ job: 'herbalist' });
    const barrier = await holdLock(barrierClient, async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      await tx.playerJob.update({ where: { userId }, data: { job: 'trainer' } });
    });
    try {
      // A read that locks would hang here, because the barrier opens only afterwards.
      expect(await holdsJob(prisma, userId, 'herbalist', day28)).toBe(true);
      expect((await readPlayerJob(prisma, userId, day28)).job).toBe('herbalist');
    } finally {
      await barrier.release();
    }
  });

  describe('as a list of players', () => {
    const people = {};

    beforeAll(async () => {
      people.herbalist = await member({ job: 'herbalist' });
      people.ending = await member({ job: 'herbalist', endsAt: day28 });
      people.competitor = await member({ job: 'competitor' });
      people.jobless = await member();
      people.neverPremium = (await rows.player()).id;
      await prisma.playerJob.create({ data: { userId: people.neverPremium, job: 'herbalist', pickedAt } });
    });

    it.each([
      ['before one Premium ends', day27End, ['herbalist', 'ending']],
      ['from the moment it ends', day28, ['herbalist']],
    ])('gives the players who hold it, %s', async (_when, now, expected) => {
      const everyone = Object.values(people);
      const listed = await prisma.user.findMany({
        where: { id: { in: everyone }, ...jobHoldersWhere('herbalist', now) },
        select: { id: true },
      });
      const holding = [];
      for (const userId of everyone) {
        if (await holdsJob(prisma, userId, 'herbalist', now)) {
          holding.push(userId);
        }
      }
      const wanted = expected.map(who => people[who]).sort();
      expect(listed.map(user => user.id).sort()).toEqual(wanted);
      expect(holding.sort()).toEqual(wanted);
    });
  });

  it.each([['blacksmith'], [['herbalist']], [undefined]])('throws for the unknown job %p', async job => {
    await expect(holdsJob(prisma, await member(), job, day28)).rejects.toThrow(RangeError);
    expect(() => jobHoldersWhere(job, day28)).toThrow(RangeError);
  });

  it('throws when no moment is given, holder or not', async () => {
    await expect(holdsJob(prisma, await member({ job: 'herbalist' }), 'herbalist')).rejects.toThrow(TypeError);
    await expect(holdsJob(prisma, await member(), 'herbalist')).rejects.toThrow(TypeError);
    expect(() => jobHoldersWhere('herbalist')).toThrow(TypeError);
  });
});

describe('choosing while something else happens', () => {
  // FOR UPDATE, so that a new row's foreign key waits here too: a choice that forgets its own lock
  // still queues, and shows the fault itself.
  const holdPlayer = userId =>
    holdLock(barrierClient, tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`);

  /** Sends the choices while `barrier` is held; `during` runs once they all wait behind it. */
  async function chooseBehind(barrier, choices, during = async () => {}) {
    const inFlight = Promise.allSettled(choices.map(send => send()));
    try {
      await barrier.waitForQueued(choices.length);
      // Whatever `during` stamps must be later than a clock read before the wait, not the same
      // millisecond, or a choice that reads the clock too early could pass by luck.
      await new Promise(resolve => setTimeout(resolve, 10));
      await during();
    } finally {
      await barrier.release();
    }
    return inFlight;
  }

  it.each([
    ['first jobs', undefined],
    ['changes on day 28', 'trainer'],
  ])('leaves one of two different %s sent at once', async (_what, job) => {
    const userId = await member({ job });
    const wanted = ['herbalist', 'competitor'];

    const results = await chooseBehind(
      await holdPlayer(userId),
      wanted.map(key => () => choose(userId, key, day28)),
    );

    const winners = wanted.filter((_key, i) => results[i].status === 'fulfilled');
    expect(winners).toHaveLength(1);
    const { reason } = results.find(result => result.status === 'rejected');
    expect(reason).toEqual(tooSoon('February 16', new Date('2027-02-16T05:00:00Z')));
    expect(await savedJob(userId)).toEqual({ job: winners[0], pickedAt: day28 });
  });

  it('answers a double press as chosen, twice', async () => {
    const userId = await member();
    const press = () => choose(userId, 'herbalist', day28);
    const results = await chooseBehind(await holdPlayer(userId), [press, press]);
    const chosen = { premium: true, job: 'herbalist', canChooseFrom: new Date('2027-02-16T05:00:00Z') };
    expect(results.map(result => result.value)).toEqual([chosen, chosen]);
  });

  it('is refused when Premium is ended while the choice waits', async () => {
    const userId = await member({ startsAt: daysAgo(1), endsAt: daysAhead(30) });
    const [result] = await chooseBehind(
      await holdPlayer(userId),
      [() => choosePlayerJob(userId, 'herbalist', { jobs })],
      async () => {
        const now = new Date();
        await prisma.premiumMembership.update({ where: { userId }, data: { endsAt: now, endedAt: now } });
      },
    );
    expect(result.reason).toEqual(premiumNeeded);
    expect(await savedJob(userId)).toBeNull();
  });

  it('is saved when Premium is given while the choice waits', async () => {
    const { id: userId } = await rows.player();
    // The weaker lock: the new membership's foreign key must get past it.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`,
    );
    const [result] = await chooseBehind(barrier, [() => choosePlayerJob(userId, 'herbalist', { jobs })], () =>
      prisma.premiumMembership.create({
        data: { userId, level: 1, startsAt: new Date(), endsAt: daysAhead(30), monthsGiven: 1 },
      }),
    );
    expect(result.value).toMatchObject({ premium: true, job: 'herbalist' });
    expect((await savedJob(userId)).job).toBe('herbalist');
  });

  // The outage tool moves the date without locking the player, so only the job row can stop this.
  it('keeps a date an outage repair is moving, and is refused by it', async () => {
    const userId = await member({ job: 'herbalist' });
    const movedTo = new Date(pickedAt.getTime() + 5 * dayMs);
    const barrier = await holdLock(barrierClient, tx =>
      tx.playerJob.update({ where: { userId }, data: { pickedAt: movedTo } }),
    );

    const [result] = await chooseBehind(barrier, [() => choose(userId, 'competitor', day28)]);

    expect(result.reason).toEqual(tooSoon('January 24', new Date('2027-01-24T05:00:00Z')));
    expect(await savedJob(userId)).toEqual({ job: 'herbalist', pickedAt: movedTo });
  });
});
