/**
 * Equoria-ay5wq and Equoria-o9d15: a Prestige ledger row keeps who owned the horse when the
 * show ran, every club that player was in then (longest membership first) and when it ran.
 * A ledger row is never rewritten, so a payout that comes late must copy what the run saved and
 * never read it again: a sale, a club left or joined, or a new month in between changes nothing.
 *
 * What a run before this change did not save stays NULL, "not known". An empty list says "in no
 * club". Real executors, real routes, real database, no mocks.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { runHeldParade } from '../services/paradeShowRun.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { brokenGaits, createRunOwnerFixtures, ledgerOf, stagedOf, wholeGaits } from './helpers/runOwnerFixtures.mjs';
import { createRunFactsFixtures, expectedFacts, runFactsOf, wholeLedgerOf } from './helpers/runFactsFixtures.mjs';

const prefix = 'TestFixture-ay5wq';
const everyKind = ['ridden', 'club', 'parade', 'conformation'];
const intMax = 2147483647;
const dayMs = 24 * 60 * 60 * 1000;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
// The last night of one quarter and the first morning of the next, Eastern time.
const march31 = new Date('2099-03-31T23:30:00-04:00');
const april1 = new Date('2099-04-01T03:00:00-04:00');

const fx = createRunOwnerFixtures(prefix);
const { makeClubs, memberSince, join, leave, moveClub, pagesOf } = createRunFactsFixtures(fx, prefix);
const barrierClient = createBarrierClient();
/** Two clubs no show belongs to, shared by the tests: players only pass through them. */
let clubA;
let clubB;

