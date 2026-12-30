/**
 * One leaderboard read for everyone who waits for it (Equoria-yaagy.6). Real transactions on
 * the real database.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures } from '../../../__tests__/helpers/friendFixtures.mjs';
import { inOneSnapshot } from '../services/boardService.mjs';
import { readTogether } from '../services/sharedReads.mjs';

const cleanup = createCleanupTracker();
const f = friendFixtures('sharedReads', cleanup);
afterAll(() => cleanup.run());

describe('inOneSnapshot', () => {
  const settingsOf = async db => {
    const [settings] = await db.$queryRaw`
      SELECT current_setting('jit') AS "jit", current_setting('plan_cache_mode') AS "plans"`;
    return settings;
  };

  it('has the settings the rankings are quick with, and leaves none behind on the connection', async () => {
    const usual = await settingsOf(prisma);
    const seen = await inOneSnapshot(settingsOf);
    expect(seen).toEqual({ jit: 'off', plans: 'force_generic_plan' });
    // Many more reads than connections, so that the one used above is asked again.
    const after = await Promise.all(Array.from({ length: 12 }, () => settingsOf(prisma)));
    expect(after).toEqual(Array(12).fill(usual));
    expect(usual.plans).toBe('auto');
  });
});

describe('readTogether', () => {
  it('reads once for all who ask before it starts, and again for one who asks after', async () => {
    const groups = [];
    let later;
    const read = async (tx, members) => {
      const own = groups.push(members);
      if (own === 1) {
        // The first read holds its connection now, so this player comes too late for it.
        later = readTogether('together', read, 'kim');
      }
      const [{ level }] = await tx.$queryRaw`SELECT current_setting('transaction_isolation') AS "level"`;
      return { own, level };
    };
    const first = await Promise.all(['ann', 'bob', 'cal'].map(name => readTogether('together', read, name)));
    expect(first).toEqual(Array(3).fill({ own: 1, level: 'repeatable read' }));
    expect(await later).toEqual({ own: 2, level: 'repeatable read' });
    expect(groups).toEqual([['ann', 'bob', 'cal'], ['kim']]);
  });

  it('one who asks after the snapshot is taken is not given it, however late the database replies', async () => {
    const [{ id }] = await f.crowd(1);
    const xpIs = xp => prisma.user.update({ where: { id }, data: { xp } });
    const read = async tx => (await tx.user.findUnique({ where: { id }, select: { xp: true } })).xp;
    await xpIs(7);
    let later;
    // The first statement of the read has run, so its snapshot is taken. Before its reply comes
    // back, the player gains a point on another connection, and asks.
    const client = prisma.$extends({
      query: {
        async $executeRaw({ args, query }) {
          const done = await query(args);
          await xpIs(8);
          later = readTogether('late', read);
          return done;
        },
      },
    });
    expect(await readTogether('late', read, undefined, { client })).toBe(7);
    expect(await later).toBe(8);
  });

  it('keeps different keys apart', async () => {
    const read = async (_tx, members) => members;
    expect(await Promise.all([readTogether('one', read, 1), readTogether('two', read, 2)])).toEqual([[1], [2]]);
  });

  it('tells everyone in the group when the read fails, and the next one reads anew', async () => {
    const fail = async () => {
      throw new Error('no answer');
    };
    const asked = ['ann', 'bob'].map(name => readTogether('failing', fail, name));
    expect((await Promise.allSettled(asked)).map(({ reason }) => reason?.message)).toEqual(['no answer', 'no answer']);
    expect(await readTogether('failing', async (_tx, members) => members, 'cal')).toEqual(['cal']);
  });
});
