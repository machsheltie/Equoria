import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import { expectedFrontendFiles, frontendShardProblems } from '../../scripts/check-frontend-shards.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const workflowPath = path.join(repo, '.github/workflows/test.yml');
const workflow = readFileSync(workflowPath, 'utf8').replace(/\r\n/g, '\n');
const { jobs } = yaml.load(workflow);
const shardJob = jobs['frontend-tests-shard'];
const resultJob = jobs['frontend-tests'];
const sentinel = jobs['critical-jobs-ran'];
const shards = shardJob.strategy.matrix.shard;

const step = (job, name) => job.steps.find(candidate => candidate.name?.startsWith(name));
const stepIndex = (job, name) => job.steps.indexOf(step(job, name));
const commit = 'a'.repeat(40);
const tracked = [
  'frontend/src/a.test.ts',
  'frontend/src/lib/__tests__/b.spec.tsx',
  'frontend/src/lib/c.test.mjs',
  'frontend/src/components/D.stories.tsx',
];
const expected = expectedFrontendFiles(tracked);
const ran = file => ({
  project: file.includes('.stories.') ? 'storybook (chromium)' : '0',
  file,
  state: 'passed',
});
const list = (shard, files, extra = {}) =>
  JSON.stringify({ commit, shard, shards: 2, files: files.map(ran), ...extra });
/** A two-shard run that ran everything once; `change` breaks one thing. */
const shardRun = (change = {}) => ({
  result: 'success',
  results: { 'blob-1.json': 10, 'blob-2.json': 10 },
  lists: {
    'files-1.json': list(1, tracked.slice(0, 2)),
    'files-2.json': list(2, tracked.slice(2)),
  },
  expected,
  commit,
  shards: 2,
  ...change,
});
const problemsWithSecondList = text =>
  frontendShardProblems(shardRun({ lists: { 'files-1.json': list(1, tracked.slice(0, 2)), 'files-2.json': text } }));

/** Run a repo script as CI does and report how it exited. */
function run(script, args, env = {}) {
  // A git hook's GIT_* would point the script's git calls somewhere else.
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  return spawnSync(process.execPath, [path.join(repo, script), ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...inherited, ...env },
  });
}

