/**
 * One page of the shows list comes from one view of the shows (Equoria-54vp8): which
 * shows match, the status each is given and the total agree, even when a show finishes
 * settling while the page is being read. Real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { browseShowsWhere, listBrowseShows } from '../services/playerShowView.mjs';
import { clearStagedOrdering } from '../shows/showSettlementRecovery.mjs';

const prefix = `TestFixture-54vp8v-${randomBytes(5).toString('hex')}`;
const cleanup = createCleanupTracker();
const showIds = [];
const page = { skip: 0, take: 20 };

/** A show whose placements are still being paid, in a discipline of its own. */
async function makeSettlingShow(label) {
  const closeDate = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${label}`,
      discipline: `${prefix}-${label}`,
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 100,
      runDate: closeDate,
      closeDate,
      status: 'completed',
      executedAt: closeDate,
      stagedOrdering: [{ horseId: 987654321, placement: 1 }],
    },
  });
  showIds.push(show.id);
  return show;
}

/**
 * The real client with one hook: when the page of shows has been read, `write` commits
 * on another connection before any later read starts. The count waits for it, so the
 * order is the same on every run. Every statement still runs on the real database.
 */
function clientWithWriteAfterPageRead(write) {
  let pageRead;
  const written = new Promise((resolve, reject) => {
    pageRead = () => write().then(resolve, reject);
  });
  return prisma.$extends({
    query: {
      show: {
        async findMany({ args, query }) {
          const rows = await query(args);
          await pageRead();
          return rows;
        },
        async count({ args, query }) {
          await written;
          return query(args);
        },
      },
    },
  });
}

beforeAll(() => {
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
});

afterAll(() => cleanup.run(), 30000);

describe('a show finishes settling while a page of the list is read', () => {
  it.each([['closed'], ['']])('status=%j: the page, each status and the total agree', async status => {
    const show = await makeSettlingShow(`settles-${status || 'all'}`);
    const where = browseShowsWhere({ status, discipline: show.discipline });
    const client = clientWithWriteAfterPageRead(() => clearStagedOrdering(show.id));

    const during = await listBrowseShows(where, page, { client });

    expect(during.shows.map(({ id, status: sent }) => [id, sent])).toEqual([[show.id, 'closed']]);
    expect(during.total).toBe(1);

    // The change is committed: the next read sees it in every part.
    const after = await listBrowseShows(where, page);
    expect(after.shows.map(({ id, status: sent }) => [id, sent])).toEqual(status ? [] : [[show.id, 'completed']]);
    expect(after.total).toBe(status ? 0 : 1);
  });
});
