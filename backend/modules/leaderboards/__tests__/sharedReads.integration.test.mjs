/**
 * One leaderboard read for everyone who waits for it (Equoria-yaagy.6). Real transactions on
 * the real database.
 */

import { describe, it, expect } from '@jest/globals';
import { readTogether } from '../services/sharedReads.mjs';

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
