/** The real server, started once, for tests of what a start does (Equoria-82zoc). */

import { expect } from '@jest/globals';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../../../packages/database/prismaClient.mjs';

/** The newest record of a scheduled job. */
export const lastRun = jobName =>
  prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });

/**
 * One real server process, in production mode as on the live site, on this suite's database: it
 * starts, its staff pay run is recorded, and it is stopped.
 */
export async function startServerOnce() {
  const { JEST_WORKER_ID: _worker, ...env } = process.env;
  const secret = () => `${randomBytes(48).toString('base64url')}aA1!`;
  const since = (await lastRun('staffPayCatchUp'))?.id ?? 0;
  const child = spawn(process.execPath, ['--max-old-space-size=512', 'backend/server.mjs'], {
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
    env: {
      ...env,
      NODE_ENV: 'production',
      PORT: '0',
      JWT_SECRET: secret(),
      JWT_REFRESH_SECRET: secret(),
      ALLOWED_ORIGINS: 'https://example.com',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      output += chunk;
    });
  }
  const exited = once(child, 'exit');
  try {
    const deadline = Date.now() + 60000;
    for (;;) {
      const run = await lastRun('staffPayCatchUp');
      if (run && run.id > since) {
        expect(run.status).toBe('success');
        return;
      }
      if (child.exitCode !== null || Date.now() > deadline) {
        throw new Error(
          `the server never settled staff pay. Its output ended:\n${output.slice(-3000)}`,
        );
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  } finally {
    child.kill('SIGKILL');
    await exited;
  }
}
