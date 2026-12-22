/**
 * Changed tests on GitHub before landing (Equoria-0frao).
 *
 * GitHub's REST API is the only third-party boundary: the responses below are
 * recorded from this repository (trimmed to the fields the code reads) and fed
 * to the pure decision. Every blocking case starts from the accepted one and
 * changes a single thing, so a case can only pass for its own reason.
 */
import { afterEach, describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import backendJest from '../jest.config.mjs';
import { definitionChanges, isHarmlessManifestChange } from '../../scripts/preflight/check-definition.mjs';
import { withoutGitEnv } from '../../scripts/preflight/changed-checks.mjs';
import { backendArgv, summarizeReport } from '../../scripts/preflight/remote-run.mjs';
import {
  alwaysTests,
  artifactName,
  branchPrefix,
  evidenceFileName,
  isCheckDefinition,
  jobName,
  migrationTests,
  requiredSteps,
  requiredTests,
  selectForCommit,
  workflowPath,
} from '../../scripts/preflight/remote-selection.mjs';
import { acceptRemoteResult, decideRemoteResult, waitForVerdict } from '../../scripts/preflight/remote-verify.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sha = 'a'.repeat(40);
const base = 'b'.repeat(40);
const otherSha = 'c'.repeat(40);
const repository = { full_name: 'machsheltie/Equoria' };
const horseTest = 'backend/modules/horses/__tests__/horseService.test.mjs';
const pageTest = 'frontend/src/pages/StablePage.test.tsx';

/** A landing GitHub has proved; `change` edits one part of it. */
function proved(change = () => {}) {
  const input = {
    sha,
    base,
    expectedBase: base,
    selection: {
      backend: [...alwaysTests, horseTest],
      frontend: [pageTest],
      changedTests: [horseTest, pageTest],
      definitionChanges: [],
      problems: [],
    },
    runs: {
      total_count: 1,
      workflow_runs: [
        {
          id: 50923461909,
          path: workflowPath,
          event: 'push',
          status: 'completed',
          conclusion: 'success',
          head_branch: `${branchPrefix}0frao`,
          head_sha: sha,
          run_attempt: 1,
          run_number: 7,
          repository,
          head_repository: repository,
        },
      ],
    },
    jobs: {
      total_count: 1,
      jobs: [
        {
          name: jobName,
          status: 'completed',
          conclusion: 'success',
          head_sha: sha,
          steps: ['Set up job', ...requiredSteps, 'Complete job'].map(name => ({
            name,
            conclusion: 'success',
          })),
        },
      ],
    },
    evidence: {
      schema: 1,
      repository: repository.full_name,
      runId: 50923461909,
      runAttempt: 1,
      sha,
      base,
      files: [...alwaysTests, horseTest, pageTest].map(file => ({
        file,
        passed: 3,
        failed: 0,
        notRun: 0,
      })),
    },
  };
  change(input, input.runs.workflow_runs[0]);
  return input;
}

const tempRoots = [];
afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

/** A real git repository in a temporary directory, removed after the test. */
function tempRepo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'remoteChangedTests-'));
  tempRoots.push(cwd);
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
  return { cwd, write, commit };
}

const codes = verdict => verdict.reasons.map(r => r.code);

