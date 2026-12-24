/**
 * Equoria-vc855: the Prestige five-owner check counts who OWNS each horse when the show
 * runs (bible vol 13, "Prestige validity rule" [LOCKED]: at least 5 competing horses owned
 * by at least 5 different owners at run time; Q-DESK-767), not who entered it.
 *
 * Horses are bought through the real marketplace purchase between entry and run, between
 * run and payout, and at the moment of the run. Prizes, results, player XP and weekly tasks
 * stay with the player who entered (ruling q256, Q-DESK-950). Real executors, real DB.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { readWeeklyTaskProgress } from '../../events/index.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { brokenGaits, createRunOwnerFixtures, ledgerOf, stagedOf, wholeGaits } from './helpers/runOwnerFixtures.mjs';

const everyKind = ['ridden', 'club', 'parade', 'conformation'];
const intMax = 2147483647;
const dayMs = 24 * 60 * 60 * 1000;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const themeMonthKey = '2099-05';
const weekKey = '2099-05-04';
const weeklyRunAt = new Date('2099-05-06T12:00:00-04:00');

const fx = createRunOwnerFixtures('TestFixture-vc855');
const barrierClient = createBarrierClient();
const setIds = [];

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'TFvc855-theme' },
  });
  const set = await makeWeeklySet(prisma, {
    themeId: theme.id,
    weekKey,
    unlockCount: 1,
    entries: [['topThreeFinish', 5]],
  });
  setIds.push(set.id);
}, 60000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  try {
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey });
    await fx.cleanup();
  } finally {
    await barrierClient.$disconnect();
  }
}, 120000);

/** Every placed horse has one ledger row, all with this count and verdict. */
async function expectLedger(show, { owners, valid, horses = 5 }) {
  const rows = await ledgerOf(show.id);
  expect(rows).toHaveLength(horses);
  expect([...new Set(rows.map(r => `${r.fieldSize} horses, ${r.distinctOwnerCount} owners`))]).toEqual([
    `${horses} horses, ${owners} owners`,
  ]);
  expect(rows.map(r => r.prestigeValid)).toEqual(rows.map(() => valid));
  expect(rows.map(r => r.prestigeAwarded)).toEqual(rows.map((_, i) => (valid ? ([10, 6, 4][i] ?? 0) : 0)));
  return rows;
}

const setGaits = (horse, gaitScores) => prisma.horse.update({ where: { id: horse.id }, data: { gaitScores } });
const setEarnings = (horse, totalEarnings) => prisma.horse.update({ where: { id: horse.id }, data: { totalEarnings } });
/** Make the run that left the show half-settled an hour old, so recovery takes it. */
const letGracePass = show =>
  prisma.show.update({ where: { id: show.id }, data: { executedAt: new Date(Date.now() - 60 * 60 * 1000) } });

/** The staged JSON as the code before Equoria-vc855 wrote it: no owner at the run. */
const withoutRunOwner = members => members.map(({ runOwnerUserId: _owner, ...member }) => member);

describe('a sale between entry and run', () => {
  it.each(everyKind)(
    '%s: one entrant buys a second horse of the field, so five entrants are four owners',
    async kind => {
      const show = await fx.dueShow(kind);
      await fx.buy(show.players[0], show.horses[1]);
      expect(await fx.runShow(show)).toBeNull();
      await expectLedger(show, { owners: 4, valid: false });
    },
    120000,
  );

  it.each(everyKind)(
    '%s: a sale to a fifth owner makes the class valid, and the entrant keeps everything the finish pays',
    async kind => {
      const show = await fx.dueShow(kind, { horses: 5, entrants: 4 });
      const [entrant] = show.players;
      const buyer = await fx.makePlayer(100);
      await fx.buy(buyer, show.horses[0]);
      const read = id => prisma.user.findUnique({ where: { id }, select: { money: true, xp: true, level: true } });
      const [entrantBefore, buyerBefore] = [await read(entrant.id), await read(buyer.id)];

      expect(await fx.runShow(show, weeklyRunAt)).toBeNull();
      const [winner] = await expectLedger(show, { owners: 5, valid: true });
      expect(winner.horseId).toBe(show.horses[0].id);

      const result = await prisma.competitionResult.findUnique({
        where: { showIdHorseId: { showId: show.id, horseId: winner.horseId } },
      });
      expect(result).toMatchObject({ entrantUserId: entrant.id, placement: 1 });
      // The owner at the run is evidence for Prestige only: it is not in the stored score inputs.
      expect(JSON.stringify(result.scoreInputs)).not.toContain(buyer.id);

      // Horse 1 won; the entrant's other horse placed 5th. A Conformation Show pays neither coins nor XP.
      const [entrantAfter, buyerAfter] = [await read(entrant.id), await read(buyer.id)];
      const prize = kind === 'conformation' ? 0 : 500; // a club show's 1,000 is automatic (Q-DESK-800)
      expect(Number(result.prizeWon ?? 0)).toBe(prize);
      expect(entrantAfter.money - entrantBefore.money).toBe(prize);
      if (kind !== 'conformation') {
        expect([entrantAfter.level, entrantAfter.xp]).not.toEqual([entrantBefore.level, entrantBefore.xp]);
      }
      expect(buyerAfter).toEqual(buyerBefore);

      const weeklyCount = async userId =>
        (await readWeeklyTaskProgress(prisma, { userId, weekKey })).progress.tasks[0].count;
      expect(await weeklyCount(entrant.id)).toBe(1);
      expect(await weeklyCount(buyer.id)).toBe(0);
    },
    120000,
  );

  it('a horse nobody owns at the run is in the field but is not an owner', async () => {
    const show = await fx.dueShow('ridden');
    await prisma.horse.update({ where: { id: show.horses[2].id }, data: { userId: null } });
    expect(await fx.runShow(show)).toBeNull();
    await expectLedger(show, { owners: 4, valid: false });
  }, 120000);
});

