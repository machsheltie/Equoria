/**
 * What .husky/pre-push lets out of this laptop (Equoria-k3h3j).
 *
 * A branch other than master goes out after doctrine and lint, untested and
 * saying so. master still needs GitHub's result, which is out of reach here, so
 * no push below may move it. The real hook and every script it calls run under a
 * real `git push` from a temporary repository to a bare one beside it. Only the
 * doctrine rule is planted: the repository's own rules judge the whole tree.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withoutGitEnv } from '../../scripts/preflight/changed-checks.mjs';
import { branchPrefix } from '../../scripts/preflight/remote-selection.mjs';
import { acceptRemoteResult } from '../../scripts/preflight/remote-verify.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const masterRef = 'refs/heads/master';
const badLint = { 'backend/data.json': '{"a":1,\n\n\n"b":   2}' };

describe('acceptRemoteResult: which pushes need no result', () => {
  const sha = 'a'.repeat(40);
  const base = 'b'.repeat(40);
  const line = (remoteRef, remoteSha = base) => `refs/heads/bead/x ${sha} ${remoteRef} ${remoteSha}\n`;
  // GitHub would say yes to anything, so only the ref rules can refuse.
  const ask = async refsText => {
    const asked = [];
    const lines = [];
    const verify = async input => {
      asked.push(input);
      return { ok: true, reasons: [], run: null };
    };
    const accepted = await acceptRemoteResult({ refsText, verify, log: l => lines.push(l) });
    return { accepted, asked, lines };
  };

  it('lets any other branch through without a verdict, and says it is not tested', async () => {
    for (const name of ['bead/Equoria-k3h3j', 'codex/x', 'develop', 'remoteChecks', 'master-fix', 'fix/master.v2']) {
      const result = await ask(line(`refs/heads/${name}`, '0'.repeat(40)));
      expect(result).toMatchObject({ accepted: true, asked: [] });
      expect(result.lines[0]).toContain(`NOT TESTED: refs/heads/${name}`);
    }
  });

  it('refuses a tag, several refs at once, an unclear name or line, and a run without refs', async () => {
    const branch = line('refs/heads/bead/x');
    for (const refsText of [
      line(`refs/tags/${branchPrefix}x`),
      line('refs/tags/master'),
      line('refs/notes/commits'),
      line('refs/for/master'),
      line('master'),
      line(`refs/heads/${branchPrefix}x`) + line('refs/heads/master'),
      branch + line('refs/heads/master'),
      branch + line('refs/heads/bead/y'),
      branch + line('refs/tags/v1'),
      // Names that differ from master or remoteCheck/ only by case or a prefix.
      line('refs/heads/Master'),
      line('refs/heads/MASTER'),
      line('refs/heads/origin/master'),
      line('refs/heads/refs/heads/master'),
      line('refs/heads/HEAD'),
      line('refs/heads/remotecheck/x'),
      line('refs/heads/m\u0430ster'), // a Cyrillic letter
      line('refs/heads/'),
      // Lines git would not write for one plain push.
      `${branch}refs/heads/bead/x ${sha} refs/heads/master\n`,
      `garbage\n${branch}`,
      `pick ${sha} refs/heads/bead/x ${base} ${sha} ${masterRef} ${base}\n`,
      `refs/heads/bead/x ${sha.slice(1)} refs/heads/bead/x ${base}\n`,
      `refs/heads/bead/x ${sha} refs/heads/bead/x\u00a0refs/heads/master ${base}\n`,
      'garbage\n',
      '\n',
      '',
    ]) {
      const result = await ask(refsText);
      expect(result).toMatchObject({ accepted: false, asked: [] });
      expect(result.lines.join()).toMatch(/REFUSED/);
    }
  });
});

describe('git push through the pre-push hook', () => {
  let dir;
  let cwd;
  let remote;
  let master;

  // Neither the hook's GIT_* variables nor this shell's settings may leak in.
  const cleanEnv = (extra = {}) => ({
    ...Object.fromEntries(Object.entries(withoutGitEnv()).filter(([name]) => !/^EQUORIA_/i.test(name))),
    HTTPS_PROXY: 'http://127.0.0.1:9', // GitHub is not there
    ...extra,
  });
  const run = (args, { at = cwd, env } = {}) =>
    spawnSync('git', args, { cwd: at, encoding: 'utf8', env: cleanEnv(env) });
  const git = (...args) => {
    const out = run(args);
    expect(`${out.status} ${out.stderr}`).toMatch(/^0 /);
    return out.stdout.trim();
  };
  const write = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
    fs.writeFileSync(path.join(cwd, rel), text);
  };
  const commit = (files, message = 'change') => {
    for (const [rel, text] of Object.entries(files)) {
      write(rel, text);
    }
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const remoteRefs = () =>
    Object.fromEntries(
      run(['for-each-ref', '--format=%(refname) %(objectname)'], { at: remote })
        .stdout.split('\n')
        .filter(Boolean)
        .map(line => line.split(' ')),
    );
  const push = (args, env) => {
    const out = run(['push', 'origin', ...args], { env });
    return { status: out.status, log: out.stderr + out.stdout };
  };
  const expectRefused = ({ status, log }, reason) => {
    expect(log).toMatch(reason);
    expect(status).not.toBe(0);
    expect(remoteRefs()).toEqual({ [masterRef]: master });
  };

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prePushHook-'));
    cwd = path.join(dir, 'work');
    remote = path.join(dir, 'remote.git');
    fs.mkdirSync(cwd);
    git('init', '-q', '--bare', remote);
    git('init', '-q');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@example.com');
    git('config', 'core.autocrlf', 'false');
    git('remote', 'add', 'origin', remote);
    for (const rel of [
      '.husky/pre-push',
      'scripts/session/session-guard.sh',
      'scripts/doctrine-checks/run-all.sh',
      'backend/scripts/test-memory-preflight.mjs',
    ]) {
      write(rel, fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n'));
    }
    // Git skips a hook that is not executable, which would let every push through.
    fs.chmodSync(path.join(cwd, '.husky/pre-push'), 0o755);
    fs.cpSync(path.join(root, 'scripts/preflight'), path.join(cwd, 'scripts/preflight'), { recursive: true });
    write('scripts/doctrine-checks/check-planted.sh', 'test ! -e docs/violation.md\n');
    write('backend/jest.config.mjs', 'export default { testPathIgnorePatterns: [] };\n');
    // The real prettier, reached by path so that no shared folder is linked in here.
    const prettier = ['backend', '.']
      .map(base => path.join(root, base, 'node_modules/prettier/bin/prettier.cjs'))
      .find(file => fs.existsSync(file));
    write('node_modules/prettier/bin/prettier.cjs', `require(${JSON.stringify(prettier)});\n`);
    write('.gitignore', 'node_modules/\n');
    git('checkout', '-q', '-b', 'bead/x');
    master = commit({}, 'master');
    git('push', '-q', 'origin', `HEAD:${masterRef}`);
    git('config', 'core.hooksPath', '.husky');
  });

  beforeEach(() => {
    git('reset', '-q', '--hard', master);
    for (const ref of Object.keys(remoteRefs())) {
      if (ref !== masterRef) {
        run(['update-ref', '-d', ref], { at: remote });
      }
    }
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it.each([['bead/x'], ['codex/x'], ['develop']])(
    'sends %s out after doctrine and lint, and says it is untested',
    name => {
      const head = commit({ 'backend/data.json': '{ "a": 1 }\n' });
      const { status, log } = push([`HEAD:refs/heads/${name}`]);
      expect(log).toMatch(/All 1 doctrine checks passed/);
      expect(log).toMatch(/backend prettier --check on 1 file/);
      expect(log).toContain(`NOT TESTED: refs/heads/${name}`);
      expect(log).not.toMatch(/result for this exact commit is required/);
      expect(status).toBe(0);
      expect(remoteRefs()).toEqual({ [masterRef]: master, [`refs/heads/${name}`]: head });
    },
  );

  it('refuses a branch whose changed file fails lint, although no test result is needed', () => {
    commit(badLint);
    expectRefused(push(['bead/x']), /FAILED: backend prettier --check/);
  });

  it('refuses a request for GitHub tests when lint fails', () => {
    commit(badLint);
    expectRefused(push(['HEAD:refs/heads/remoteCheck/x']), /FAILED: backend prettier --check/);
  });

  it('refuses a branch that breaks doctrine', () => {
    commit({ 'docs/violation.md': 'x\n' });
    expectRefused(push(['bead/x']), /1 of 1 doctrine checks failed/);
  });

  it('still lets the landing script ask GitHub for a run', () => {
    const head = commit({ 'docs/note.md': 'x\n' });
    expect(push(['HEAD:refs/heads/remoteCheck/x'], { EQUORIA_CHANGED_TESTS: 'remote' }).status).toBe(0);
    expect(remoteRefs()['refs/heads/remoteCheck/x']).toBe(head);
  });

  it.each([
    ['HEAD:master', ['HEAD:master']],
    ['HEAD:refs/heads/master', ['HEAD:refs/heads/master']],
    ['a forced push', ['--force', 'HEAD:master']],
    ['a forced refspec', ['+HEAD:master']],
  ])('refuses master without a result from GitHub: %s', (_name, args) => {
    commit({ 'docs/note.md': 'x\n' });
    expectRefused(push(args), /BLOCKED \(githubUnreachable\)/);
  });

  it.each([
    ['a branch and master', ['HEAD:refs/heads/bead/x', 'HEAD:master'], /one branch at a time/],
    ['master and a branch', ['HEAD:master', 'HEAD:refs/heads/bead/x'], /one branch at a time/],
    ['a branch and a tag', ['HEAD:refs/heads/bead/x', 'HEAD:refs/tags/v1'], /one branch at a time/],
    ['a tag', ['HEAD:refs/tags/v1'], /REFUSED: refs\/tags\/v1 is not a branch/],
    ['master in another case', ['HEAD:refs/heads/Master'], /REFUSED: refs\/heads\/Master/],
  ])('refuses %s', (_name, args, reason) => {
    commit({ 'docs/note.md': 'x\n' });
    expectRefused(push(args), reason);
  });

  it('refuses master when a branch is deleted in the same push', () => {
    run(['update-ref', 'refs/heads/gone', master], { at: remote });
    commit({ 'docs/note.md': 'x\n' });
    const { status, log } = push([':refs/heads/gone', 'HEAD:master']);
    expect(log).toMatch(/one branch at a time/);
    expect(status).not.toBe(0);
    expect(remoteRefs()[masterRef]).toBe(master);
  });

  // Git copies the source into the hook's line as typed, spaces included, so
  // the first four words of this push to master describe a push to bead/x.
  it('refuses a push to master whose source is worded as a push to a branch', () => {
    const head = commit({ 'docs/note.md': 'x\n' });
    const words = `pick ${head} refs/heads/bead/x ${master}`;
    git('tag', '-f', 'hidden', git('commit-tree', '-p', head, '-m', words, 'HEAD^{tree}'));
    try {
      expectRefused(push([`:/${words}:${masterRef}`]), /cannot read what is being pushed/);
    } finally {
      git('tag', '-d', 'hidden');
    }
  });

  it('refuses an unknown EQUORIA_CHANGED_TESTS for a branch too', () => {
    commit({ 'docs/note.md': 'x\n' });
    expectRefused(push(['bead/x'], { EQUORIA_CHANGED_TESTS: 'skip' }), /EQUORIA_CHANGED_TESTS="skip"/);
  });

  it('refuses to rewrite a branch unless that is asked for by name', () => {
    commit({ 'docs/note.md': 'one\n' });
    expect(push(['bead/x']).status).toBe(0);
    git('reset', '-q', '--hard', master);
    const rewritten = commit({ 'docs/note.md': 'two\n' });
    const refused = push(['--force', 'bead/x']);
    expect(refused.log).toMatch(/not an ancestor/);
    expect(refused.status).not.toBe(0);
    expect(push(['--force', 'bead/x'], { EQUORIA_PUSH_ALLOW_NON_FF: '1' }).status).toBe(0);
    expect(remoteRefs()).toEqual({ [masterRef]: master, 'refs/heads/bead/x': rewritten });
  });

  it('says there is nothing to push when the remote already has the commit', () => {
    commit({ 'docs/note.md': 'x\n' });
    expect(push(['bead/x']).status).toBe(0);
    const again = push(['bead/x']);
    expect(again.log).toMatch(/REFUSED: nothing to push/);
    expect(again.log).not.toMatch(/exactly one|one branch at a time/);
    expect(again.status).not.toBe(0);
  });

  it('lets a branch be deleted', () => {
    run(['update-ref', 'refs/heads/bead/x', master], { at: remote });
    expect(push(['--delete', 'bead/x']).status).toBe(0);
    expect(remoteRefs()).toEqual({ [masterRef]: master });
  });
});