describe('decideRemoteResult', () => {
  it('accepts a successful run of every needed test for exactly this commit and master', () => {
    expect(decideRemoteResult(proved())).toMatchObject({ ok: true, waitable: false, reasons: [] });
  });

  const blocked = [
    ['no run at all', i => (i.runs = { total_count: 0, workflow_runs: [] }), 'runMissing'],
    ['a run for another commit', (i, run) => (run.head_sha = otherSha), 'runMissing'],
    ['a run of another workflow', (i, run) => (run.path = '.github/workflows/test.yml'), 'runMissing'],
    ['a pull-request run', (i, run) => (run.event = 'pull_request'), 'runMissing'],
    ['a run on another branch', (i, run) => (run.head_branch = 'master'), 'runMissing'],
    ['a run from a fork', (i, run) => (run.head_repository = { full_name: 'someone/Equoria' }), 'runMissing'],
    ['a run list cut short', i => (i.runs.total_count = 101), 'runsUnreadable'],
    ['an unreadable run list', i => (i.runs = { message: 'Not Found' }), 'runsUnreadable'],
    ['a queued run', (i, run) => Object.assign(run, { status: 'queued', conclusion: null }), 'runNotFinished'],
    [
      'a run in progress',
      (i, run) => Object.assign(run, { status: 'in_progress', conclusion: null }),
      'runNotFinished',
    ],
    ['a failed run', (i, run) => (run.conclusion = 'failure'), 'runNotSuccessful'],
    ['a cancelled run', (i, run) => (run.conclusion = 'cancelled'), 'runNotSuccessful'],
    ['a skipped run', (i, run) => (run.conclusion = 'skipped'), 'runNotSuccessful'],
    ['a timed-out run', (i, run) => (run.conclusion = 'timed_out'), 'runNotSuccessful'],
    ['a neutral run', (i, run) => (run.conclusion = 'neutral'), 'runNotSuccessful'],
    ['a skipped job in a green run', i => (i.jobs.jobs[0].conclusion = 'skipped'), 'jobNotProved'],
    ['a missing job', i => (i.jobs = { total_count: 0, jobs: [] }), 'jobNotProved'],
    ['no answer about jobs', i => (i.jobs = null), 'jobNotProved'],
    [
      'a skipped test step in a green job',
      i => (i.jobs.jobs[0].steps.find(s => s.name === 'Run changed tests').conclusion = 'skipped'),
      'stepNotProved',
    ],
    [
      'a job without the test step',
      i => (i.jobs.jobs[0].steps = i.jobs.jobs[0].steps.filter(s => s.name !== 'Run changed tests')),
      'stepNotProved',
    ],
    ['no evidence', i => (i.evidence = null), 'evidenceMissing'],
    ['evidence of another commit', i => (i.evidence.sha = otherSha), 'evidenceWrongCommit'],
    ['evidence of another run', i => (i.evidence.runId = 1), 'evidenceWrongRun'],
    ['evidence of an earlier attempt', (i, run) => (run.run_attempt = 2), 'evidenceWrongRun'],
    ['tests run against an older master', i => (i.evidence.base = otherSha), 'staleBase'],
    ['a master that moved since the push began', i => (i.expectedBase = otherSha), 'staleBase'],
    ['zero tests run when tests changed', i => (i.evidence.files = []), 'testsNotProved'],
    ['one needed test not run', i => i.evidence.files.pop(), 'testsNotProved'],
    ['a needed test skipped whole', i => (i.evidence.files[1].passed = 0), 'testsNotProved'],
    ['a needed test with skipped tests', i => (i.evidence.files[1].notRun = 61), 'testsNotProved'],
    ['a needed test without a skip count', i => delete i.evidence.files[1].notRun, 'testsNotProved'],
    ['a needed test with a failure', i => (i.evidence.files[1].failed = 1), 'testsNotProved'],
    ['a selection of nothing', i => Object.assign(i.selection, { backend: [], frontend: [] }), 'noTestsSelected'],
    ['a selection problem', i => i.selection.problems.push('not rebased'), 'selectionFailed'],
    ['no selection', i => (i.selection = null), 'selectionFailed'],
    ['a commit that edits the check', i => i.selection.definitionChanges.push(workflowPath), 'checkDefinitionChanged'],
    ['an unknown master', i => (i.base = null), 'masterUnknown'],
    ['a short SHA', i => (i.sha = 'aaaaaaa'), 'badCommit'],
    ['an error from GitHub', i => (i.errors = ['gh api failed']), 'githubUnreachable'],
  ];

  it.each(blocked)('blocks %s', (_name, change, code) => {
    const verdict = decideRemoteResult(proved(change));
    expect(verdict.ok).toBe(false);
    expect(codes(verdict)).toContain(code);
  });

  it('judges the newest run, so a later failure or queued re-run is not hidden by an older pass', () => {
    for (const [status, conclusion, code] of [
      ['completed', 'failure', 'runNotSuccessful'],
      ['queued', null, 'runNotFinished'],
    ]) {
      const verdict = decideRemoteResult(
        proved((i, run) => {
          i.runs.total_count = 2;
          i.runs.workflow_runs.push({ ...run, id: 2, run_number: 8, status, conclusion });
        }),
      );
      expect(codes(verdict)).toEqual([code]);
    }
  });

  it('ignores runs up to newerThan, so a just-requested run is waited for', () => {
    const failedEarlier = proved((i, run) => (run.conclusion = 'failure'));
    const verdict = decideRemoteResult({ ...failedEarlier, newerThan: 7 });
    expect(codes(verdict)).toEqual(['runMissing']);
    expect(verdict.waitable).toBe(true);
    expect(decideRemoteResult({ ...proved(), newerThan: 6 }).ok).toBe(true);
  });

  it('blocks when GitHub cannot be reached at all', () => {
    const verdict = decideRemoteResult({
      sha,
      base: null,
      selection: null,
      runs: null,
      jobs: null,
      evidence: null,
      errors: ['gh api failed: no such host'],
    });
    expect(verdict.ok).toBe(false);
    expect(codes(verdict)).toEqual(['githubUnreachable', 'masterUnknown']);
  });

  it('waits only for what time can clear', () => {
    const waits = change => decideRemoteResult(proved(change)).waitable;
    expect(waits((i, run) => (run.status = 'queued'))).toBe(true);
    expect(waits((i, run) => (run.head_sha = otherSha))).toBe(true);
    expect(waits((i, run) => (run.conclusion = 'failure'))).toBe(false);
    expect(
      waits((i, run) => {
        run.status = 'queued';
        i.selection.problems.push('not rebased');
      }),
    ).toBe(false);
  });
});