beforeAll(async () => {
  [clubA, clubB] = await makeClubs(2);
}, 60000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  try {
    await fx.cleanup();
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

const setGaits = (horse, gaitScores) => prisma.horse.update({ where: { id: horse.id }, data: { gaitScores } });
const setEarnings = (horse, totalEarnings) => prisma.horse.update({ where: { id: horse.id }, data: { totalEarnings } });
const setShow = (show, data) => prisma.show.update({ where: { id: show.id }, data });
const loseEntry = (show, horse) => prisma.showEntry.deleteMany({ where: { showId: show.id, horseId: horse.id } });
const after = (date, days) => new Date(date.getTime() + days * dayMs);

/** Make a due show a Qualifier the game holds: no host, a class and a key of its own. */
const makeQualifier = show =>
  setShow(show, {
    hostUserId: null,
    createdByUserId: null,
    prestigeEventClass: 'qualifier',
    prestigeOccurrenceKey: `qualifier/${prefix}-${show.id}/${show.kind}`,
  });

/**
 * The five horses earned the Prestige and the prizes they always did: a field of five owners at
 * level 1, and the whole 1,000 coins shared 500, 300 and 200.
 */
async function expectUsualAwards(show, { qualifier = false, prizes = [500, 300, 200, 0, 0] } = {}) {
  const awards = qualifier ? [14, 8, 5, 0, 0] : [10, 6, 4, 0, 0];
  expect(await ledgerOf(show.id)).toEqual(
    show.horses.map((horse, i) => ({
      horseId: horse.id,
      placement: i + 1,
      fieldSize: 5,
      distinctOwnerCount: 5,
      prestigeValid: true,
      prestigeAwarded: awards[i],
    })),
  );
  const results = await prisma.competitionResult.findMany({
    where: { showId: show.id },
    orderBy: { placement: 'asc' },
  });
  expect(results.map(r => [r.entrantUserId, Number(r.prizeWon ?? 0)])).toEqual(
    show.players.map((player, i) => [player.id, prizes[i]]),
  );
}

/** After the run: the winner's owner changes club and sells the horse to a player in club B. */
async function changeEverything(show, owner, horse) {
  await moveClub(owner, clubA, clubB);
  const buyer = await fx.makePlayer(100);
  await join(buyer, clubB);
  await fx.buy(buyer, horse);
}

/** The ranking a crashed claim leaves on an open show; `factsOf(i)` are the run facts it saved. */
const rankingWith = (show, factsOfHorse) =>
  show.horses.map((horse, i) => ({
    horseId: horse.id,
    userId: show.players[i % show.players.length].id,
    horseName: horse.name,
    score: 100 - i,
    placement: i + 1,
    riderId: null,
    ...factsOfHorse(i),
  }));

/** Every horse's owner and clubs as they are when nobody but player 0 is in a club. */
const unchanged = (show, clubsOfFirst) => show.players.map((p, i) => [p.id, i === 0 ? clubsOfFirst : []]);

describe('what a settled show writes', () => {
  it.each(everyKind)(
    '%s: the owner at the run, all their clubs longest first, and the time of the run',
    async kind => {
      const show = await fx.dueShow(kind);
      const [solo, oneClub, manyClubs, seller, former] = show.players;
      const [later, twinHigh, oldest] = await makeClubs(3);
      await join(oneClub, clubA);
      // Not the order of the club ids, nor of the joins; two that began together go by join.
      await memberSince(manyClubs, twinHigh, new Date('2026-05-01T12:00:00Z'));
      await memberSince(manyClubs, later, new Date('2026-05-01T12:00:00Z'));
      await memberSince(manyClubs, oldest, new Date('2026-01-01T12:00:00Z'));
      // Sold between entry and run: the buyer's clubs count, not the seller's.
      await join(seller, clubA);
      const buyer = await fx.makePlayer(100);
      await join(buyer, clubB);
      await fx.buy(buyer, show.horses[3]);
      // Nobody owns the last horse at the run; its entrant's club does not count.
      await join(former, clubA);
      await prisma.horse.update({ where: { id: show.horses[4].id }, data: { userId: null } });

      const ranAt = new Date();
      expect(await fx.runShow(show, ranAt)).toBeNull();
      const facts = expectedFacts(show, ranAt, [
        [solo.id, []],
        [oneClub.id, [clubA]],
        [manyClubs.id, [oldest, twinHigh, later]],
        [buyer.id, [clubB]],
        [null, []],
      ]);
      expect(await runFactsOf(show.id)).toEqual(facts);

      // None of it reaches a player.
      const results = await prisma.competitionResult.findMany({ where: { showId: show.id } });
      expect(results).toHaveLength(5);
      expect(JSON.stringify(results)).not.toMatch(/runOwner|ranAt/);
      expect(await pagesOf(solo, show.id, show.horses[0].id)).not.toMatch(/runOwner|ranAt/);

      // Leaving, joining and running it again change no column of any row.
      const before = await wholeLedgerOf(show.id);
      await moveClub(oneClub, clubA, clubB);
      await join(solo, clubA);
      await fx.runShow(show, after(ranAt, 1));
      expect(await wholeLedgerOf(show.id)).toEqual(before);
    },
    120000,
  );

  it('the database keeps "in no club" apart from "not known"', async () => {
    const show = await fx.dueShow('ridden', { horses: 2, entrants: 2 });
    const ranking = rankingWith(show, i =>
      i === 0 ? { runOwnerUserId: show.players[0].id, runOwnerClubIds: [] } : {},
    );
    await setShow(show, { stagedOrdering: ranking });
    expect(await fx.runShow(show)).toBeNull();
    const horsesWhere = async runOwnerClubIds =>
      (await prisma.horsePrestigeEvent.findMany({ where: { showId: show.id, runOwnerClubIds } })).map(e => e.horseId);
    expect(await horsesWhere({ isEmpty: true })).toEqual([show.horses[0].id]);
    expect(await horsesWhere({ equals: null })).toEqual([show.horses[1].id]);
  }, 120000);
});

describe('a payout that comes after the run', () => {
  it.each([
    ['ridden', false],
    ['club', false],
    ['parade', false],
    ['ridden', true],
  ])(
    '%s (Qualifier: %s): shown on March 31 and paid on April 1, it keeps March 31',
    async (kind, qualifier) => {
      const show = await fx.dueShow(kind);
      const [owner] = show.players;
      await join(owner, clubA);
      if (qualifier) {
        await makeQualifier(show);
      }
      // The winner's payout fails at its winnings, after its ledger insert, and rolls back.
      await setEarnings(show.horses[0], intMax);
      expect(await fx.runShow(show, march31)).not.toBeNull();
      const paidThatNight = await wholeLedgerOf(show.id);
      expect(paidThatNight).toHaveLength(4);

      await changeEverything(show, owner, show.horses[0]);
      await setEarnings(show.horses[0], 0);
      expect(await fx.runShow(show, april1)).toBeNull();
      const facts = expectedFacts(show, march31, unchanged(show, [clubA]));
      expect(await runFactsOf(show.id)).toEqual(facts);

      const all = await wholeLedgerOf(show.id);
      expect(all.slice(0, 4)).toEqual(paidThatNight);
      const winner = all[4].row;
      expect(new Date(`${winner.settledAt}Z`)).toEqual(april1);
      expect(winner.eventClass).toBe(qualifier ? 'qualifier' : 'regular');
      await expectUsualAwards(show, { qualifier });

      expect(await fx.runShow(show, after(april1, 1))).toBeNull();
      expect(await wholeLedgerOf(show.id)).toEqual(all);
    },
    120000,
  );

  it.each([
    ['parade', false],
    ['conformation', false],
    ['conformation', true],
  ])(
    '%s (Qualifier: %s): held twice and released days later, it keeps the first night',
    async (kind, qualifier) => {
      const show = await fx.dueShow(kind);
      const [owner] = show.players;
      await join(owner, clubA);
      if (qualifier) {
        await makeQualifier(show);
      }
      await setGaits(show.horses[3], brokenGaits);
      expect(await fx.runShow(show, march31)).toBeNull();
      await changeEverything(show, owner, show.horses[0]);
      expect(await fx.runShow(show, april1)).toBeNull(); // still broken: held again
      expect(await ledgerOf(show.id)).toHaveLength(0);

      await setGaits(show.horses[3], wholeGaits);
      expect(await fx.runShow(show, after(april1, 2))).toBeNull();
      expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, march31, unchanged(show, [clubA])));
      const results = await prisma.competitionResult.findMany({ where: { showId: show.id } });
      expect(JSON.stringify(results.map(r => r.scoreInputs))).not.toMatch(/runOwner|ranAt/);
      await expectUsualAwards(show, { qualifier, ...(kind === 'conformation' ? { prizes: [0, 0, 0, 0, 0] } : {}) });
    },
    120000,
  );

  it("the owner's Run Show keeps what its first test run saved", async () => {
    const show = await fx.dueShow('ridden');
    const [owner] = show.players;
    await join(owner, clubA);
    await setShow(show, { status: 'quarantined' });
    const actor = { id: (await fx.makePlayer()).id, role: 'owner' };
    const testRun = now => testRunQuarantinedShow(show.id, { actor, now, scoreRng: () => 0.5 });
    expect(await testRun(march31)).toMatchObject({ passed: true });
    expect(await ledgerOf(show.id)).toHaveLength(0);

    await changeEverything(show, owner, show.horses[0]);
    expect(await testRun(april1)).toMatchObject({ passed: true });
    await runQuarantinedShow(show.id, { actor, now: april1 });
    expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, march31, unchanged(show, [clubA])));
  }, 120000);
});

