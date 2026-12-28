/**
 * Lets a test save a moved `closesAt` at the very moment the pennant service reads its clock
 * (Equoria-1zgbx.2). The clock is read in one synchronous step, so the save runs on a second
 * thread with its own database connection while this one waits. No timer decides the order.
 */

import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { asked, saved, waiting } from './moveClosesAtSteps.mjs';

// Under the 5 seconds a Prisma transaction may last, so a stuck save fails with its own words.
const longestSaveMs = 4000;

/**
 * Move the row's `closesAt` on a second connection and hold that unsaved.
 * @returns {Promise<{ save: () => void, close: () => Promise<unknown> }>} `save` returns once the
 *   move is committed; `close` ends the thread, and an unsaved move with it
 */
export async function holdMovedClosesAt(prestigeQuarterId, closesAt) {
  const step = new Int32Array(new SharedArrayBuffer(4));
  const worker = new Worker(fileURLToPath(new URL('./moveClosesAtWorker.mjs', import.meta.url)), {
    workerData: {
      databaseUrl: process.env.DATABASE_URL,
      prestigeQuarterId,
      closesAt: closesAt.toISOString(),
      step,
    },
  });
  // Rejects if the thread fails before it holds the move.
  await once(worker, 'message');
  return {
    save() {
      Atomics.compareExchange(step, 0, waiting, asked);
      Atomics.notify(step, 0);
      Atomics.wait(step, 0, asked, longestSaveMs);
      if (Atomics.load(step, 0) !== saved) {
        throw new Error('holdMovedClosesAt: the moved closesAt was not saved in time');
      }
    },
    close: () => worker.terminate(),
  };
}
