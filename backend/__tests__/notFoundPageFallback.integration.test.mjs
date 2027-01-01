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
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';

jest.setTimeout(120000);

const here = path.dirname(fileURLToPath(import.meta.url));
const probePath = path.join(here, './helpers/pageFallbackProductionProbe.mjs');
const realPage = path.join(here, '../../frontend/dist/index.html');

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
  // Beside the mounted addresses: a mistyped health check must not look healthy.
  '/healthz',
  '/api-docs.json',
  '/api-info/x',
  // Forms only a hand-written request has; the routers read some of them as an API address.
  '/api%2Fv1/x',
  '//api/v1/auth/nothing',
  '/api\\v1/auth/nothing',
  '/api\\v1/auth/nothing#x',
  'http://x/api/v1/auth/nothing',
  'http://x/API/v1/auth/nothing',
  // A percent sign that is not a valid code (Equoria-nq5x9).
  '/api/50%',
  '/API/v1/auth/nothing%',
  '/health/%E0%A4%A',
];
const pageAddresses = ['/horses/5', '/Horses/5?from=/api/v1', '/my-stable/health', 'http://x/horses/5'];
// A typed or reloaded address with a percent sign that is not a valid code (Equoria-nq5x9).
const badPercentAddresses = ['/players/50%', '/players/%', '/horses/%E0%A4%A', '/50%?from=/players'];
// Encoded ways out of the static folders: each gets the page, never a file from outside them.
const traversalAddresses = [
  '/..%2f..%2fpackage.json',
  '/%2e%2e%2f%2e%2e%2fbackend%2f.env',
  '/assets/..%2f..%2f..%2fbackend%2fapp.mjs',
  '/..%5c..%5cbackend%5capp.mjs',
  '/..%2f50%',
];
// A real API route with a value that cannot be decoded.
const badRouteValue = '/api/v1/breeds/50%';
const unknownChanges = ['/API/V1/auth/nothing', 'http://x/api/v1/auth/nothing', '/api\\v1/auth/nothing#x'];

const prefix = `fallback${randomBytes(5).toString('hex')}`;
const ownPage = `<!doctype html><html><body>page of ${prefix}</body></html>`;
const ownFile = `file of ${prefix}`;
const cleanup = createCleanupTracker();
let realPageBefore;
let realPageDuring;
let player;
let result;

/**
 * A built page of this suite's own, in a temporary folder the app is pointed at. The real
 * frontend/dist is never written to or cleaned, also when the run is stopped half-way.
 */
function makeBuiltPage() {
  const dir = mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  cleanup.add(() => rmSync(dir, { recursive: true }), 'temporary page folder');
  writeFileSync(path.join(dir, 'index.html'), ownPage);
  writeFileSync(path.join(dir, `${prefix}.txt`), ownFile);
  return dir;
}

const stateOfRealPage = () => (existsSync(realPage) ? statSync(realPage).mtimeMs : null);

beforeAll(async () => {
  realPageBefore = stateOfRealPage();
  const pageDir = makeBuiltPage();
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
      FRONTEND_DIST_DIR: pageDir,
      FALLBACK_PROBE_HEADER_URLS: JSON.stringify(badPercentAddresses),
      FALLBACK_PROBE_POSTS: JSON.stringify(unknownChanges),
      FALLBACK_PROBE_URLS: JSON.stringify([
        ...apiAddresses,
        ...pageAddresses,
        ...badPercentAddresses,
        ...traversalAddresses,
        badRouteValue,
        `/${prefix}.txt`,
      ]),
    },
    encoding: 'utf-8',
    timeout: 90000,
    killSignal: 'SIGKILL',
  });
  realPageDuring = stateOfRealPage();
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
    expect(result.answers[`GET ${url}`]).toEqual({
      status: 200,
      type: 'text/html',
      message: ownPage,
    });
  });

  it.each([...badPercentAddresses, ...traversalAddresses])('gives the page, and nothing else, at %s', url => {
    expect(result.answers[`GET ${url}`]).toEqual({
      status: 200,
      type: 'text/html',
      message: ownPage,
    });
  });

  it.each(badPercentAddresses)('sends the security headers, to GET and HEAD, at %s', url => {
    const { get, head } = result.headed[url];
    for (const { status, headers } of [get, head]) {
      expect(status).toBe(200);
      expect(headers['content-security-policy']).toContain("default-src 'self'");
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(headers['strict-transport-security']).toContain('max-age=31536000');
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
      expect(headers['cache-control']).toBe('no-store');
    }
  });

  it.each(badPercentAddresses)('answers HEAD at %s with the page headers and no body', url => {
    const { head } = result.headed[url];
    expect(head.headers['content-type']).toContain('text/html');
    expect(Number(head.headers['content-length'])).toBe(Buffer.byteLength(ownPage));
    expect(head.body).toBe('');
  });

  it('still refuses a value a real API route cannot decode with a JSON error', () => {
    expect(result.answers[`GET ${badRouteValue}`]).toMatchObject({ status: 400, type: 'application/json' });
  });

  it('still serves a built file', () => {
    expect(result.answers[`GET /${prefix}.txt`]).toEqual({ status: 200, type: 'text/plain', message: ownFile });
  });

  it.each(unknownChanges)('refuses a signed-in change to %s', url => {
    expect(result.answers[`POST ${url}`]).toEqual({
      status: 404,
      type: 'application/json',
      message: 'Route not found',
    });
  });

  it('records each of those changes as a failure', () => {
    expect(result.records).toEqual(unknownChanges.map(() => ({ userId: player.id, statusCode: 404, success: false })));
  });

  it('leaves the real built page alone', () => {
    expect(realPageDuring).toBe(realPageBefore);
  });
});
