import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import { checkE2eShards, expectedSpecFiles } from '../../scripts/check-e2e-shards.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const workflow = readFileSync(path.join(repo, '.github/workflows/test.yml'), 'utf8').replace(/\r\n/g, '\n');
const { jobs } = yaml.load(workflow);
const shardJob = jobs['e2e-tests-shard'];
const resultJob = jobs['e2e-tests'];
const sentinel = jobs['critical-jobs-ran'];
const shards = shardJob.strategy.matrix.shard;
const onItsRuns = "github.ref == 'refs/heads/master' || github.event_name == 'pull_request'";

const step = (job, name) => job.steps.find(candidate => candidate.name?.startsWith(name));

// Playwright's JSON report, as far as the check reads it: one suite per file,
// one describe block inside it.
const spec = ([file, title, project = 'chromium'], status) => ({
  title: file,
  file,
  specs: [],
  suites: [
    {
      title: 'group',
      specs: [{ title, file, tests: [{ projectName: project, status, results: status === 'skipped' ? [] : [{}] }] }],
    },
  ],
});
const report = (shard, tests, { status = 'expected', ...extra } = {}) =>
  JSON.stringify({
    config: { shard },
    suites: tests.map(test => spec(test, status)),
    errors: [],
    stats: { duration: 90000 },
    ...extra,
  });
const tests = [
  ['a.spec.ts', 'one'],
  ['a.spec.ts', 'two'],
  ['deep/b.spec.ts', 'one'],
];
const a11y = [['accessibility.spec.ts', 'home', 'a11y']];
const second = (ran, extra) => report({ current: 2, total: 2 }, ran, extra);
/** A two-shard run that ran everything once; `change` breaks one thing. */
const shardRun = (change = {}) => ({
  result: 'success',
  reports: {
    'shard-1.json': report({ current: 1, total: 2 }, tests.slice(0, 2)),
    'shard-2.json': second(tests.slice(2)),
    'a11y.json': report(null, a11y),
    ...change.reports,
  },
  list: change.list ?? report(null, [...tests, ...a11y], { status: 'skipped' }),
  specFiles: change.specFiles ?? ['a.spec.ts', 'deep/b.spec.ts', 'accessibility.spec.ts'],
  shards: change.shards ?? 2,
  ...('result' in change ? { result: change.result } : {}),
});
const problems = change => checkE2eShards(shardRun(change)).problems;

