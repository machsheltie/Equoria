/**
 * Changed tests run on GitHub unless the laptop is asked for by name
 * (Equoria-0frao, owner ruling 2026-12-21).
 *
 * What counts as a GitHub result is in remoteChangedTests.test.mjs. Here the
 * real scripts/preflight/changed-checks.mjs runs as .husky/pre-push runs it,
 * copied with what it imports into a repository of its own. Only GitHub is out
 * of reach: gh is pointed at a proxy that is not there.
 */

import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testMode, withoutGitEnv } from '../../scripts/preflight/changed-checks.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('testMode', () => {
  it('is GitHub unless the laptop is asked for by name', () => {
    expect(testMode({})).toBe('remote');
    expect(testMode({ EQUORIA_CHANGED_TESTS: '' })).toBe('remote');
    expect(testMode({ EQUORIA_CHANGED_TESTS: 'remote' })).toBe('remote');
    expect(testMode({ EQUORIA_CHANGED_TESTS: 'local' })).toBe('local');
    for (const unknown of ['skip', 'Local', 'local ', '0', 'false']) {
      expect(testMode({ EQUORIA_CHANGED_TESTS: unknown })).toBeNull();
    }
  });
});

describe('changed-checks.mjs, as the pre-push hook runs it', () => {
  let cwd;
  let master;
  let head;

  // A push whose change has no code: the laptop path has no test to run and
  // passes, so only a missing GitHub result can refuse it.
  beforeAll(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'changedTestsDefault-'));
    const git = (...args) => {
      const out = spawnSync('git', args, { cwd, encoding: 'utf8', env: withoutGitEnv() });
      expect(out.status).toBe(0);
      return out.stdout.trim();
    };
    const write = (rel, text) => {
      fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
      fs.writeFileSync(path.join(cwd, rel), text);
    };
    const commit = message => {
      git('add', '-A');
      git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message);
      return git('rev-parse', 'HEAD');
    };
    git('init', '-q');
    fs.cpSync(path.join(root, 'scripts/preflight'), path.join(cwd, 'scripts/preflight'), { recursive: true });
    const memoryCheck = 'backend/scripts/test-memory-preflight.mjs';
    write(memoryCheck, fs.readFileSync(path.join(root, memoryCheck), 'utf8'));
    write('backend/jest.config.mjs', 'export default { testPathIgnorePatterns: [] };\n');
    master = commit('master');
    write('docs/note.md', 'a change with no code\n');
    head = commit('change');
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  const push = (mode, remoteRef = 'refs/heads/master') => {
    const { EQUORIA_CHANGED_TESTS: _ambient, ...env } = withoutGitEnv();
    const out = spawnSync(process.execPath, [path.join(cwd, 'scripts/preflight/changed-checks.mjs')], {
      cwd,
      encoding: 'utf8',
      input: `refs/heads/bead/x ${head} ${remoteRef} ${master}\n`,
      env: {
        ...env,
        HTTPS_PROXY: 'http://127.0.0.1:9',
        ...(mode === undefined ? {} : { EQUORIA_CHANGED_TESTS: mode }),
      },
    });
    return { status: out.status, log: out.stderr };
  };

  it.each([[undefined], [''], ['remote']])(
    'refuses when GitHub is out of reach and never falls back to the laptop (EQUORIA_CHANGED_TESTS=%s)',
    mode => {
      const { status, log } = push(mode);
      expect(log).toMatch(/BLOCKED \(githubUnreachable\)/);
      expect(log).not.toMatch(/nothing to run|jest on|vitest on/);
      expect(status).toBe(1);
    },
  );

  it('lets a push to another branch through by default, and says its tests were not run', () => {
    const { status, log } = push(undefined, 'refs/heads/bead/x');
    expect(log).toMatch(/NOT TESTED: refs\/heads\/bead\/x/);
    expect(log).not.toMatch(/BLOCKED|REFUSED|nothing to run/);
    expect(status).toBe(0);
  });

  it('takes the laptop path only for "local", and says so', () => {
    const local = push('local');
    expect(local.log).toMatch(/on this laptop, asked for by name/);
    expect(local.log).not.toMatch(/BLOCKED/);
    expect(local.status).toBe(0);
    const unknown = push('skip');
    expect(unknown.log).toMatch(/REFUSED: EQUORIA_CHANGED_TESTS="skip"/);
    expect(unknown.status).toBe(1);
  });
});
