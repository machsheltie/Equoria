/**
 * settlementUnknownDiscipline.integration.test.mjs (Equoria-576c0 B3 review, item 1;
 * rewritten for Equoria-10u77.3)
 *
 * OLD CONTRACT (B3/B4a): a show row carrying a discipline outside the 24 (here the legacy
 * 'Obedience Training') still settled on a flat five-stat average, with only the random stat
 * gain skipped, so one bad row could not stall the nightly run.
 * NEW RULING (Equoria-10u77.3, owner ruling CHAT-1208-TEN-STAT 2026-12-08): the five-stat
 * fallback is gone and an unsupported discipline is rejected under the existing validation
 * contract (the same as an unknown showType): the show scores nothing, counts one failed try
 * per nightly run, and the third quarantines it for the owner's tools. No entrant is dropped,
 * ranked or paid on a guess; its entries and escrow stay intact. A valid show in the same
 * nightly run still settles exactly as before, stat gains included, and the failure does not
 * hold it back.
 *
 * Escrow ownership: both shows are created through the real createShow
 * controller, which debits the test-owned creator and credits
 * SystemAccount[showEscrow] by the prize, so the run never depends on what the
 * shared escrow singleton happens to hold (it passes on a fresh database where
 * showEscrow = 0). Three entrants per show take the whole prize (50/30/20), so
 * settlement drains every escrow column it owns to 0. createShow only accepts
 * the 23, so the legacy show is created as Dressage and then given the legacy
 * name on its own row, the shape a pre-B3 row has. Teardown re-settles any
 * still-funded owned show through the real executor before deleting rows, so a
 * failing run does not orphan escrow credit either.
 *
 * Real DB, TestFixture- fixtures, id-scoped fail-loud cleanup; the executor is
 * scoped by body.showIds and the stat-gain roll is forced through the
 * executor's statGainRng option (the awardPlacementProgression rng seam).
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { createShow } from '../shows/showController.mjs';
import { computePlacementAwards } from '../services/competitionAwards.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const uid = () => randomBytes(6).toString('hex');
const PRIZE = 100;
const cleanup = createCleanupTracker();
afterAll(() => cleanup.run(), 60000);

async function makeUser(tag, money) {
  return prisma.user.create({
    data: {
      emailVerified: true,
      email: `b3unk-${tag}-${uid()}@test.local`,
      username: `b3u${tag}${uid()}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Unknown',
      lastName: 'Discipline',
      money,
    },
  });
}

async function makeHorse(ownerId, band, horseIds) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-b3unk-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2018-01-01'),
      age: 7,
      userId: ownerId,
      healthStatus: 'healthy',
      speed: band,
      stamina: band,
      agility: band,
      balance: band,
      precision: band,
      boldness: band,
      strength: band,
      focus: band,
      obedience: band,
      intelligence: band,
      flexibility: band,
    },
    horseIds,
  );
}

function fakeRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

/** A Dressage show funded through the real createShow path (prize -> showEscrow). */
async function createFundedShow(creatorId) {
  const res = fakeRes();
  await createShow(
    {
      user: { id: creatorId },
      body: { name: `TestFixture-b3unk-${uid()}`, discipline: 'Dressage', entryFee: PRIZE / 10 },
    },
    res,
  );
  expect(res.statusCode).toBe(201);
  return res.body.data.show;
}

const STATS = { precision: true, focus: true, obedience: true, intelligence: true };