/** Give `use` a throwaway directory holding the named files. */
function withFiles(files, use) {
  const directory = mkdtempSync(path.join(tmpdir(), 'ciE2e-'));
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

describe('CI browser test shards (Equoria-obet7)', () => {
  it('deals the browser suite over every shard of one matrix, within the job limit', () => {
    expect(shards).toEqual(Array.from({ length: shards.length }, (_, i) => i + 1));
    // `exclude` or `include` would drop or add shard jobs behind the list above.
    expect(Object.keys(shardJob.strategy.matrix)).toEqual(['shard']);
    expect(shards.length).toBeGreaterThan(1);
    expect(shardJob.strategy['fail-fast']).toBe(false);
    expect(shardJob['timeout-minutes']).toBeLessThanOrEqual(20);
    expect(shardJob.if).toBe(onItsRuns);
    const browser = step(shardJob, 'Run Playwright E2E tests');
    expect(browser.run.trim()).toBe(
      'npx playwright test --project=chromium ' +
        '--shard=${{ matrix.shard }}/${{ strategy.job-total }} --reporter=list,html,json',
    );
    expect(browser.if).toBeUndefined();
    expect(browser.env.PLAYWRIGHT_JSON_OUTPUT_FILE).toBe('e2e-results/shard-${{ matrix.shard }}.json');
  });

  it('gives every shard its own weight, its own database and its own artifacts', () => {
    const weights = shardJob.env.PWTEST_SHARD_WEIGHTS.split(':').map(Number);
    expect(weights).toHaveLength(shards.length);
    expect(weights.every(weight => Number.isInteger(weight) && weight > 0)).toBe(true);
    expect(shardJob.services.postgres).toBeDefined();
    const uploads = shardJob.steps.filter(each => each.uses?.startsWith('actions/upload-artifact'));
    expect(uploads.map(each => each.with.name)).toEqual([
      'playwright-report-${{ matrix.shard }}',
      'e2e-results-${{ matrix.shard }}',
    ]);
    expect(uploads[1].with).toMatchObject({ path: 'e2e-results/', 'if-no-files-found': 'error' });
  });

  // A runner's setup has taken 7 minutes (a stalled Ubuntu package download inside
  // "Install Playwright browsers"), so a part's tests must leave room for that
  // under the 20 minutes. Five parts of up to 15 minutes did not.
  it('keeps enough parts that one stalled setup still fits (Equoria-phzdp)', () => {
    expect(shards.length).toBeGreaterThanOrEqual(8);
  });

  it('gives the part that also runs the accessibility suite the smallest share', () => {
    const [first, ...others] = shardJob.env.PWTEST_SHARD_WEIGHTS.split(':').map(Number);
    expect(first).toBeLessThan(Math.min(...others));
  });

  it('runs the whole accessibility suite once, on the first shard', () => {
    const gate = step(shardJob, 'Run Accessibility (axe) E2E gate');
    expect(gate.if).toBe('always() && matrix.shard == 1');
    expect(gate.run).toBe('npx playwright test --project=a11y --reporter=list,html,json');
    expect(gate.env.PLAYWRIGHT_JSON_OUTPUT_FILE).toBe('e2e-results/a11y.json');
  });

  it('keeps the check name on a job that fails, not skips, when a shard did not pass', () => {
    expect(resultJob.name).toBe('E2E Tests (Playwright)');
    expect(resultJob.needs).toEqual(['e2e-tests-shard']);
    expect(resultJob.if).toBe(`always() && (${onItsRuns})`);
    const check = step(resultJob, 'Fail unless every shard passed and every test ran once');
    expect(check.run).toBe(`node scripts/check-e2e-shards.mjs e2e-results ${shards.length} e2e-list.json`);
    expect(check.env).toEqual({ SHARD_RESULT: '${{ needs.e2e-tests-shard.result }}' });
    expect(check.if).toBeUndefined();
    expect(resultJob.steps.at(-1)).toBe(check);
    expect(step(resultJob, 'Download the tests every shard ran').with).toEqual({
      pattern: 'e2e-results-*',
      path: 'e2e-results',
      'merge-multiple': true,
    });
    const list = step(resultJob, 'List every test, unsplit');
    expect(list.run).toBe('npx playwright test --list --project=chromium --project=a11y --reporter=json');
    expect(list.env).toEqual({ PLAYWRIGHT_JSON_OUTPUT_FILE: 'e2e-list.json' });
    for (const job of [shardJob, resultJob]) {
      expect(job['continue-on-error']).toBeUndefined();
      expect(job.steps.filter(each => each['continue-on-error'])).toEqual([]);
    }
  });

  it('still holds back the deployment gate, and the skip sentinel watches both jobs', () => {
    expect(jobs['deployment-gate'].needs).toContain('e2e-tests');
    expect(sentinel.needs).toEqual(expect.arrayContaining(['e2e-tests-shard', 'e2e-tests']));
    const [{ env, run: script }] = sentinel.steps;
    expect(env.R_E2E_SHARDS).toBe('${{ needs.e2e-tests-shard.result }}');
    expect(script).toMatch(/check e2e-tests-shard +"\$R_E2E_SHARDS" +"\$EXPECT_E2E"/);
    expect(script).toMatch(/check e2e-tests +"\$R_E2E" +"\$EXPECT_E2E"/);
  });
});

describe('the browser shard check', () => {
  it('answers for every spec file except the readiness gate and the screenshot tool', () => {
    expect(
      expectedSpecFiles([
        'tests/e2e/a.spec.ts',
        'tests/e2e/deep/b.test.mjs',
        'tests/e2e/readiness/c.spec.ts',
        'tests/e2e/baseline/d.spec.ts',
        'tests/e2e/helpers/api.ts',
        'tests/e2e/a.spec.ts-snapshots/x.png',
        'tests/integration/e.spec.ts',
      ]),
    ).toEqual(['a.spec.ts', 'deep/b.test.mjs']);
  });

  it('passes only when every shard passed and every test ran once, and counts them', () => {
    expect(checkE2eShards(shardRun())).toEqual({
      problems: [],
      summary: [
        'a11y.json: 1 tests in 1.5 minutes',
        'shard-1.json: 2 tests in 1.5 minutes',
        'shard-2.json: 1 tests in 1.5 minutes',
        'unsplit list: 4 tests',
      ],
    });
  });

  it('accepts a test that passed on a retry, as Playwright does', () => {
    expect(problems({ reports: { 'shard-2.json': second(tests.slice(2), { status: 'flaky' }) } })).toEqual([]);
  });

  it.each(['failure', 'cancelled', 'skipped', '', undefined])(
    'fails when the shard jobs ended %j, even with every report present',
    result => {
      expect(problems({ result })).toHaveLength(1);
    },
  );

  const missing = '1 test(s) not run by any shard: [chromium] deep/b.spec.ts › group › one';
  it.each([
    ['unreadable', 'not json', 'shard-2.json cannot be read as a Playwright report'],
    ['not a report', '{}', 'shard-2.json is not a Playwright report'],
    ['empty', second([]), 'shard-2.json holds no tests'],
    [
      'carrying a failed setup or teardown',
      second(tests.slice(2), { errors: [{ message: 'x' }] }),
      'shard-2.json holds 1 error(s) outside any test',
    ],
    [
      "another shard's",
      report({ current: 1, total: 2 }, tests.slice(2)),
      'shard-2.json is from shard {"current":1,"total":2}',
    ],
    ['from an unsplit run', report(null, tests.slice(2)), 'shard-2.json is from shard null'],
  ])('fails when a report is %s', (_what, text, problem) => {
    expect(problems({ reports: { 'shard-2.json': text } })).toEqual([problem, missing]);
  });

  it('fails when a report is missing or a stray one arrives', () => {
    const run = shardRun();
    delete run.reports['a11y.json'];
    run.reports['shard-3.json'] = '{}';
    expect(checkE2eShards(run).problems).toEqual([
      'a11y.json is missing',
      'unexpected file among the reports: shard-3.json',
      '1 test(s) not run by any shard: [a11y] accessibility.spec.ts › group › home',
    ]);
  });

  // Equoria-rtofe: with the parts of the real matrix and the count the workflow gives the check.
  it('turns red when any one part of the workflow sends no report, and names what did not run', () => {
    const [, count] = /check-e2e-shards\.mjs e2e-results (\d+) /.exec(resultJob.steps.at(-1).run);
    const one = part => ['a.spec.ts', `part ${part}`];
    const all = [...shards.map(one), ...a11y];
    const whole = () => ({
      result: 'success',
      reports: Object.fromEntries([
        ...shards.map(part => [`shard-${part}.json`, report({ current: part, total: shards.length }, [one(part)])]),
        ['a11y.json', report(null, a11y)],
      ]),
      list: report(null, all, { status: 'skipped' }),
      specFiles: ['a.spec.ts', 'accessibility.spec.ts'],
      shards: Number(count),
    });
    expect(checkE2eShards(whole()).problems).toEqual([]);
    for (const part of shards) {
      const run = whole();
      delete run.reports[`shard-${part}.json`];
      expect(checkE2eShards(run).problems).toEqual([
        `shard-${part}.json is missing`,
        `1 test(s) not run by any shard: [chromium] a.spec.ts › group › part ${part}`,
      ]);
    }
  });

  it.each([
    ['run twice', tests.slice(1), '1 test(s) run more than once: [chromium] a.spec.ts › group › two'],
    [
      'not on the list',
      [...tests.slice(2), ['c.spec.ts', 'new']],
      '1 test(s) run but not on the unsplit list: [chromium] c.spec.ts › group › new',
    ],
  ])('fails when a test is %s', (_what, ran, problem) => {
    expect(problems({ reports: { 'shard-2.json': second(ran) } })).toEqual([problem]);
  });

  it.each([
    ['unexpected', 'unexpected'],
    ['skipped', 'did not run'],
  ])('fails when a test ended %s', (status, shown) => {
    expect(problems({ reports: { 'shard-2.json': second(tests.slice(2), { status }) } })).toEqual([
      `1 test(s) reported without passing: [chromium] deep/b.spec.ts › group › one (${shown})`,
    ]);
  });

  it('does not trust a list that lost a project or a tracked file, or is broken', () => {
    const noA11y = report(null, tests, { status: 'skipped' });
    expect(problems({ list: noA11y })).toEqual([
      'the unsplit list holds no a11y tests',
      '1 tracked spec file(s) not picked up: accessibility.spec.ts',
      '1 test(s) run but not on the unsplit list: [a11y] accessibility.spec.ts › group › home',
    ]);
    expect(problems({ list: '' })).toEqual(['the unsplit list cannot be read as a Playwright report']);
    expect(problems({ specFiles: [] })).toEqual(['git lists no spec files: the listing is broken']);
    for (const count of [0, NaN]) {
      expect(problems({ shards: count })).toHaveLength(1);
    }
  });

  it('exits as CI needs, listing the spec files of this repository itself', () => {
    const listing = spawnSync('git', ['-C', repo, 'ls-files', '--', 'tests/e2e'], { encoding: 'utf8' });
    const all = expectedSpecFiles(listing.stdout.trim().split('\n')).map(file => [
      file,
      'one',
      file === 'accessibility.spec.ts' ? 'a11y' : 'chromium',
    ]);
    const browser = all.filter(([, , project]) => project === 'chromium');
    const sent = last => ({
      'reports/shard-1.json': report({ current: 1, total: 2 }, browser.slice(0, 1)),
      'reports/shard-2.json': second(last),
      'reports/a11y.json': report(
        null,
        all.filter(([, , project]) => project === 'a11y'),
      ),
      'list.json': report(null, all, { status: 'skipped' }),
    });
    const exit = (files, result) =>
      withFiles(files, directory =>
        run('scripts/check-e2e-shards.mjs', [path.join(directory, 'reports'), '2', path.join(directory, 'list.json')], {
          SHARD_RESULT: result,
        }),
      );
    expect(exit(sent(browser.slice(1)), 'success').status).toBe(0);
    expect(exit(sent(browser.slice(1)), 'cancelled').status).toBe(1);
    const short = exit(sent(browser.slice(2)), 'success');
    expect(short.status).toBe(1);
    expect(short.stderr).toContain(browser[1][0]);
    expect(exit({ 'list.json': report(null, all) }, 'success').status).toBe(1);
  });
});

describe('the doctrine checks and the browser result job', () => {
  const mirrors = 'scripts/doctrine-checks/check-critical-jobs-mirrors.mjs';
  const exitFor = text =>
    withFiles({ 'test.yml': text }, directory => run(mirrors, [path.join(directory, 'test.yml')])).status;
  const header = `needs: [e2e-tests-shard]\n    if: always() && (${onItsRuns})\n`;

  it('accepts always() around the condition of the job that stands for the shards', () => {
    expect(workflow).toContain(header);
    expect(exitFor(workflow)).toBe(0);
  });

  it.each([onItsRuns, 'always()', "always() && (github.ref == 'refs/heads/master')", `always() || (${onItsRuns})`])(
    'rejects `if: %s` on it',
    condition => {
      expect(exitFor(workflow.replace(header, `needs: [e2e-tests-shard]\n    if: ${condition}\n`))).toBe(1);
    },
  );

  it('rejects always() on the shards themselves', () => {
    const planted = workflow.replace(
      `    if: ${onItsRuns}\n    strategy:`,
      `    if: always() && (${onItsRuns})\n    strategy:`,
    );
    expect(planted).not.toBe(workflow);
    expect(exitFor(planted)).toBe(1);
  });
});
