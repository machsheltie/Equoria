/**
 * Equoria-ay5wq: the owner a run saves and the clubs it saves beside them are true of one moment.
 *
 * Read in two statements, they need not be: Postgres gives each statement what is committed when
 * it starts. A player who sold the horse and then left a club between the two was saved as its
 * owner in no club, and one who joined a club as its owner in that club. Neither was ever so, and
 * a ledger row is never rewritten.
 *
 * The barrier holds the membership table, so a run stops right where it reads memberships. The
 * sales, the leave and the join commit there. The run may record the field as it was before them
 * or after them, never a mix. Real executors, real database, no mocks.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { brokenGaits, createRunOwnerFixtures, ledgerOf, wholeGaits } from './helpers/runOwnerFixtures.mjs';
import { createRunFactsFixtures, expectedFacts, runFactsOf } from './helpers/runFactsFixtures.mjs';

const prefix = 'TestFixture-ay5wqMoment';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const runNight = new Date('2099-03-31T23:30:00-04:00');
const nextNight = new Date('2099-04-01T23:30:00-04:00');

const fx = createRunOwnerFixtures(prefix);
const { makeClubs, join } = createRunFactsFixtures(fx, prefix);
const barrierClient = createBarrierClient();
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

describe('sales, a club leave and a club join that commit while a run reads its owners', () => {
  it.each([
    ['ridden', false],
    ['parade', true],
    ['conformation', false],
  ])(
    '%s (held for broken data: %s): every horse keeps an owner and clubs of one moment',
    async (kind, held) => {
      const show = await fx.dueShow(kind);
      const [first, second] = show.horses;
      // Both were bought after they were entered, so the run holds neither owner's row.
      const [leaver, joiner, firstBuyer, secondBuyer] = [
        await fx.makePlayer(100),
        await fx.makePlayer(100),
        await fx.makePlayer(),
        await fx.makePlayer(),
      ];
      await fx.buy(leaver, first);
      await fx.buy(joiner, second);
      await join(leaver, clubA);
      await join(firstBuyer, clubB);
      if (held) {
        await setGaits(show.horses[3], brokenGaits);
      }

      const barrier = await holdLock(barrierClient, async tx => {
        await tx.$executeRaw`LOCK TABLE "ClubMembership" IN ACCESS EXCLUSIVE MODE`;
        const sellTo = (buyer, horse) => tx.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
        await sellTo(firstBuyer, first);
        await sellTo(secondBuyer, second);
        await tx.clubMembership.delete({ where: { clubIdUserId: { clubId: clubA, userId: leaver.id } } });
        await tx.clubMembership.create({ data: { clubId: clubA, userId: joiner.id, role: 'member' } });
      });
      let running;
      try {
        running = fx.runShow(show, runNight);
        await barrier.waitForQueued(1);
      } finally {
        await barrier.release();
      }
      expect(await running).toBeNull();
      if (held) {
        expect(await ledgerOf(show.id)).toHaveLength(0);
        await setGaits(show.horses[3], wholeGaits);
        expect(await fx.runShow(show, nextNight)).toBeNull();
      }

      const others = show.players.slice(2).map(p => [p.id, []]);
      const before = [[leaver.id, [clubA]], [joiner.id, []], ...others];
      const after = [[firstBuyer.id, [clubB]], [secondBuyer.id, []], ...others];
      const oneMoment = [before, after].map(facts => expectedFacts(show, runNight, facts));
      expect(oneMoment).toContainEqual(await runFactsOf(show.id));
    },
    120000,
  );
});