describe('a crashed run whose ranking has to be scored again', () => {
  it('a released Parade that lost an entry keeps the run night', async () => {
    const show = await fx.dueShow('parade', { horses: 6, entrants: 6 });
    const [owner] = show.players;
    await join(owner, clubA);
    await setGaits(show.horses[3], brokenGaits);
    expect(await fx.runShow(show, march31)).toBeNull();
    await setGaits(show.horses[3], wholeGaits);
    // Released and ranked, then the process dies; the reaper reopens the show.
    expect(await runHeldParade(show.id, { now: april1, scoreRng: () => 0.5 })).toMatchObject({ status: 'ready' });
    await setShow(show, { status: 'open', claimedAt: null });
    await loseEntry(show, show.horses[5]);
    await changeEverything(show, owner, show.horses[0]);

    expect(await fx.runShow(show, after(april1, 1))).toBeNull();
    const facts = expectedFacts(show, march31, unchanged(show, [clubA]).slice(0, 5));
    expect(await runFactsOf(show.id)).toEqual(facts);
  }, 120000);

  it.each(['nightly', "the owner's test run"])(
    '%s: a show that lost an entry keeps what the crashed run saved, gaps included',
    async path => {
      const show = await fx.dueShow('ridden');
      const ownerAtRun = await fx.makePlayer();
      // Horse 0 was saved whole, horse 1 before clubs and time were, the others in no club.
      const saved = [
        { runOwnerUserId: ownerAtRun.id, runOwnerClubIds: [clubB, clubA], ranAt: march31.toISOString() },
        { runOwnerUserId: show.players[1].id },
        { runOwnerUserId: null, runOwnerClubIds: [], ranAt: march31.toISOString() },
        { runOwnerUserId: show.players[3].id, runOwnerClubIds: [], ranAt: march31.toISOString() },
      ];
      const quarantined = path !== 'nightly';
      await setShow(show, {
        stagedOrdering: rankingWith(show, i => saved[i] ?? saved[3]),
        ...(quarantined ? { status: 'quarantined' } : {}),
      });
      await loseEntry(show, show.horses[4]);
      if (quarantined) {
        const actor = { id: (await fx.makePlayer()).id, role: 'owner' };
        expect(await testRunQuarantinedShow(show.id, { actor, now: april1, scoreRng: () => 0.5 })).toMatchObject({
          passed: true,
        });
        await runQuarantinedShow(show.id, { actor, now: april1 });
      } else {
        expect(await fx.runShow(show, april1)).toBeNull();
      }
      expect(await runFactsOf(show.id)).toEqual(
        saved.map((facts, i) => ({
          horseId: show.horses[i].id,
          runOwnerId: facts.runOwnerUserId,
          runOwnerClubIds: facts.runOwnerClubIds ?? null,
          ranAt: facts.ranAt ?? null,
        })),
      );
    },
    120000,
  );

  it.each([
    ['is an object', () => ({ kind: 'somethingElse', entries: [] })],
    ['holds members that are no records', () => [null, 7, 'x']],
    [
      'saved the owner of only some horses',
      show =>
        rankingWith(show, i =>
          i < 4 ? { runOwnerUserId: show.players[4].id, runOwnerClubIds: [clubB], ranAt: march31.toISOString() } : {},
        ).slice(0, 4),
    ],
  ])(
    'a saved ranking that %s: owners, clubs and time are all read at the new run, never a mix',
    async (_why, staged) => {
      const show = await fx.dueShow('ridden');
      await join(show.players[0], clubA);
      await setShow(show, { stagedOrdering: staged(show) });
      expect(await fx.runShow(show, april1)).toBeNull();
      expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, april1, unchanged(show, [clubA])));
    },
    120000,
  );
});

