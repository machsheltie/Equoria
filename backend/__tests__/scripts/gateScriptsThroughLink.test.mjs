/**
 * Equoria-sdugs — proves CI and doctrine gate scripts still execute when
 * started through a linked directory (junction on Windows, symlink on POSIX),
 * and remain import-safe when loaded as modules.
 *
 * A naive `fileURLToPath(import.meta.url) === process.argv[1]` (or
 * `path.resolve(process.argv[1])`) guard compares a real path against a
 * link path, evaluates to false, and lets the script exit 0 without running
 * its check.
 */

import { afterAll, beforeAll, describe, expect, test } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { expectedFrontendFiles } from '../../../scripts/check-frontend-shards.mjs';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\\/]+$/, '');

function cleanEnv(extra = {}) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^GIT_/i.test(key)) {
      env[key] = value;
    }
  }
  return { ...env, ...extra };
}

function unlinkDirectoryLink(linkPath) {
  if (process.platform === 'win32') {
    rmdirSync(linkPath);
  } else {
    unlinkSync(linkPath);
  }
}

function pathExistsNoFollow(target) {
  try {
    lstatSync(target);
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

function withTempFiles(files, callback) {
  const dir = mkdtempSync(path.join(tmpdir(), 'equoria-link-fixtures-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, content, 'utf8');
    }
    return callback(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

let linkContainerDir;
let linkedRepo;

beforeAll(() => {
  linkContainerDir = mkdtempSync(path.join(tmpdir(), 'equoria-link-repo-'));
  linkedRepo = path.join(linkContainerDir, 'repo-link');
  symlinkSync(repoRoot, linkedRepo, process.platform === 'win32' ? 'junction' : 'dir');
});

afterAll(() => {
  // Remove ONLY the link itself — never recurse through a directory link.
  if (linkedRepo && pathExistsNoFollow(linkedRepo)) {
    unlinkDirectoryLink(linkedRepo);
  }
  if (linkContainerDir && (!linkedRepo || !pathExistsNoFollow(linkedRepo))) {
    rmSync(linkContainerDir, { recursive: true, force: true });
  }
});

function runLinked(scriptRel, args = [], extraEnv = {}) {
  return spawnSync(process.execPath, [path.join(linkedRepo, scriptRel), ...args], {
    cwd: linkedRepo,
    env: cleanEnv(extraEnv),
    encoding: 'utf8',
  });
}

describe('Equoria-sdugs — gate scripts run when started through a linked path', () => {
  test('check-frontend-shards fails on a bad report and prints its pass line on a good report', () => {
    const git = args =>
      spawnSync('git', ['-C', repoRoot, ...args], {
        env: cleanEnv(),
        encoding: 'utf8',
      });
    const head = git(['rev-parse', 'HEAD']).stdout.trim();
    const tracked = git(['ls-files', '-z', '--', 'frontend/src']).stdout.split('\0').filter(Boolean);
    const all = expectedFrontendFiles(tracked);
    expect(all.length).toBeGreaterThan(2);

    const makeReport = (shard, files) =>
      JSON.stringify({
        commit: head,
        shard,
        shards: 2,
        files: files.map(each => ({ ...each, state: 'passed' })),
      });
    const sent = secondFiles => ({
      'results/blob-1.json': '[]',
      'results/blob-2.json': '[]',
      'lists/files-1.json': makeReport(1, all.slice(0, 1)),
      'lists/files-2.json': makeReport(2, secondFiles),
    });

    const bad = withTempFiles(sent(all.slice(2)), dir =>
      runLinked('scripts/check-frontend-shards.mjs', [path.join(dir, 'results'), '2', path.join(dir, 'lists')], {
        SHARD_RESULT: 'success',
      }),
    );
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('not run by any shard');
    expect(bad.stderr).toContain(all[1].file);

    const good = withTempFiles(sent(all.slice(1)), dir =>
      runLinked('scripts/check-frontend-shards.mjs', [path.join(dir, 'results'), '2', path.join(dir, 'lists')], {
        SHARD_RESULT: 'success',
      }),
    );
    expect(good.status).toBe(0);
    expect(good.stdout).toMatch(/All 2 frontend shards passed/);
  });

  test('audit-with-allowlist exits 3 on an expired allowlist through a linked path', () => {
    const expiredAllowlist = JSON.stringify({
      allowlist: [
        {
          id: 'GHSA-0000-0000-0000',
          justification: 'Synthetic expired entry for linked-path gate test',
          expires: '2020-01-01',
        },
      ],
    });

    const result = withTempFiles({ 'expired-allowlist.json': expiredAllowlist }, dir =>
      runLinked('scripts/audit-with-allowlist.mjs', ['.', 'high', path.join(dir, 'expired-allowlist.json')]),
    );
    expect(result.status).toBe(3);
    expect(result.stderr).toContain('past expiry');
  });

  test('check-no-radix-imports prints its result line through a linked path', () => {
    const result = runLinked('scripts/doctrine-checks/check-no-radix-imports.mjs');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('[no-radix-imports] OK');
  });

  test('check-definition prints "none" for HEAD..HEAD through a linked path', () => {
    const result = runLinked('scripts/preflight/check-definition.mjs', [repoRoot, 'HEAD', 'HEAD']);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('none');
  });

  test('importing the gate scripts through the linked path runs nothing', () => {
    const targets = [
      'scripts/check-frontend-shards.mjs',
      'scripts/audit-with-allowlist.mjs',
      'scripts/doctrine-checks/check-no-radix-imports.mjs',
      'scripts/preflight/check-definition.mjs',
    ].map(rel => pathToFileURL(path.join(linkedRepo, rel)).href);

    const probe = `
      for (const specifier of ${JSON.stringify(targets)}) {
        await import(specifier);
      }
    `;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', probe], {
      cwd: linkedRepo,
      env: cleanEnv(),
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toBe('');
  });
});