describe('waiting for GitHub', () => {
  const noAnswer = message => ({
    sha,
    base: null,
    selection: null,
    runs: null,
    jobs: null,
    evidence: null,
    errors: [message],
  });
  const blips = {
    'the first call': noAnswer('gh api failed: dial tcp: no such host'),
    'the run list': { ...proved(), runs: null, jobs: null, evidence: null, errors: ['gh api failed: HTTP 502'] },
    'the job list': { ...proved(), jobs: null, evidence: null, errors: ['gh api failed: ETIMEDOUT'] },
    'the evidence download': { ...proved(), evidence: null, errors: ['gh run failed: connection reset'] },
  };
  const wait = async (answers, waitMinutes = 5) => {
    let clock = 0;
    let asked = 0;
    const verdict = await waitForVerdict({
      ask: async () => decideRemoteResult(answers[Math.min(asked++, answers.length - 1)]),
      waitMs: waitMinutes * 60 * 1000,
      log: () => {},
      now: () => clock,
      sleep: async ms => {
        clock += ms;
      },
    });
    return { verdict, asked, minutes: clock / 60000 };
  };

  it.each(Object.entries(blips))('asks again after an error at %s, and takes the later answer', async (_name, blip) => {
    const { verdict, asked } = await wait([blip, proved()]);
    expect(verdict.ok).toBe(true);
    expect(asked).toBe(2);
  });

  it.each(Object.entries(blips))('stays blocked when the error at %s lasts to the end', async (_name, blip) => {
    const { verdict, minutes } = await wait([blip]);
    expect(verdict.ok).toBe(false);
    expect(codes(verdict)).toContain('githubUnreachable');
    expect(minutes).toBe(5);
  });

  it('asks once without a wait limit', async () => {
    expect(await wait([blips['the first call'], proved()], 0)).toMatchObject({ asked: 1, verdict: { ok: false } });
  });

  it('does not wait out an error that time cannot clear', async () => {
    for (const message of [
      'gh api failed: gh: Bad credentials (HTTP 401)',
      'gh api failed: gh: Not Found (HTTP 404)',
      'gh run failed: no valid artifacts found to download',
      'gh api failed: spawnSync gh ENOENT',
    ]) {
      expect(await wait([noAnswer(message), proved()])).toMatchObject({ asked: 1, verdict: { ok: false } });
    }
  });

  it('stops at once for a definite failure, even next to an error', async () => {
    const failedRun = proved((i, run) => (run.conclusion = 'failure'));
    const notRebased = proved(i => {
      i.selection.problems.push('not rebased');
      i.runs = null;
      i.errors = ['gh api failed: HTTP 502'];
    });
    const selectionCrashed = { ...proved(), selection: null, runs: null, errors: ['no such file'] };
    for (const answer of [failedRun, notRebased, selectionCrashed]) {
      expect(await wait([answer, proved()])).toMatchObject({ asked: 1, verdict: { ok: false } });
    }
  });
});