describe('a show that ran before this was saved', () => {
  it.each([
    ['no owner', false],
    ['only the owner', true],
  ])(
    'a crashed ranking with %s settles, and the rest stays not known',
    async (_what, ownerSaved) => {
      const show = await fx.dueShow('ridden');
      await join(show.players[0], clubA);
      const ranking = rankingWith(show, i => (ownerSaved ? { runOwnerUserId: show.players[i].id } : {}));
      await setShow(show, { stagedOrdering: ranking });
      expect(await fx.runShow(show, april1)).toBeNull();
      const facts = show.players.map(p => [ownerSaved ? p.id : null, null]);
      expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, null, facts));
      expect(await stagedOf(show.id)).toBeNull();
    },
    120000,
  );

  it.each([
    ['parade', ['runOwnerClubIds'], show => show.players.map(p => [p.id, null])],
    ['conformation', ['runOwnerClubIds'], show => show.players.map(p => [p.id, null])],
    ['conformation', ['runOwnerUserId', 'runOwnerClubIds'], show => show.players.map(() => [null, null])],
  ])(
    'a held %s without %j keeps its night, and guesses nothing',
    async (kind, missing, factsFor) => {
      const show = await fx.dueShow(kind);
      await join(show.players[0], clubA);
      await setGaits(show.horses[3], brokenGaits);
      expect(await fx.runShow(show, march31)).toBeNull();
      const hold = await stagedOf(show.id);
      const entries = hold.entries.map(entry =>
        Object.fromEntries(Object.entries(entry).filter(([key]) => !missing.includes(key))),
      );
      await setShow(show, { stagedOrdering: { ...hold, entries } });
      await setGaits(show.horses[3], wholeGaits);
      expect(await fx.runShow(show, april1)).toBeNull();
      expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, march31, factsFor(show)));
    },
    120000,
  );
});

