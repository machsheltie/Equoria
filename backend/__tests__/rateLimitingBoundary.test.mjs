import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const defaultImportTarget = path.join(backendDir, 'middleware', 'rateLimiting', 'rateLimiterFactory.mjs');
const importTarget = path.resolve(process.env.RATE_LIMITING_BOUNDARY_IMPORT_TARGET ?? defaultImportTarget);
const importUrl = pathToFileURL(importTarget).href;

describe('rate limiter module boundaries', () => {
  it('imports the selected target without initializing the Redis lifecycle', () => {
    const childEnv = {
      ...process.env,
      NODE_ENV: 'development',
      REDIS_URL: 'redis://127.0.0.1:1',
      REDIS_BOOT_TIMEOUT_MS: '100',
    };
    delete childEnv[['REDIS', 'DISABLED'].join('_')];
    delete childEnv[['JEST', 'WORKER', 'ID'].join('_')];

    const child = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `const factory = await import(${JSON.stringify(importUrl)});
if (typeof factory.createRateLimiter !== 'function') {
  throw new Error('createRateLimiter was not exported');
}
process.stdout.write('boundaryImportCompleted\\n');
process.exit(0);`,
      ],
      { cwd: backendDir, env: childEnv, encoding: 'utf8', timeout: 10_000 },
    );

    const output = `${child.stdout ?? ''}${child.stderr ?? ''}`;
    expect(child.status).toBe(0);
    expect(output).toContain('boundaryImportCompleted');
    expect(output).not.toContain('[Redis] Initializing connection');
    expect(output).not.toContain('Redis connection error');
  });
});