describe('a sale after the run, before the payout', () => {
  it.each(['ridden', 'parade'])(
    '%s: a recovered payout counts the owners of the run',
    async kind => {
      const show = await fx.dueShow(kind);
      await fx.buy(show.players[0], show.horses[1]);
      // The winner's payout fails at its winnings, after its ledger insert, and rolls back.
      await setEarnings(show.horses[0], intMax);
      expect(await fx.runShow(show)).not.toBeNull();
      expect(await ledgerOf(show.id)).toHaveLength(4);

      // Counted again now, the field would have five owners.
      await fx.buy(await fx.makePlayer(100), show.horses[1]);
      await setEarnings(show.horses[0], 0);
      await letGracePass(show);
      expect(await fx.runShow(show)).toBeNull();
      await expectLedger(show, { owners: 4, valid: false });
    },
    120000,
  );

  it.each(['parade', 'conformation'])(
    '%s: a held class counts the owners of its run night',
    async kind => {
      const show = await fx.dueShow(kind);
      await fx.buy(show.players[0], show.horses[1]);
      await setGaits(show.horses[3], brokenGaits);
      const runNight = new Date();
      expect(await fx.runShow(show, runNight)).toBeNull();
      expect(await ledgerOf(show.id)).toHaveLength(0);

      await fx.buy(await fx.makePlayer(100), show.horses[1]);
      await setGaits(show.horses[3], wholeGaits);
      expect(await fx.runShow(show, new Date(runNight.getTime() + dayMs))).toBeNull();
      await expectLedger(show, { owners: 4, valid: false });
    },
    120000,
  );

  it('a held Parade that lost a horse still counts the whole field and the owners of its run night', async () => {
    const show = await fx.dueShow('parade', { horses: 6, entrants: 6 });
    await fx.buy(show.players[0], show.horses[1]);
    await setGaits(show.horses[3], brokenGaits);
    const runNight = new Date();
    expect(await fx.runShow(show, runNight)).toBeNull();

    // One horse leaves the class for good. The field stays the recorded one (Q-DESK-482).
    await prisma.showEntry.deleteMany({ where: { showId: show.id, horseId: show.horses[5].id } });
    await fx.buy(await fx.makePlayer(100), show.horses[1]);
    await setGaits(show.horses[3], wholeGaits);
    expect(await fx.runShow(show, new Date(runNight.getTime() + dayMs))).toBeNull();
    // Six horses and five owners ran; the horse without an entry has no ledger row of its own.
    const rows = await ledgerOf(show.id);
    expect(rows.map(r => r.horseId)).toEqual(show.horses.slice(0, 5).map(h => h.id));
    expect(rows.map(r => [r.fieldSize, r.distinctOwnerCount, r.prestigeValid, r.prestigeAwarded])).toEqual(
      [10, 6, 4, 0, 0].map(awarded => [6, 5, true, awarded]),
    );
  }, 120000);

  it('a crashed claim run again keeps the owners its ranking was staged with', async () => {
    const show = await fx.dueShow('ridden');
    const [a, b, c, d] = show.players;
    await stage(show, [a, a, b, c, d]);
    expect(await fx.runShow(show)).toBeNull();
    await expectLedger(show, { owners: 4, valid: false });
  }, 120000);

  it("the owner's Run Show counts the owners staged by its test run", async () => {
    const show = await fx.dueShow('ridden');
    await fx.buy(show.players[0], show.horses[1]);
    await prisma.show.update({ where: { id: show.id }, data: { status: 'quarantined' } });
    const actor = { id: (await fx.makePlayer()).id, role: 'owner' };
    expect(await testRunQuarantinedShow(show.id, { actor, scoreRng: () => 0.5 })).toMatchObject({ passed: true });

    await fx.buy(await fx.makePlayer(100), show.horses[1]);
    await runQuarantinedShow(show.id, { actor });
    await expectLedger(show, { owners: 4, valid: false });
  }, 120000);
});

