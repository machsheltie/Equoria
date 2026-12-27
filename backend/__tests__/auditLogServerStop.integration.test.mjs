/**
 * Audit log: a server that stops writes the records it still owes first (Equoria-8lbew).
 *
 * A real `node backend/server.mjs` on this suite's own database. The test holds audit_logs, so
 * the record is seen waiting in the database, not timed. Windows has no polite stop signal
 * for a child process, so the child raises SIGTERM on itself when told to.
 *
 * Game-wide suite lock exclusive: it locks a whole table, and a starting server fills the
 * shared rider pool.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const suite = `auditStop${randomBytes(5).toString('hex')}`;
const where = { metadata: { path: ['query', 'suite'], equals: suite } };
const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.auditLog.deleteMany({ where }), 'audit rows');
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

// More than the server's three database connections, so some records wait for a connection.
const answered = 8;
const raiseSigterm = "process.once('message',()=>process.emit('SIGTERM','SIGTERM'))";

async function freePort() {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

async function startServer() {
  const port = await freePort();
  const { JEST_WORKER_ID: _worker, ...env } = process.env;
  const child = spawn(
    process.execPath,
    ['--max-old-space-size=512', '--import', `data:text/javascript,${raiseSigterm}`, 'backend/server.mjs'],
    {
      cwd: repoRoot,
      env: { ...env, NODE_ENV: 'test', PORT: String(port), EQUORIA_TEST_LOGS: '1' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  );
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      output += chunk;
    });
  }
  const exited = once(child, 'exit').then(([code]) => code);
  return {
    port,
    child,
    exited,
    output: () => output,
    async printed(text, timeoutMs = 45000) {
      const deadline = Date.now() + timeoutMs;
      while (!output.includes(text)) {
        if (child.exitCode !== null || Date.now() > deadline) {
          throw new Error(`the server never printed "${text}". Its output ended:\n${output.slice(-3000)}`);
        }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    },
  };
}

describe('audit log when the server stops (Equoria-8lbew)', () => {
  it('writes the record of every request it has answered, then stops cleanly', async () => {
    const ridersBefore = (await prisma.rider.findMany({ select: { id: true } })).map(row => row.id);
    cleanup.add(() => prisma.rider.deleteMany({ where: { id: { notIn: ridersBefore } } }), 'new riders');

    const server = await startServer();
    try {
      await server.printed('new riders to the pool');
      const barrier = await holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE audit_logs IN SHARE MODE`);
      try {
        for (let i = 0; i < answered; i += 1) {
          const answer = await fetch(`http://localhost:${server.port}/api/v1/auth/login?suite=${suite}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000', Connection: 'close' },
            body: '{}',
          });
          await answer.arrayBuffer();
          expect(answer.status).toBe(400);
        }
        await barrier.waitForQueued(3);
        server.child.send('stop');
        await server.printed('HTTP server closed');
        // Time for a server that does not wait to be gone.
        await new Promise(resolve => setTimeout(resolve, 1500));
      } finally {
        await barrier.release();
      }
      expect(await server.exited).toBe(0);
      expect(server.output()).toContain('Graceful shutdown complete');
      expect(await prisma.auditLog.count({ where })).toBe(answered);
    } finally {
      server.child.kill('SIGKILL');
      await server.exited;
    }
  }, 120000);
});