describe('at the moment of the run', () => {
  it.each(['ridden', 'conformation'])(
    '%s: a late entry is recorded with the field it joins, all at one time',
    async kind => {
      const show = await fx.dueShow(kind, { horses: 4, entrants: 4 });
      const late = await fx.makePlayer();
      await join(late, clubB);
      const horse = await fx.makeHorse(late, 20);
      const barrier = await holdLock(barrierClient, async tx => {
        await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR UPDATE`;
        await fx.enter(kind, show.id, late, horse, tx);
      });
      let running;
      try {
        running = fx.runShow(show, march31);
        await barrier.waitForQueued(1);
      } finally {
        await barrier.release();
      }
      expect(await running).toBeNull();
      const field = { horses: [...show.horses, horse] };
      const facts = [...show.players.map(p => [p.id, []]), [late.id, [clubB]]];
      expect(await runFactsOf(show.id)).toEqual(expectedFacts(field, march31, facts));
    },
    120000,
  );

  it.each(everyKind)(
    '%s: players leave and join while it is being paid; nobody waits, and the run keeps its clubs',
    async kind => {
      const show = await fx.dueShow(kind);
      const [leaver, joiner] = show.players;
      await join(leaver, clubA);
      // The settlement has run the show and waits for the first horse it pays.
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ANY(${show.horses.map(h => h.id)}) FOR UPDATE`,
      );
      let running;
      try {
        running = fx.runShow(show, march31);
        await barrier.waitForQueued(1);
        // The real routes answer while the settlement still holds its rows.
        await leave(leaver, clubA);
        await join(joiner, clubB);
      } finally {
        await barrier.release();
      }
      expect(await running).toBeNull();
      expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, march31, unchanged(show, [clubA])));
    },
    120000,
  );

  it.each(['ridden', 'parade', 'conformation'])(
    '%s: the run does not wait for a join or a leave that is not finished, and counts neither',
    async kind => {
      const show = await fx.dueShow(kind);
      const [leaver, joiner] = show.players;
      await join(leaver, clubA);
      const barrier = await holdLock(barrierClient, async tx => {
        // The rows and the order leaveMembership and joinClub take.
        await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${clubA} FOR UPDATE`;
        await tx.clubMembership.delete({ where: { clubIdUserId: { clubId: clubA, userId: leaver.id } } });
        await tx.clubMembership.create({ data: { clubId: clubB, userId: joiner.id, role: 'member' } });
      });
      try {
        expect(await fx.runShow(show, march31)).toBeNull();
        expect(await runFactsOf(show.id)).toEqual(expectedFacts(show, march31, unchanged(show, [clubA])));
      } finally {
        await barrier.release();
      }
    },
    120000,
  );
});