describe('acceptRemoteResult (pre-push hook, the default)', () => {
  const masterRef = 'refs/heads/master';
  const line = (remoteRef, remoteSha = base) => `refs/heads/bead/x ${sha} ${remoteRef} ${remoteSha}\n`;
  const ask = async (refsText, ok = true, code = 'runMissing') => {
    const asked = [];
    const verify = async input => {
      asked.push(input);
      return { ok, reasons: ok ? [] : [{ code, message: 'none' }], run: null };
    };
    const lines = [];
    const accepted = await acceptRemoteResult({ refsText, verify, log: l => lines.push(l) });
    return { accepted, asked, lines };
  };

  it('takes the verdict for the exact commit and master tip being pushed', async () => {
    expect(await ask(line('refs/heads/master'))).toMatchObject({
      accepted: true,
      asked: [{ sha, expectedBase: base }],
    });
    expect((await ask(line('refs/heads/master'), false)).accepted).toBe(false);
  });

  it('says how to get a result, and offers only local tests when the check itself changed', async () => {
    const blocked = (await ask(line('refs/heads/master'), false)).lines.join('\n');
    expect(blocked).toContain(`refs/heads/${branchPrefix}`);
    expect(blocked).toContain('EQUORIA_CHANGED_TESTS=local');
    const ownCheck = (await ask(line('refs/heads/master'), false, 'checkDefinitionChanged')).lines.join('\n');
    expect(ownCheck).toContain('EQUORIA_CHANGED_TESTS=local');
    expect(ownCheck).not.toContain(`refs/heads/${branchPrefix}`);
    expect((await ask(line('refs/heads/develop'))).lines.join('\n')).toContain('EQUORIA_CHANGED_TESTS=local');
    expect((await ask(line('refs/heads/master'))).lines).toEqual([
      `ok: GitHub ran and passed every required test for ${sha}`,
    ]);
  });

  it('shows the tests GitHub did not run, on a pass too', async () => {
    const verdict = decideRemoteResult(
      proved(i => {
        i.selection.notCovered = ['tests/e2e/auth.spec.ts'];
        i.selection.overCap = Array.from({ length: 7 }, (_, n) => `backend/__tests__/over${n}.test.mjs`);
      }),
    );
    const lines = [];
    const accepted = await acceptRemoteResult({
      refsText: line('refs/heads/master'),
      verify: async () => verdict,
      log: l => lines.push(l),
    });
    expect(accepted).toBe(true);
    const notes = lines.filter(l => l.startsWith('NOT RUN'));
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain('tests/e2e/auth.spec.ts');
    expect(notes[1]).toMatch(/7 related test file\(s\).*over0.*over4/);
    expect(notes[1]).not.toContain('over5');
  });

  it('lets a push to remoteCheck/** through as a request, without a verdict', async () => {
    const result = await ask(line(`refs/heads/${branchPrefix}0frao`, '0'.repeat(40)));
    expect(result).toMatchObject({ accepted: true, asked: [] });
  });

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

describe('requiredTests', () => {
  const pick = (changed, extraFiles = []) =>
    requiredTests({
      changed,
      repoFiles: [...alwaysTests, ...migrationTests, ...changed, ...extraFiles],
      readText: () => '',
      backendIgnore: [/\.perf\.test\.mjs$/],
    });

  it('always includes the bay-breed test, and the migration tests with breed data', () => {
    expect(pick(['docs/a.md']).backend).toEqual(alwaysTests);
    expect(pick(['backend/data/breeds/Adaev.txt']).backend).toEqual([...alwaysTests, ...migrationTests].sort());
    expect(pick(['packages/database/prisma/migrations/1_x/migration.sql']).backend).toEqual(
      expect.arrayContaining(migrationTests),
    );
  });

  it('includes tests related to a changed source file, like the laptop', () => {
    expect(pick(['backend/modules/horses/services/horseService.mjs'], [horseTest]).backend).toContain(horseTest);
  });

  it('never drops a changed test to a cap', () => {
    const many = Array.from({ length: 75 }, (_, n) => `backend/modules/horses/__tests__/many${n}.test.mjs`);
    const selection = pick(many);
    expect(selection.backend).toEqual(expect.arrayContaining(many));
    expect(selection.overCap).toEqual([]);
  });

  it('names changed tests it cannot run, and ignores deleted ones', () => {
    const selection = pick(['tests/e2e/auth.spec.ts', 'backend/a.perf.test.mjs']);
    expect(selection.notCovered).toEqual(['tests/e2e/auth.spec.ts', 'backend/a.perf.test.mjs']);
    const deleted = requiredTests({ changed: [horseTest], repoFiles: alwaysTests, readText: () => '' });
    expect(deleted.changedTests).toEqual([]);
  });

  it('reports a commit without the always-run test as a problem', () => {
    const selection = requiredTests({ changed: [], repoFiles: [], readText: () => '' });
    expect(selection.problems).toHaveLength(1);
  });

  it('flags edits to the check itself', () => {
    const own = [workflowPath, 'scripts/preflight/remote-verify.mjs', '.husky/pre-push', 'backend/jest.config.mjs'];
    expect(own.every(isCheckDefinition)).toBe(true);
    expect(pick([...own, 'backend/app.mjs']).definitionChanges).toEqual(own);
  });
});

describe('selectForCommit (real git)', () => {
  it('reads the commit, not the working tree, and refuses a commit without the current master', async () => {
    const { cwd, write, commit } = tempRepo();
    write('backend/jest.config.mjs', 'export default { testPathIgnorePatterns: [] };\n');
    write(alwaysTests[0], '// always\n');
    write('backend/__tests__/namesTheScript.test.mjs', "read('scripts/tool.mjs')\n");
    const first = commit('first');
    write('scripts/tool.mjs', '// tool\n');
    write(horseTest, '// committed\n');
    const second = commit('second');
    write('backend/__tests__/untracked.test.mjs', "read('scripts/tool.mjs')\n");
    write('backend/__tests__/namesTheScript.test.mjs', '// edited, not committed\n');

    const selection = await selectForCommit({ sha: second, base: first, cwd });
    expect(selection.problems).toEqual([]);
    expect(selection.backend).toEqual(['backend/__tests__/namesTheScript.test.mjs', ...alwaysTests, horseTest].sort());

    const behind = await selectForCommit({ sha: first, base: second, cwd });
    expect(behind.problems[0]).toMatch(/does not contain the current master/);
    const unknown = await selectForCommit({ sha: second, base: otherSha, cwd });
    expect(unknown.problems[0]).toMatch(/cannot compare/);
  });
});

describe('the definition of the check', () => {
  const manifests = ['package.json', 'backend/package.json', 'frontend/package.json', 'packages/database/package.json'];
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
  const edited = (rel, change) => {
    const before = read(rel);
    const json = JSON.parse(before);
    change(json);
    return { before, after: JSON.stringify(json) };
  };
  const harmless = (rel, change) => isHarmlessManifestChange(rel, edited(rel, change));

  // Files a list of JavaScript or TypeScript entry points loads, by following
  // relative and "@/" imports. Type-only imports load nothing.
  const importsOf = entries => {
    const found = new Set();
    const queue = [...entries];
    while (queue.length > 0) {
      const file = queue.pop();
      if (found.has(file)) {
        continue;
      }
      found.add(file);
      const importRe =
        /^\s*(?:import|export)\s+(type\s)?(?:[^'";]*?from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]/gm;
      for (const [, typeOnly, fixed, dynamic] of read(file).matchAll(importRe)) {
        const spec = fixed ?? dynamic;
        if (typeOnly || !/^(?:\.|@\/)/.test(spec)) {
          continue;
        }
        const target = spec.startsWith('@/')
          ? `frontend/src/${spec.slice(2)}`
          : path.posix.join(path.posix.dirname(file), spec);
        const match = [target, target.replace(/\.js$/, '')]
          .flatMap(p => ['', '.ts', '.tsx', '.mjs', '.js', '/index.ts'].map(ext => p + ext))
          .find(p => fs.statSync(path.join(root, p), { throwIfNoEntry: false })?.isFile());
        if (!match) {
          throw new Error(`cannot follow ${spec} from ${file}`);
        }
        queue.push(match);
      }
    }
    return [...found];
  };
  const unlisted = files => files.filter(f => !isCheckDefinition(f)).sort();

  it('includes everything Jest loads around a backend test, whatever the setup files import', () => {
    const { testEnvironment, setupFilesAfterEnv, globalSetup, globalTeardown } = backendJest;
    const entries = [testEnvironment, ...setupFilesAfterEnv, globalSetup, globalTeardown].map(p =>
      p.replace('<rootDir>', 'backend'),
    );
    const files = importsOf(['backend/jest.config.mjs', ...entries]);
    expect(files).toEqual(
      expect.arrayContaining(['backend/tests/config/memoryGuard.mjs', 'packages/database/prismaClient.mjs']),
    );
    expect(unlisted(files)).toEqual([]);
    // A setting that loads another file must be added to `entries` above.
    const loaders = ['setupFiles', 'reporters', 'runner', 'testRunner', 'testSequencer', 'resolver', 'projects'];
    expect(Object.keys(backendJest).filter(key => loaders.includes(key))).toEqual([]);
  });

  it('includes everything Vitest loads around a frontend test, up to the game code under test', () => {
    const setupFiles = /setupFiles: \[([^\]]+)\]/.exec(read('frontend/vitest.config.ts'))[1];
    const entries = [...setupFiles.matchAll(/'\.\/([^']+)'/g)].map(([, p]) => `frontend/${p}`);
    expect(entries).toHaveLength(2);
    const files = importsOf(['frontend/vitest.config.ts', 'frontend/.storybook/main.ts', ...entries]);
    expect(files).toContain('frontend/src/test/msw/server.ts');
    // The one import left out on purpose, with what it loads: see the header of check-definition.mjs.
    const leftOut = importsOf(['frontend/src/lib/api/leaderboards.ts']);
    expect(unlisted(files)).toEqual(unlisted(leftOut));
  });

  it('includes everything the runner and the verifier load', () => {
    const files = importsOf(['scripts/preflight/remote-run.mjs', 'scripts/preflight/remote-verify.mjs']);
    expect(files).toContain('backend/scripts/test-memory-preflight.mjs');
    expect(unlisted(files)).toEqual([]);
  });

  it.each([
    'backend/jest.config.js',
    'backend/jest.config.security.mjs',
    'frontend/vitest.config.mts',
    'frontend/vitest.workspace.ts',
    'frontend/vite.config.ts',
    'frontend/postcss.config.js',
    'frontend/tailwind.config.ts',
    'frontend/tsconfig.json',
    'backend/.env.test',
    'frontend/.env',
    '.npmrc',
    'backend/npm-shrinkwrap.json',
    'backend/__mocks__/bcryptjs.mjs',
    'backend/tests/node_modules/jest-environment-node/index.js',
    'backend/tests/package.json',
    'backend/node_modules',
    'backend/modules/horses/__mocks__',
    'backend/tests/.gitattributes',
  ])('includes %s, tracked today or not', file => {
    expect(isCheckDefinition(file)).toBe(true);
  });

  it.each([
    'backend/app.mjs',
    horseTest,
    pageTest,
    'backend/.env.example',
    'backend/.env.test.example',
    'frontend/src/lib/api/horses.ts',
    'packages/database/prisma/schema.prisma',
    'docs/devops-cicd.md',
    'backend/data/node_modules.md',
  ])('leaves out %s', file => {
    expect(isCheckDefinition(file)).toBe(false);
  });

  it.each(manifests)('accepts only a change of dependencies in %s', rel => {
    const dependency = json => (json.dependencies = { ...json.dependencies, express: '^99.0.0' });
    expect(harmless(rel, dependency)).toBe(true);
    for (const change of [
      json => (json.scripts.test = 'echo ok'),
      json => (json.scripts['newScript'] = 'echo ok'),
      json => (json.scripts.postinstall = 'node patch.mjs'),
      json => (json.type = 'commonjs'),
      json => (json.jest = { testNamePattern: 'x' }),
      json => (json.imports = { '#x': './x.mjs' }),
      json => (json.postcss = {}),
      json => delete json.engines && delete json.name,
      json => delete json.scripts,
    ]) {
      expect(
        harmless(rel, json => {
          dependency(json);
          change(json);
        }),
      ).toBe(false);
    }
  });

  it('accepts an ordinary installed package, not a test tool or a package from elsewhere', () => {
    const lock = 'backend/package-lock.json';
    const bump = (name, entry) =>
      harmless(lock, json => (json.packages[`node_modules/${name}`] = { version: '99.0.0', ...entry }));
    const resolved = 'https://registry.npmjs.org/x/-/x-99.0.0.tgz';
    expect(bump('express', { resolved })).toBe(true);
    expect(harmless(lock, json => delete json.packages['node_modules/express'])).toBe(true);
    for (const tool of ['jest', '@jest/core', 'jest-circus', 'expect', 'express/node_modules/jest-util']) {
      expect(bump(tool, { resolved })).toBe(false);
    }
    expect(bump('express', { resolved: 'https://example.com/x.tgz' })).toBe(false);
    expect(bump('express', { resolved: '../x', link: true })).toBe(false);
    expect(bump('express', {})).toBe(false);
    expect(harmless(lock, json => delete json.packages['node_modules/jest'])).toBe(false);
    expect(harmless(lock, json => (json.lockfileVersion = 2))).toBe(false);
    expect(harmless(lock, json => delete json.packages)).toBe(false);
    const frontend = tool =>
      harmless('frontend/package-lock.json', json => (json.packages[`node_modules/${tool}`].version = '99.0.0'));
    for (const tool of ['vitest', '@vitest/runner', 'vite', 'jsdom', 'msw', '@storybook/addon-vitest']) {
      expect(frontend(tool)).toBe(false);
    }
    expect(frontend('react')).toBe(true);
  });

  it('refuses a manifest it cannot compare', () => {
    const text = read('backend/package.json');
    for (const versions of [
      { before: null, after: text },
      { before: text, after: null },
      { before: text, after: '{' },
      { before: text, after: 'null' },
    ]) {
      expect(isHarmlessManifestChange('backend/package.json', versions)).toBe(false);
      expect(definitionChanges(['backend/package.json'], () => versions)).toEqual(['backend/package.json']);
    }
  });

  describe('in a real commit', () => {
    const script = path.join(root, 'scripts/preflight/check-definition.mjs');
    const lockText = version =>
      JSON.stringify({
        lockfileVersion: 3,
        packages: {
          'node_modules/zod': { version, resolved: `https://registry.npmjs.org/zod/-/zod-${version}.tgz` },
        },
      });
    const packageText = (scripts, version) => JSON.stringify({ scripts, dependencies: { zod: version } });

    // The land script's own check, run the way it runs it: from a copy outside
    // the repository, so the bead cannot supply it.
    const outsideCheck = (cwd, from, to) => {
      const copyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'remoteChangedTests-'));
      tempRoots.push(copyDir);
      const copy = path.join(copyDir, 'checkDefinition.mjs');
      fs.copyFileSync(script, copy);
      const out = spawnSync(process.execPath, [copy, cwd, from, to], { encoding: 'utf8' });
      return { status: out.status, files: out.stdout.split('\n').filter(Boolean) };
    };

    const repoWith = () => {
      const repo = tempRepo();
      repo.write('backend/jest.config.mjs', 'export default { testPathIgnorePatterns: [] };\n');
      repo.write(alwaysTests[0], '// always\n');
      repo.write('frontend/vitest.config.ts', 'export default {};\n');
      repo.write('backend/package.json', packageText({ 'test:backend:targeted': 'node jest.js' }, '1.0.0'));
      repo.write('frontend/package.json', packageText({ 'test:run': 'vitest run' }, '1.0.0'));
      repo.write('frontend/package-lock.json', lockText('1.0.0'));
      return { ...repo, first: repo.commit('first') };
    };

    it('blocks a commit that narrows the test command and breaks a page, although GitHub is green', async () => {
      const { cwd, write, commit, first } = repoWith();
      write('frontend/package.json', packageText({ 'test:run': 'vitest run --testNamePattern=easy' }, '1.0.0'));
      write('frontend/vitest.config.ts', 'export default { test: { retry: 3 } };\n');
      write('frontend/src/pages/StablePage.tsx', 'broken\n');
      const second = commit('second');
      const expected = ['frontend/package.json', 'frontend/vitest.config.ts'];

      const { definitionChanges: found } = await selectForCommit({ sha: second, base: first, cwd });
      expect(found).toEqual(expected);
      const verdict = decideRemoteResult(proved(i => (i.selection.definitionChanges = found)));
      expect(codes(verdict)).toEqual(['checkDefinitionChanged']);
      expect(outsideCheck(cwd, first, second)).toEqual({ status: 3, files: expected });
    });

    it('lets a plain dependency bump through', async () => {
      const { cwd, write, commit, first } = repoWith();
      write('frontend/package.json', packageText({ 'test:run': 'vitest run' }, '2.0.0'));
      write('frontend/package-lock.json', lockText('2.0.0'));
      const second = commit('second');
      const selection = await selectForCommit({ sha: second, base: first, cwd });
      expect(selection).toMatchObject({ definitionChanges: [], problems: [] });
      expect(outsideCheck(cwd, first, second)).toEqual({ status: 0, files: ['none'] });
    });

    // Git shows a rename under its new name only, unless told not to.
    it('names a check file that was renamed away', async () => {
      const { cwd, write, commit, first } = repoWith();
      fs.rmSync(path.join(cwd, 'frontend/vitest.config.ts'));
      write('frontend/old.ts', 'export default {};\n');
      const second = commit('second');
      const expected = ['frontend/vitest.config.ts'];
      expect((await selectForCommit({ sha: second, base: first, cwd })).definitionChanges).toEqual(expected);
      expect(outsideCheck(cwd, first, second)).toEqual({ status: 3, files: expected });
    });

    it('fails when it cannot compare the commits', () => {
      const { cwd, first } = repoWith();
      expect(outsideCheck(cwd, otherSha, first)).toEqual({ status: 1, files: [] });
      expect(outsideCheck(cwd, first, '')).toEqual({ status: 1, files: [] });
    });
  });
});

describe('the GitHub runner', () => {
  const suite = (file, status, tests) => ({
    name: path.join(root, file),
    status,
    assertionResults: tests.map(s => ({ status: s })),
  });
  const summarize = testResults => summarizeReport({ report: { testResults }, expected: [horseTest], root }).problems;

  // Jest reports a file with skipped tests and no failure as "focused", never
  // "passed" (formatTestResult in @jest/test-result).
  it('passes only a selected file whose every test ran and passed', () => {
    expect(summarize([suite(horseTest, 'passed', ['passed', 'passed'])])).toEqual([]);
    expect(summarize([suite(horseTest, 'focused', ['passed', 'pending', 'todo'])])).toEqual([
      `${horseTest} did not run 2 of its 3 tests (skipped or filtered out)`,
    ]);
    // Vitest says "passed" for the same file.
    expect(summarize([suite(horseTest, 'passed', ['passed', 'skipped'])])).toEqual([
      `${horseTest} did not run 1 of its 2 tests (skipped or filtered out)`,
    ]);
    expect(summarize([suite(horseTest, 'skipped', [])])).toEqual([`${horseTest} ran no tests (0 skipped)`]);
    expect(summarize([suite(horseTest, 'somethingNew', ['passed'])])).toEqual([`${horseTest} failed`]);
    expect(summarize([])).toEqual([`${horseTest} was selected but is not in the test report`]);
    expect(summarize([suite(horseTest, 'failed', ['passed', 'failed'])])).toEqual([`${horseTest} failed`]);
    expect(summarize([suite(horseTest, 'failed', [])])).toEqual([`${horseTest} failed`]);
    expect(summarize([suite(horseTest, 'focused', ['pending'])])).toEqual([`${horseTest} ran no tests (1 skipped)`]);
  });

  it("uses the laptop's serial profile and refuses a different command", () => {
    const { scripts } = JSON.parse(fs.readFileSync(path.join(root, 'backend/package.json'), 'utf8'));
    expect(backendArgv(scripts['test:backend:targeted'], 'r.json')).toEqual(
      expect.arrayContaining(['--runInBand', '--ci', '--json', '--outputFile=r.json', '--runTestsByPath']),
    );
    expect(() => backendArgv(scripts['test:backend:ci'], 'r.json')).toThrow(/not the expected/);
    expect(() => backendArgv('echo ok', 'r.json')).toThrow(/not the expected/);
  });
});

describe('changed-tests.yml', () => {
  const text = fs.readFileSync(path.join(root, workflowPath), 'utf8');
  const workflow = yaml.load(text);
  const [job] = Object.values(workflow.jobs);

  it('can only be started by a push to remoteCheck/**, read-only and without secrets', () => {
    expect(workflow.on).toEqual({ push: { branches: [`${branchPrefix}**`] } });
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(job.permissions).toBeUndefined();
    expect(text).not.toMatch(/secrets\.|continue-on-error/);
    expect(job.steps[0].with['persist-credentials']).toBe(false);
    expect(job['timeout-minutes']).toBeGreaterThan(0);
  });

  it('has the one job, the unconditional steps and the artifact the verifier looks for', () => {
    expect(Object.keys(workflow.jobs)).toHaveLength(1);
    expect(job.name).toBe(jobName);
    expect(job.if).toBeUndefined();
    const steps = requiredSteps.map(name => job.steps.filter(s => s.name === name));
    expect(steps.map(s => s.length)).toEqual(requiredSteps.map(() => 1));
    expect(steps.every(([s]) => s.if === undefined)).toBe(true);
    const upload = steps.at(-1)[0].with;
    expect(upload.name).toBe(artifactName('${{ github.run_attempt }}'));
    expect(path.posix.basename(upload.path)).toBe(evidenceFileName);
  });
});