/** Save the ranking a crashed claim leaves on an open show; `owners` null writes no owner. */
async function stage(show, owners) {
  const stagedOrdering = show.horses.map((horse, i) => ({
    horseId: horse.id,
    userId: show.players[i % show.players.length].id,
    horseName: horse.name,
    score: 100 - i,
    placement: i + 1,
    riderId: null,
    ...(owners ? { runOwnerUserId: owners[i].id } : {}),
  }));
  await prisma.show.update({ where: { id: show.id }, data: { stagedOrdering } });
}

describe('a sale at the moment of the run', () => {
  // Two horses were already sold to players who entered nothing, so neither sale below
  // touches a player the run pays. The first of them then buys the second's horse.
  async function fieldWithTwoOutsiders(kind) {
    const show = await fx.dueShow(kind);
    const [first, second] = [await fx.makePlayer(200), await fx.makePlayer(100)];
    await fx.buy(first, show.horses[0]);
    await fx.buy(second, show.horses[1]);
    return { show, first, second };
  }

  it.each(['ridden', 'conformation'])(
    '%s: a sale that commits before the claim counts for the buyer',
    async kind => {
      const { show, first } = await fieldWithTwoOutsiders(kind);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR UPDATE`,
      );
      let running;
      try {
        running = fx.runShow(show); // has read the show and is waiting to claim it
        await barrier.waitForQueued(1);
        await fx.buy(first, show.horses[1]);
      } finally {
        await barrier.release();
      }
      expect(await running).toBeNull();
      await expectLedger(show, { owners: 4, valid: false });
    },
    120000,
  );

  it.each(['ridden', 'conformation'])(
    '%s: a sale still open at the claim counts for the seller, and both finish',
    async kind => {
      const { show, first, second } = await fieldWithTwoOutsiders(kind);
      const horse = show.horses[1];
      const { assignment } = await giveEligibleRider(prisma, { horseId: horse.id, userId: second.id }, fx.ids.rider);
      // The purchase has taken the horse and stops at its rider assignment, uncommitted.
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "rider_assignments" WHERE "id" = ${assignment.id} FOR UPDATE`,
      );
      let buying;
      let running;
      try {
        buying = fx.buy(first, horse);
        await barrier.waitForQueued(1);
        running = fx.runShow(show);
        await barrier.waitForQueued(2); // the run is past its claim, queued for the sold horse
      } finally {
        await barrier.release();
      }
      await buying;
      expect(await running).toBeNull();
      expect((await prisma.horse.findUnique({ where: { id: horse.id } })).userId).toBe(first.id);
      await expectLedger(show, { owners: 5, valid: true });
    },
    120000,
  );

  it('an entry that lands just before the claim is counted with the field it joins', async () => {
    const show = await fx.dueShow('ridden', { horses: 4, entrants: 4 });
    const late = await fx.makePlayer();
    const horse = await fx.makeHorse(late, 20);
    const barrier = await holdLock(barrierClient, async tx => {
      await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR UPDATE`;
      await fx.enter('ridden', show.id, late, horse, tx);
    });
    let running;
    try {
      running = fx.runShow(show);
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    expect(await running).toBeNull();
    await expectLedger(show, { owners: 5, valid: true });
  }, 120000);
});

describe('a show staged before the owner at the run was saved', () => {
  it('a ranking left by a crashed claim still settles, by its entrants', async () => {
    const show = await fx.dueShow('ridden');
    await fx.buy(show.players[0], show.horses[1]);
    await stage(show, null);
    expect(await fx.runShow(show)).toBeNull();
    await expectLedger(show, { owners: 5, valid: true });
    expect(await stagedOf(show.id)).toBeNull();
  }, 120000);

  it('a half-paid show finishes with the count its first rows were written with', async () => {
    const show = await fx.dueShow('ridden');
    await setEarnings(show.horses[0], intMax);
    expect(await fx.runShow(show)).not.toBeNull();
    const stagedOrdering = withoutRunOwner(await stagedOf(show.id));
    await prisma.show.update({ where: { id: show.id }, data: { stagedOrdering } });

    await fx.buy(show.players[0], show.horses[1]);
    await setEarnings(show.horses[0], 0);
    await letGracePass(show);
    expect(await fx.runShow(show)).toBeNull();
    await expectLedger(show, { owners: 5, valid: true });
  }, 120000);

  it('a held Conformation class still settles, by its entrants', async () => {
    const show = await fx.dueShow('conformation');
    await setGaits(show.horses[3], brokenGaits);
    const runNight = new Date();
    expect(await fx.runShow(show, runNight)).toBeNull();
    const hold = await stagedOf(show.id);
    await prisma.show.update({
      where: { id: show.id },
      data: { stagedOrdering: { ...hold, entries: withoutRunOwner(hold.entries) } },
    });

    await fx.buy(show.players[0], show.horses[1]);
    await setGaits(show.horses[3], wholeGaits);
    expect(await fx.runShow(show, new Date(runNight.getTime() + dayMs))).toBeNull();
    await expectLedger(show, { owners: 5, valid: true });
  }, 120000);
});
