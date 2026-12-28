/**
 * The other side of holdMovedClosesAt.mjs: its own thread and its own database connection. It
 * moves `closesAt`, holds that unsaved, and saves it when the waiting thread asks.
 */

import { parentPort, workerData } from 'node:worker_threads';
import pg from 'pg';
import { asked, saved, waiting } from './moveClosesAtSteps.mjs';

const { databaseUrl, prestigeQuarterId, closesAt, step } = workerData;
const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  await client.query('BEGIN');
  const { rowCount } = await client.query(
    'UPDATE "club_prestige_quarters" SET "closesAt" = $1 WHERE "id" = $2',
    [closesAt, prestigeQuarterId],
  );
  if (rowCount !== 1) {
    throw new Error(`moveClosesAtWorker: moved ${rowCount} rows, not 1`);
  }
  parentPort.postMessage('held');
  Atomics.wait(step, 0, waiting);
  if (Atomics.load(step, 0) === asked) {
    await client.query('COMMIT');
    Atomics.store(step, 0, saved);
    Atomics.notify(step, 0);
  }
} finally {
  await client.end();
}