/** Give `use` a throwaway directory holding the named files. */
function withFiles(files, use) {
  const directory = mkdtempSync(path.join(tmpdir(), 'ciFrontend-'));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(directory, name)), { recursive: true });
      writeFileSync(path.join(directory, name), text);
    }
    return use(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

describe('CI frontend shards (Equoria-orvio)', () => {
  it('deals the whole suite over every shard of one matrix, within the job limit', () => {
    expect(shards).toEqual(Array.from({ length: shards.length }, (_, i) => i + 1));
    // `exclude` or `include` would drop or add shard jobs behind the list above.
    expect(Object.keys(shardJob.strategy.matrix)).toEqual(['shard']);
    expect(shards.length).toBeGreaterThan(1);
    expect(shardJob.strategy['fail-fast']).toBe(false);
    expect(shardJob['timeout-minutes']).toBe(15);
    expect(shardJob.if).toBeUndefined();
    const tests = step(shardJob, 'Run Vitest with coverage');
    expect(tests.run.trim()).toBe(
      'npm run test:coverage -- --shard=${{ matrix.shard }}/${{ strategy.job-total }} ' +
        '--reporter=default --reporter=blob ' +
        '--outputFile.blob=vitest-blobs/blob-${{ matrix.shard }}.json ' +
        '--reporter=./src/test/shardFilesReporter.ts',
    );
    expect(step(shardJob, 'Upload the list of files run').with).toMatchObject({
      name: 'frontend-files-${{ matrix.shard }}',
      path: './frontend/vitest-shard-files/',
      'if-no-files-found': 'error',
    });
    const upload = step(shardJob, 'Upload test and coverage results');
    expect(upload.with).toMatchObject({
      name: 'frontend-blob-${{ matrix.shard }}',
      path: './frontend/vitest-blobs/',
      'if-no-files-found': 'error',
    });
  });

  it('keeps the frontend script and its worker limit', () => {
    const { scripts } = JSON.parse(readFileSync(path.join(repo, 'frontend/package.json'), 'utf8'));
    expect(scripts['test:coverage']).toBe('vitest run --coverage --maxWorkers=2');
  });

  it('still gates test types, on the first shard', () => {
    const typecheck = step(shardJob, 'Typecheck frontend tests');
    expect(typecheck.run).toBe('npm run typecheck:frontend-tests');
    expect(typecheck.if).toBe('matrix.shard == 1');
  });

  it('keeps the required check name on a job that can never be skipped', () => {
    expect(resultJob.name).toBe('Frontend Tests (Vitest)');
    expect(resultJob.needs).toEqual(['frontend-tests-shard']);
    expect(resultJob.if).toBe('always()');
  });

  it('checks every shard before merging their results with coverage', () => {
    const check = step(resultJob, 'Fail unless every shard passed and every file ran once');
    expect(check.run.trim()).toBe(
      `node scripts/check-frontend-shards.mjs frontend/vitest-blobs ${shards.length} frontend/vitest-shard-files`,
    );
    expect(check.env).toEqual({
      SHARD_RESULT: '${{ needs.frontend-tests-shard.result }}',
    });
    expect(check.if).toBeUndefined();
    const download = step(resultJob, 'Download the results of every shard');
    expect(download.with).toEqual({
      pattern: 'frontend-blob-*',
      path: './frontend/vitest-blobs',
      'merge-multiple': true,
    });
    expect(step(resultJob, 'Download the file lists of every shard').with).toEqual({
      pattern: 'frontend-files-*',
      path: './frontend/vitest-shard-files',
      'merge-multiple': true,
    });
    const merge = step(resultJob, 'Merge test and coverage results');
    expect(merge.run).toBe('npx vitest run --merge-reports=vitest-blobs --coverage');
    expect(merge.if).toBeUndefined();
    const order = [
      'Download the results of every shard',
      'Download the file lists of every shard',
      'Fail unless every shard passed and every file ran once',
      'Merge test and coverage results',
      'Upload frontend coverage',
    ].map(name => stepIndex(resultJob, name));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThanOrEqual(0);
    for (const job of [shardJob, resultJob]) {
      expect(job['continue-on-error']).toBeUndefined();
      expect(job.steps.filter(each => each['continue-on-error'])).toEqual([]);
    }
  });

  it('has the skip sentinel watch both the shards and the result', () => {
    expect(sentinel.needs).toEqual(expect.arrayContaining(['frontend-tests-shard', 'frontend-tests']));
    const script = sentinel.steps[0].run;
    expect(script).toContain('check frontend-tests-shard "$R_FRONTEND_SHARDS" true');
    expect(script).toContain('check frontend-tests      "$R_FRONTEND_TESTS"  true');
    expect(sentinel.steps[0].env.R_FRONTEND_SHARDS).toBe('${{ needs.frontend-tests-shard.result }}');
  });
});

describe('the frontend shard check', () => {
  it('counts every test and story file under frontend/src, and nothing else', () => {
    const others = [
      'frontend/src/lib/__tests__/horseCutOutChecks.ts',
      'frontend/src/test/setup.ts',
      'frontend/src/a.test.ts.snap',
      'frontend/scripts/x.test.mjs',
      'backend/__tests__/y.test.mjs',
    ];
    expect(expectedFrontendFiles([...tracked, ...others])).toEqual([
      { project: 'unit', file: 'frontend/src/a.test.ts' },
      { project: 'unit', file: 'frontend/src/lib/__tests__/b.spec.tsx' },
      { project: 'unit', file: 'frontend/src/lib/c.test.mjs' },
      { project: 'storybook', file: 'frontend/src/components/D.stories.tsx' },
    ]);
  });

  it('passes only when every shard passed, reported and every file ran once', () => {
    expect(frontendShardProblems(shardRun())).toEqual([]);
  });

  it.each(['failure', 'cancelled', 'skipped', '', undefined])(
    'fails when the shard jobs ended %j, even with every result present',
    result => {
      expect(frontendShardProblems(shardRun({ result }))).toHaveLength(1);
    },
  );

  it.each([
    ['missing', { 'blob-1.json': 10 }, 'no results from one shard: blob-2.json is missing'],
    ['empty', { 'blob-1.json': 10, 'blob-2.json': 0 }, 'no results from one shard: blob-2.json is empty'],
    [
      'joined by a stray one',
      { 'blob-1.json': 10, 'blob-2.json': 10, 'blob-3.json': 10 },
      'unexpected file among the shard results: blob-3.json',
    ],
  ])('fails when a result file is %s', (_what, results, problem) => {
    expect(frontendShardProblems(shardRun({ results }))).toEqual([problem]);
  });

  it.each([
    ['unreadable', 'not json', 'files-2.json cannot be read as JSON'],
    ['not a list', '{}', 'files-2.json does not hold a list of files'],
    [
      'from another commit',
      list(2, tracked.slice(2), { commit: 'b'.repeat(40) }),
      `files-2.json is from another commit: ${'b'.repeat(40)}, not ${commit}`,
    ],
    ["another shard's", list(1, tracked.slice(2)), 'files-2.json is from shard 1 of 2'],
    ['empty', list(2, []), 'files-2.json lists no files'],
  ])('fails when a file list is %s', (_what, text, problem) => {
    expect(problemsWithSecondList(text)).toEqual([
      problem,
      '2 not run by any shard: unit: frontend/src/lib/c.test.mjs, ' +
        'storybook: frontend/src/components/D.stories.tsx',
    ]);
  });

  it('fails when a file list is missing or a stray one arrives', () => {
    const lists = { 'files-1.json': list(1, tracked), 'files-3.json': list(3, []) };
    expect(frontendShardProblems(shardRun({ lists }))).toEqual([
      'no file list from one shard: files-2.json is missing',
      'unexpected file among the shard file lists: files-3.json',
    ]);
  });

  it.each([
    ['left out', tracked.slice(3), '1 not run by any shard: unit: frontend/src/lib/c.test.mjs'],
    ['run twice', tracked.slice(1), '1 run more than once: unit: frontend/src/lib/__tests__/b.spec.tsx'],
    [
      'not tracked',
      [...tracked.slice(2), 'frontend/src/e.test.ts'],
      '1 run but not a tracked test or story file of that project: unit: frontend/src/e.test.ts',
    ],
  ])('fails when a file is %s', (_what, files, problem) => {
    expect(problemsWithSecondList(list(2, files))).toEqual([problem]);
  });

  it('fails when a story ran in the unit project or a file did not pass', () => {
    const files = [ran(tracked[2]), { ...ran(tracked[3]), project: '0' }];
    expect(problemsWithSecondList(list(2, [], { files }))).toEqual([
      '1 not run by any shard: storybook: frontend/src/components/D.stories.tsx',
      '1 run but not a tracked test or story file of that project: unit: frontend/src/components/D.stories.tsx',
    ]);
    const skipped = [ran(tracked[2]), { ...ran(tracked[3]), state: 'skipped' }];
    expect(problemsWithSecondList(list(2, [], { files: skipped }))).toEqual([
      '1 listed without passing: storybook: frontend/src/components/D.stories.tsx (skipped)',
    ]);
  });

  it('fails when git lists no files for a project, and for a nonsense shard count', () => {
    const lists = { 'files-1.json': list(1, tracked.slice(0, 2)), 'files-2.json': list(2, [tracked[2]]) };
    const unitOnly = expectedFrontendFiles(tracked.slice(0, 3));
    expect(frontendShardProblems(shardRun({ expected: unitOnly, lists }))).toEqual([
      'git lists no storybook files: the listing is broken',
    ]);
    for (const shards of [0, NaN]) {
      expect(frontendShardProblems(shardRun({ shards }))).toHaveLength(1);
    }
  });

  it('exits as CI needs, listing this repository and commit itself', () => {
    const script = 'scripts/check-frontend-shards.mjs';
    const git = args => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).stdout.trim();
    const head = git(['rev-parse', 'HEAD']);
    const all = expectedFrontendFiles(git(['ls-files', '--', 'frontend/src']).split('\n'));
    const report = (shard, files) =>
      JSON.stringify({
        commit: head,
        shard,
        shards: 2,
        files: files.map(each => ({ ...each, state: 'passed' })),
      });
    const sent = second => ({
      'results/blob-1.json': '[]',
      'results/blob-2.json': '[]',
      'lists/files-1.json': report(1, all.slice(0, 1)),
      'lists/files-2.json': report(2, second),
    });
    const exit = (files, env) =>
      withFiles(files, directory =>
        run(script, [path.join(directory, 'results'), '2', path.join(directory, 'lists')], env),
      );
    const passed = { SHARD_RESULT: 'success' };
    expect(exit(sent(all.slice(1)), passed).status).toBe(0);
    expect(exit(sent(all.slice(1)), { SHARD_RESULT: 'cancelled' }).status).toBe(1);
    const short = exit(sent(all.slice(2)), passed);
    expect(short.status).toBe(1);
    expect(short.stderr).toContain(all[1].file);
    expect(exit({}, passed).status).toBe(1);
  });
});