describe('nightly settlement with a discipline outside the 24', () => {
  it('rejects the legacy show (no result, nothing dropped, third failed try quarantines) while the valid show in the same run settles', async () => {
    // Cleanup is registered before the creates it undoes (Equoria-bfqna): each id is
    // pushed as its row is created and the lists are read when the cleanup runs, so a
    // throw on a later create cannot strand the rows created before it.
    const userIds = [];
    const horseIds = [];
    const fixtureShowIds = [];
    // Registered first (the tracker runs callbacks in registration order): a show
    // this test funded but did not finish settling is settled through the real
    // executor before any row is deleted, so its escrow credit reaches its owners
    // instead of being orphaned.
    cleanup.add(async () => {
      const funded = await prisma.show.findMany({
        where: {
          id: { in: fixtureShowIds },
          status: { in: ['open', 'quarantined'] },
          OR: [{ prizeEscrow: { gt: 0 } }, { feeEscrow: { gt: 0 } }],
        },
        select: { id: true },
      });
      if (funded.length) {
        await prisma.show.updateMany({
          where: { id: { in: funded.map(s => s.id) } },
          data: {
            discipline: 'Dressage',
            status: 'open',
            executionAttempts: 0,
            closeDate: new Date(Date.now() - 60 * 1000),
          },
        });
        await executeClosedShows({ body: { showIds: funded.map(s => s.id) } }, null);
      }
    }, 'settle still-funded shows');
    cleanup.add(
      () => prisma.competitionResult.deleteMany({ where: { showId: { in: fixtureShowIds } } }),
      'competitionResult',
    );
    cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: fixtureShowIds } } }), 'showEntry');
    cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: fixtureShowIds } } }), 'show');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horse');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'userTransaction');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');

    const creator = await makeUser('c', 2 * PRIZE);
    userIds.push(creator.id);
    const owner = await makeUser('o', 0);
    userIds.push(owner.id);
    // Bands far apart so luck (+1..+10%) cannot reorder them.
    const bands = [90, 60, 30];
    const legacyHorses = [];
    const validHorses = [];
    for (const band of bands) {
      legacyHorses.push(await makeHorse(owner.id, band, horseIds));
    }
    for (const band of bands) {
      validHorses.push(await makeHorse(owner.id, band, horseIds));
    }

    // Legacy show first in id order, so the old code would fail before the valid one.
    const legacyShow = await createFundedShow(creator.id);
    fixtureShowIds.push(legacyShow.id);
    const validShow = await createFundedShow(creator.id);
    fixtureShowIds.push(validShow.id);
    const showIds = [legacyShow.id, validShow.id];

    // The legacy row: a discipline outside the 24, and both shows due tonight.
    const pastClose = new Date(Date.now() - 60 * 60 * 1000);
    await prisma.show.update({
      where: { id: legacyShow.id },
      data: { discipline: 'Obedience Training', closeDate: pastClose },
    });
    await prisma.show.update({ where: { id: validShow.id }, data: { closeDate: pastClose } });

    await prisma.showEntry.createMany({
      data: [
        ...legacyHorses.map(h => ({ showId: legacyShow.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
        ...validHorses.map(h => ({ showId: validShow.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
      ],
    });
    const statsBefore = new Map();
    for (const h of [...legacyHorses, ...validHorses]) {
      statsBefore.set(h.id, await prisma.horse.findUnique({ where: { id: h.id }, select: STATS }));
    }

    // Every top-3 roll succeeds and picks the first stat (Dressage: precision).
    // Night one: the legacy show is rejected (the run rethrows its failure) but the valid show,
    // later in the same batch, still settles.
    await expect(executeClosedShows({ body: { showIds } }, null, { statGainRng: () => 0 })).rejects.toThrow(
      /unknown competition discipline/,
    );
    // Nights two and three: the third failed try quarantines it.
    for (let night = 2; night <= 3; night++) {
      await expect(executeClosedShows({ body: { showIds: [legacyShow.id] } }, null)).rejects.toThrow(
        /unknown competition discipline/,
      );
    }

    const shows = await prisma.show.findMany({
      where: { id: { in: showIds } },
      select: {
        id: true,
        status: true,
        prizeEscrow: true,
        feeEscrow: true,
        executionAttempts: true,
        stagedOrdering: true,
      },
      orderBy: { id: 'asc' },
    });
    const [legacyAfter, validAfter] = shows;
    expect(legacyAfter).toMatchObject({ id: legacyShow.id, status: 'quarantined', executionAttempts: 3 });
    expect(legacyAfter.stagedOrdering).toBeNull(); // no ranking was staged on a guess
    expect(legacyAfter.prizeEscrow).toBeGreaterThan(0); // the prize is still held, not paid out
    expect(validAfter).toMatchObject({ id: validShow.id, status: 'completed', prizeEscrow: 0, feeEscrow: 0 });

    const legacyResults = await prisma.competitionResult.count({ where: { showId: legacyShow.id } });
    expect(legacyResults).toBe(0);
    // No entrant was dropped, and no horse's stats moved.
    expect(await prisma.showEntry.count({ where: { showId: legacyShow.id } })).toBe(3);
    for (const h of legacyHorses) {
      const after = await prisma.horse.findUnique({ where: { id: h.id }, select: STATS });
      expect(after).toEqual(statsBefore.get(h.id));
    }

    const results = await prisma.competitionResult.findMany({
      where: { showId: validShow.id },
      select: {
        showId: true,
        horseId: true,
        placement: true,
        horsePointsAwarded: true,
        statGains: true,
        prizeWon: true,
      },
    });
    expect(results).toHaveLength(3);
    const expectedPrize = { 1: 50, 2: 30, 3: 20 };
    // The valid show: unchanged behaviour, every forced top-3 roll raises precision.
    for (const [i, h] of validHorses.entries()) {
      const r = results.find(x => x.horseId === h.id);
      const placement = i + 1;
      expect(r).toMatchObject({
        showId: validShow.id,
        placement,
        horsePointsAwarded: computePlacementAwards(placement).horseXp,
        statGains: { stat: 'precision', gain: 1 },
      });
      expect(Number(r.prizeWon)).toBe(expectedPrize[placement]);
      const after = await prisma.horse.findUnique({ where: { id: h.id }, select: STATS });
      expect(after.precision).toBe(statsBefore.get(h.id).precision + 1);
    }
  }, 90000);
});
