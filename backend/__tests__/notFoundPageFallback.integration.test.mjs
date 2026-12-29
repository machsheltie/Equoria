/**
 * The production page fallback never answers for the API (Equoria-8lbew). The routers ignore
 * letter case, so the fallback must too: otherwise an unknown address answers 200 with the page,
 * and the audit trail records a success for something that never happened.
 *
 * Real app in production mode (a child process), real database.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

jest.setTimeout(120000);

const here = path.dirname(fileURLToPath(import.meta.url));
const probePath = path.join(here, './helpers/pageFallbackProductionProbe.mjs');
const distDir = path.join(here, '../../frontend/dist');

const apiAddresses = [
  '/api',
  '/API',
  '/Api/',
  '/API?x=1',
  '/api/v1/auth/nothing',
  '/API/V1/auth/nothing',
  '/Api/v1/Auth/Nothing',
  '/api/V1/auth/nothing',
  '/API/nothing',
  '/HEALTH/nothing',
  '/Api-Docs/nothing',
];
const pageAddresses = ['/apiary', '/Apiary', '/horses/5', '/healthy-horses'];

const prefix = `fallback${randomBytes(5).toString('hex')}`;
const cleanup = createCleanupTracker();
let player;
let result;

/** app.mjs needs a built page to fall back to; a checkout without a build gets a stand-in. */
function ensureBuiltPage() {
  const page = path.join(distDir, 'index.html');
  if (existsSync(page)) {
    return;
  }
  const madeDir = !existsSync(distDir);
  mkdirSync(distDir, { recursive: true });
  writeFileSync(page, '<!doctype html><html><body>stand-in page</body></html>\n');
  cleanup.add(() => {
    unlinkSync(page);
    if (madeDir) {
      rmdirSync(distDir);
    }
  }, 'stand-in page');
}

beforeAll(async () => {
  ensureBuiltPage();
  player = await prisma.user.create({
    data: {
      username: prefix,
      email: `${prefix}@test.com`,
      password: 'not-a-real-hash',
      firstName: 'Page',
      lastName: 'Fallback',
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });
  cleanup.add(() => prisma.user.delete({ where: { id: player.id } }), 'player');
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userAgent: prefix } }), 'audit rows');

  const child = spawnSync(process.execPath, ['--experimental-vm-modules', probePath], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      // Production refuses the test secrets, and allows only the origins named here.
      JWT_SECRET: 'StrongProdTestSecret1234567890ABCDE',
      JWT_REFRESH_SECRET: 'StrongRefreshProdTestSecret123456789',
      ALLOWED_ORIGINS: 'http://localhost:3000',
      LOG_LEVEL: 'error',
      FALLBACK_PROBE_PLAYER: JSON.stringify({ id: player.id, email: player.email, role: 'user' }),
      FALLBACK_PROBE_AGENT: prefix,
      FALLBACK_PROBE_URLS: JSON.stringify([...apiAddresses, ...pageAddresses]),
    },
    encoding: 'utf-8',
    timeout: 90000,
    killSignal: 'SIGKILL',
  });
  const match = child.stdout?.match(/__fallbackProbeJson__(.*?)__fallbackProbeJson__/);
  if (child.status !== 0 || !match) {
    throw new Error(
      `page fallback probe exited with ${child.status}\nstdout:\n${child.stdout}\nstderr:\n${child.stderr}`,
    );
  }
  result = JSON.parse(match[1]);
});

afterAll(async () => {
  await cleanup.run();
}, 30000);

describe('production page fallback (Equoria-8lbew)', () => {
  it.each(apiAddresses)('answers %s with the API 404, never the page', url => {
    expect(result.answers[`GET ${url}`]).toEqual({
      status: 404,
      type: 'application/json',
      message: 'Route not found',
    });
  });

  it.each(pageAddresses)('still gives the page at %s', url => {
    expect(result.answers[`GET ${url}`]).toMatchObject({ status: 200, type: 'text/html' });
  });

  it('records a signed-in change to an unknown address as a failure', () => {
    expect(result.answers['POST /API/V1/auth/nothing']).toEqual({
      status: 404,
      type: 'application/json',
      message: 'Route not found',
    });
    expect(result.records).toEqual([{ userId: player.id, statusCode: 404, success: false }]);
  });
});
