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
import { testMode, withoutGitEnv } from '../../scripts/preflight/changed-checks.mjs';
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
import { acceptRemoteResult, decideRemoteResult } from '../../scripts/preflight/remote-verify.mjs';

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

describe('acceptRemoteResult (pre-push hook, EQUORIA_CHANGED_TESTS=remote)', () => {
  const line = (remoteRef, remoteSha = base) => `refs/heads/bead/x ${sha} ${remoteRef} ${remoteSha}\n`;
  const ask = async (refsText, ok = true) => {
    const asked = [];
    const verify = async input => {
      asked.push(input);
      return { ok, reasons: ok ? [] : [{ code: 'runMissing', message: 'none' }], run: null };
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

  it('lets a push to remoteCheck/** through as a request, without a verdict', async () => {
    const result = await ask(line(`refs/heads/${branchPrefix}0frao`, '0'.repeat(40)));
    expect(result).toMatchObject({ accepted: true, asked: [] });
  });

  it('refuses any other branch, several branches at once, and a run without refs', async () => {
    for (const refsText of [
      line('refs/heads/develop'),
      line('refs/heads/remoteChecks'),
      line(`refs/tags/${branchPrefix}x`),
      line(`refs/heads/${branchPrefix}x`) + line('refs/heads/master'),
      '',
    ]) {
      const result = await ask(refsText);
      expect(result).toMatchObject({ accepted: false, asked: [] });
      expect(result.lines.join()).toMatch(/REFUSED/);
    }
  });
});

describe('testMode', () => {
  it('is local unless remote is asked for by name', () => {
    expect(testMode({})).toBe('local');
    expect(testMode({ EQUORIA_CHANGED_TESTS: '' })).toBe('local');
    expect(testMode({ EQUORIA_CHANGED_TESTS: 'local' })).toBe('local');
    expect(testMode({ EQUORIA_CHANGED_TESTS: 'remote' })).toBe('remote');
    expect(testMode({ EQUORIA_CHANGED_TESTS: 'skip' })).toBeNull();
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
  const tempRoots = [];
  afterEach(() => {
    while (tempRoots.length > 0) {
      fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
    }
  });

  it('reads the commit, not the working tree, and refuses a commit without the current master', async () => {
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

describe('the GitHub runner', () => {
  const suite = (file, status, tests) => ({
    name: path.join(root, file),
    status,
    assertionResults: tests.map(s => ({ status: s })),
  });
  const summarize = testResults => summarizeReport({ report: { testResults }, expected: [horseTest], root }).problems;

  it('passes only a selected file that ran and passed', () => {
    expect(summarize([suite(horseTest, 'passed', ['passed', 'pending'])])).toEqual([]);
    expect(summarize([])).toEqual([`${horseTest} was selected but is not in the test report`]);
    expect(summarize([suite(horseTest, 'failed', ['passed', 'failed'])])).toEqual([`${horseTest} failed`]);
    expect(summarize([suite(horseTest, 'failed', [])])).toEqual([`${horseTest} failed`]);
    expect(summarize([suite(horseTest, 'passed', ['pending'])])).toEqual([`${horseTest} ran no tests (1 skipped)`]);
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
