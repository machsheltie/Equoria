/**
 * The server fills the shared rider pool when it starts, and the nightly job tops it up
 * (Equoria-cs5sh.5; owner rulings Q-DESK-873 B, Q-DESK-979 A).
 *
 * Real DB, real `node backend/server.mjs` processes on free ports. A second session holds the
 * fill's own database lock, so "both servers are filling at once" and "the fill has not
 * finished" are observed in the database, not timed.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): the server and the job count and fill the
 * one pool every player shares.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { CronJobMonitor } from '../../../services/jobs/cronJobMonitor.mjs';
import { cronJobRegistry } from '../../../services/jobs/index.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { newRidersPerPersonality, riderPersonalities } from '../config/riderConfig.mjs';
import { riderNewcomerWhere } from '../services/riderPoolNewcomers.mjs';
import { createRiderPayFixtures } from './helpers/riderPayFixtures.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const { cleanup, makePlayer } = createRiderPayFixtures('TestFixture-riderPoolStart');
const barrierClient = createBarrierClient();
const deleteNewRiders = () => prisma.rider.deleteMany({ where: riderNewcomerWhere });
cleanup.add(deleteNewRiders, 'new riders');
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');

const servers = [];
const stopServers = () => Promise.all(servers.splice(0).map(server => server.stop()));

beforeEach(deleteNewRiders);
afterEach(stopServers);
afterAll(() => cleanup.run(), 30000);

const fillLock = tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(${jobNameToLockKey('riderPool:newcomers')}::bigint)`;
const newRiderIds = async () =>
  (await prisma.rider.findMany({ where: riderNewcomerWhere, orderBy: { id: 'asc' } })).map(row => row.id);
const fullPool = Object.fromEntries(riderPersonalities.map(p => [p, newRidersPerPersonality]));
const countByPersonality = rows =>
  Object.fromEntries(riderPersonalities.map(p => [p, rows.filter(row => row.personality === p).length]));

async function freePort() {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

/** A real server process on this suite's own database. */
async function startServer() {
  const port = await freePort();
  const { JEST_WORKER_ID: _worker, ...env } = process.env;
  const child = spawn(process.execPath, ['--max-old-space-size=512', 'backend/server.mjs'], {
    cwd: repoRoot,
    env: { ...env, NODE_ENV: 'test', PORT: String(port), EQUORIA_TEST_LOGS: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      output += chunk;
    });
  }
  const exited = once(child, 'exit');
  const running = () => child.exitCode === null && child.signalCode === null;
  const server = {
    running,
    get: (url, headers = {}) => fetch(`http://localhost:${port}${url}`, { headers }),
    async stop() {
      if (running()) {
        child.kill('SIGKILL');
      }
      await exited;
    },
    /** Resolves once the server has printed `text`; fails with its output if it never does. */
    async printed(text, timeoutMs = 45000) {
      const deadline = Date.now() + timeoutMs;
      while (!output.includes(text)) {
        if (!running() || Date.now() > deadline) {
          throw new Error(`the server never printed "${text}". Its output ended:\n${output.slice(-3000)}`);
        }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    },
  };
  servers.push(server);
  await server.printed('Server running');
  return server;
}

describe('a server that starts fills the pool (Equoria-cs5sh.5)', () => {
  it('two starting together on an empty pool leave 20, five of each, on the players’ list; a restart adds none', async () => {
    const player = await makePlayer();
    const barrier = await holdLock(barrierClient, fillLock);
    let first;
    let second;
    try {
      [first, second] = await Promise.all([startServer(), startServer()]);
      await barrier.waitForQueued(2);
      // Neither fill has finished, and players are served all the same.
      expect((await first.get('/health')).status).toBe(200);
      expect((await second.get('/health')).status).toBe(200);
      expect(await newRiderIds()).toEqual([]);
    } finally {
      await barrier.release();
    }
    await Promise.all([first, second].map(server => server.printed('new riders to the pool')));

    const list = await first.get('/api/v1/riders/free-agents?limit=100', {
      Authorization: `Bearer ${player.token}`,
    });
    expect(list.status).toBe(200);
    const filled = await newRiderIds();
    expect(filled).toHaveLength(20);
    const listed = (await list.json()).data.riders.filter(row => filled.includes(row.id));
    expect(countByPersonality(listed)).toEqual(fullPool);

    await stopServers();
    const restarted = await startServer();
    await restarted.printed('Added 0 new riders to the pool');
    expect(await newRiderIds()).toEqual(filled);
  }, 180000);

  it('a fill that fails is logged, and the server goes on serving', async () => {
    const barrier = await holdLock(barrierClient, fillLock);
    let server;
    try {
      server = await startServer();
      await barrier.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      await server.printed('Could not fill the rider pool');
    } finally {
      await barrier.release();
    }
    expect((await server.get('/health')).status).toBe(200);
    expect(server.running()).toBe(true);
    expect(await newRiderIds()).toEqual([]);
  }, 120000);
});

describe('the nightly riderPoolFill job', () => {
  const startedAt = new Date(Date.now() - 1000);
  cleanup.add(
    () => prisma.cronRunLog.deleteMany({ where: { jobName: 'riderPoolFill', startedAt: { gte: startedAt } } }),
    'job runs',
  );

  it('fills the pool under its own lock, and a second night adds none', async () => {
    const job = cronJobRegistry.find(entry => entry.jobName === 'riderPoolFill');
    const monitor = new CronJobMonitor();
    const runJob = () =>
      monitor.runWithHeartbeat(job.jobName, () => job.run(), { applyLock: job.applyLock, lockKey: job.lockKey });

    expect(await runJob()).toEqual({ added: 20 });
    const filled = await newRiderIds();
    expect(await runJob()).toEqual({ added: 0 });
    expect(await newRiderIds()).toEqual(filled);
    expect(monitor.heartbeats.get(job.jobName)).toMatchObject({ status: 'success' });
  }, 90000);
});