describe('the sentinel mirror check and a job that always runs', () => {
  const script = 'scripts/doctrine-checks/check-critical-jobs-mirrors.mjs';
  const exitFor = text =>
    withFiles({ 'test.yml': text }, directory => run(script, [path.join(directory, 'test.yml')])).status;
  const resultHeader = 'needs: [frontend-tests-shard]\n    if: always()\n';

  it('accepts always() on the job that stands for the frontend shards', () => {
    expect(workflow).toContain(resultHeader);
    expect(exitFor(workflow)).toBe(0);
  });

  it('rejects always() on any other job the sentinel expects on every run', () => {
    const header = 'needs: [backend-tests]\n';
    expect(workflow).toContain(
      `name: 'Coverage Gate'\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n    ${header}`,
    );
    const planted = workflow.replace(
      `name: 'Coverage Gate'\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n    ${header}`,
      `name: 'Coverage Gate'\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n    ${header}    if: always()\n`,
    );
    expect(exitFor(planted)).toBe(1);
  });

  it.each(['failure()', '!cancelled()', "github.ref == 'refs/heads/master'"])(
    'still rejects `if: %s` on such a job',
    condition => {
      const planted = workflow.replace(resultHeader, `needs: [frontend-tests-shard]\n    if: ${condition}\n`);
      expect(exitFor(planted)).toBe(1);
    },
  );
});
