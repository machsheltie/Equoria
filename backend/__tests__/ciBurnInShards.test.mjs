import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import { checkBurnIn, checkE2eShards, expectedSpecFiles } from '../../scripts/check-e2e-shards.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const workflow = readFileSync(path.join(repo, '.github/workflows/test.yml'), 'utf8').replace(/\r\n/g, '\n');
const { jobs } = yaml.load(workflow);
const shardJob = jobs['burn-in-shard'];
const resultJob = jobs['burn-in'];
const browserJob = jobs['e2e-tests-shard'];
const sentinel = jobs['critical-jobs-ran'];
const weekly = "github.event_name == 'schedule'";

const step = (job, name) => job.steps.find(candidate => candidate.name?.startsWith(name));

// Playwright's JSON report, as far as the check reads it.
const report = (shard, tests, status = 'expected') =>
  JSON.stringify({
    config: { shard },
    suites: tests.map(([file, title, project = 'chromium']) => ({
      title: file,
      file,
      specs: [{ title, file, tests: [{ projectName: project, status, results: status === 'skipped' ? [] : [{}] }] }],
    })),
    errors: [],
    stats: { duration: 90000 },
  });
const tests = [
  ['a.spec.ts', 'one'],
  ['a.spec.ts', 'two'],
  ['b.spec.ts', 'one'],
];
const a11y = ['accessibility.spec.ts', 'home', 'a11y'];
const passOf = (all = tests) => ({
  'shard-1.json': report({ current: 1, total: 2 }, all.slice(0, 2)),
  'shard-2.json': report({ current: 2, total: 2 }, all.slice(2)),
});
/** A burn-in of three passes over two shards that ran everything; `change` breaks one thing. */
const burnIn = (change = {}) => ({
  result: 'success',
  passReports: { 'pass-1': passOf(), 'pass-2': passOf(), 'pass-3': passOf(), ...change.passReports },
  list: report(null, [...tests, a11y], 'skipped'),
  specFiles: ['a.spec.ts', 'b.spec.ts', 'accessibility.spec.ts'],
  shards: 2,
  passes: change.passes ?? 3,
  ...('result' in change ? { result: change.result } : {}),
});
const problems = change => checkBurnIn(burnIn(change)).problems;

/** Give `use` a throwaway directory holding the named files. */
function withFiles(files, use) {
  const directory = mkdtempSync(path.join(tmpdir(), 'ciBurnIn-'));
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

describe('the weekly Burn-In shards (Equoria-peyl9)', () => {
  it('deals the suite out as the browser job does, two machines at a time, inside the old limit', () => {
    const { shard } = shardJob.strategy.matrix;
    expect(shard).toEqual(browserJob.strategy.matrix.shard);
    expect(Object.keys(shardJob.strategy.matrix)).toEqual(['shard']);
    expect(shardJob.strategy['fail-fast']).toBe(false);
    expect(shardJob.strategy['max-parallel']).toBe(2);
    expect(shardJob['timeout-minutes']).toBeLessThanOrEqual(60);
    expect(shardJob.if).toBe(weekly);
    expect(shardJob.env).toEqual(browserJob.env);
    expect(shardJob.services).toEqual(browserJob.services);
  });

  it('runs every shard three times, with nothing that changes the tests or their retries', () => {
    const passes = step(shardJob, 'Burn-in E2E');
    expect(passes.if).toBeUndefined();
    expect(Object.keys(passes.env)).toHaveLength(1);
    expect(step(browserJob, 'Run Playwright E2E tests').env).toMatchObject(passes.env);
    expect(passes.run).toContain('for i in 1 2 3; do');
    expect(passes.run.match(/npx playwright test[^;]*/g)).toEqual([
      'npx playwright test --project=chromium ' +
        '--shard=${{ matrix.shard }}/${{ strategy.job-total }} --reporter=line,html,json',
    ]);
    expect(passes.run).toContain(
      'export PLAYWRIGHT_JSON_OUTPUT_FILE="burn-in-results/pass-$i/shard-${{ matrix.shard }}.json"',
    );
    expect(passes.run).toMatch(/if \[ "\$FAILURES" -gt 0 \]; then\n.*\n\s*exit 1\n/);
  });

  it('makes Playwright fail on a test that needed a retry, in Burn-In only (Equoria-vf5xx)', () => {
    const { run: script } = step(shardJob, 'Burn-in E2E');
    const flag = script.indexOf('export PW_FAIL_ON_FLAKY=1\n');
    expect(flag).toBeGreaterThan(-1);
    expect(flag).toBeLessThan(script.indexOf('for i in 1 2 3; do'));
    const setters = Object.entries(jobs).filter(([, job]) => /^[^#\n]*PW_FAIL_ON_FLAKY/m.test(yaml.dump(job)));
    expect(setters.map(([id]) => id)).toEqual(['burn-in-shard']);
    expect(readFileSync(path.join(repo, 'playwright.config.ts'), 'utf8')).toMatch(
      /^ {2}failOnFlakyTests: process\.env\.PW_FAIL_ON_FLAKY === '1',\r?$/m,
    );
  });

  it('still runs the backend integration suite three times, on the first shard', () => {
    const suite = step(shardJob, 'Burn-in — Jest integration suite');
    expect(suite.if).toBe('matrix.shard == 1');
    expect(suite.run).toContain('for i in {1..3}; do');
    expect(suite.run).toContain('tests/integration/ --forceExit --no-coverage');
  });

  it('gives every shard its own artifacts', () => {
    const uploads = shardJob.steps.filter(each => each.uses?.startsWith('actions/upload-artifact'));
    expect(uploads.map(each => [each.if, each.with.name])).toEqual([
      ['always()', 'burn-in-results-${{ matrix.shard }}'],
      ['failure()', 'burn-in-failures-${{ matrix.shard }}'],
    ]);
    expect(uploads[0].with).toMatchObject({ path: 'burn-in-results/', 'if-no-files-found': 'error' });
  });

  it('keeps the check name on a job that fails, not skips, when a part did not pass', () => {
    expect(resultJob.name).toBe('Burn-In (Flaky Detection)');
    expect(resultJob.needs).toEqual(['burn-in-shard']);
    expect(resultJob.if).toBe(`always() && (${weekly})`);
    expect(step(resultJob, 'Download the tests every shard ran').with).toEqual({
      pattern: 'burn-in-results-*',
      path: 'burn-in-results',
      'merge-multiple': true,
    });
    const list = step(resultJob, 'List every test, unsplit');
    expect(list.run).toBe('npx playwright test --list --project=chromium --project=a11y --reporter=json');
    expect(list.env).toEqual({ PLAYWRIGHT_JSON_OUTPUT_FILE: 'e2e-list.json' });
    const check = resultJob.steps.at(-1);
    const count = shardJob.strategy.matrix.shard.length;
    expect(check.run).toBe(`node scripts/check-e2e-shards.mjs burn-in-results ${count} e2e-list.json 3`);
    expect(check.env).toEqual({ SHARD_RESULT: '${{ needs.burn-in-shard.result }}' });
    expect(check.if).toBeUndefined();
    for (const job of [shardJob, resultJob]) {
      expect(job['continue-on-error']).toBeUndefined();
      expect(job.steps.filter(each => each['continue-on-error'])).toEqual([]);
    }
  });

  it('is watched by the skip sentinel on the weekly run only', () => {
    expect(sentinel.needs).toEqual(expect.arrayContaining(['burn-in-shard', 'burn-in']));
    const [{ env, run: script }] = sentinel.steps;
    expect(env.R_BURN_IN_SHARDS).toBe('${{ needs.burn-in-shard.result }}');
    expect(env.R_BURN_IN).toBe('${{ needs.burn-in.result }}');
    expect(env.EXPECT_BURN_IN).toBe(`\${{ ${weekly} }}`);
    expect(script).toMatch(/check burn-in-shard +"\$R_BURN_IN_SHARDS" +"\$EXPECT_BURN_IN"/);
    expect(script).toMatch(/check burn-in +"\$R_BURN_IN" +"\$EXPECT_BURN_IN"/);
  });
});

describe('the Burn-In check', () => {
  it('passes only when every pass ran every browser test once, and counts them', () => {
    expect(checkBurnIn(burnIn())).toEqual({
      problems: [],
      summary: [
        'unsplit list: 4 tests',
        ...[1, 2, 3].flatMap(pass => [
          `pass-${pass}/shard-1.json: 2 tests in 1.5 minutes`,
          `pass-${pass}/shard-2.json: 1 tests in 1.5 minutes`,
        ]),
      ],
    });
  });

  it.each(['failure', 'cancelled', 'skipped', '', undefined])('fails when the shard jobs ended %j', result => {
    expect(problems({ result })).toHaveLength(1);
  });

  it('fails when a whole pass is missing', () => {
    expect(problems({ passReports: { 'pass-3': undefined } })).toEqual([
      'pass-3/shard-1.json is missing',
      'pass-3/shard-2.json is missing',
      'pass-3: 3 test(s) not run by any shard: ' +
        '[chromium] a.spec.ts › one, [chromium] a.spec.ts › two, [chromium] b.spec.ts › one',
    ]);
  });

  it('fails when one shard stopped after two passes', () => {
    expect(problems({ passReports: { 'pass-3': { 'shard-1.json': passOf()['shard-1.json'] } } })).toEqual([
      'pass-3/shard-2.json is missing',
      'pass-3: 1 test(s) not run by any shard: [chromium] b.spec.ts › one',
    ]);
  });

  it('fails when one pass left out a test or a test failed, and names the pass', () => {
    const short = { ...passOf(), 'shard-1.json': report({ current: 1, total: 2 }, tests.slice(0, 1)) };
    expect(problems({ passReports: { 'pass-2': short } })).toEqual([
      'pass-2: 1 test(s) not run by any shard: [chromium] a.spec.ts › two',
    ]);
    const red = { ...passOf(), 'shard-2.json': report({ current: 2, total: 2 }, tests.slice(2), 'unexpected') };
    expect(problems({ passReports: { 'pass-1': red } })).toEqual([
      'pass-1: 1 test(s) reported without passing: [chromium] b.spec.ts › one (unexpected)',
    ]);
  });

  it('fails when a test passed only on a retry, and names it; the browser job still accepts that (Equoria-vf5xx)', () => {
    const retried = { ...passOf(), 'shard-2.json': report({ current: 2, total: 2 }, tests.slice(2), 'flaky') };
    expect(problems({ passReports: { 'pass-2': retried } })).toEqual([
      'pass-2: 1 test(s) passed only on a retry: [chromium] b.spec.ts › one',
    ]);
    const { list, specFiles, shards } = burnIn();
    const reports = { ...retried, 'a11y.json': report(null, [a11y]) };
    expect(checkE2eShards({ result: 'success', reports, list, specFiles, shards }).problems).toEqual([]);
  });

  it('fails on a pass or a report nobody asked for, and on a broken number of passes', () => {
    expect(problems({ passReports: { 'pass-4': passOf() } })).toEqual([
      'unexpected directory among the reports: pass-4',
    ]);
    expect(problems({ passReports: { 'pass-1': { ...passOf(), 'a11y.json': '{}' } } })).toEqual([
      'unexpected file among the reports: pass-1/a11y.json',
    ]);
    for (const passes of [0, NaN]) {
      expect(problems({ passes })).toHaveLength(1);
    }
  });

  it('exits as CI needs', () => {
    const listing = spawnSync('git', ['-C', repo, 'ls-files', '--', 'tests/e2e'], { encoding: 'utf8' });
    const all = expectedSpecFiles(listing.stdout.trim().split('\n')).map(file =>
      file === 'accessibility.spec.ts' ? [file, 'one', 'a11y'] : [file, 'one'],
    );
    const browser = all.filter(([, , project]) => !project);
    const sent = passes =>
      Object.fromEntries(
        passes.flatMap(pass =>
          Object.entries(passOf(browser)).map(([name, text]) => [`reports/pass-${pass}/${name}`, text]),
        ),
      );
    const exit = (files, result, passes = ['3']) =>
      withFiles({ 'list.json': report(null, all, 'skipped'), ...files }, directory =>
        run(
          'scripts/check-e2e-shards.mjs',
          [path.join(directory, 'reports'), '2', path.join(directory, 'list.json'), ...passes],
          { SHARD_RESULT: result },
        ),
      );
    expect(exit(sent([1, 2, 3]), 'success').status).toBe(0);
    expect(exit(sent([1, 2, 3]), 'cancelled').status).toBe(1);
    expect(exit(sent([1, 2, 3]), 'success', ['']).status).toBe(1);
    const short = exit(sent([1, 2]), 'success');
    expect(short.status).toBe(1);
    expect(short.stderr).toContain('pass-3/shard-1.json is missing');
    expect(exit({}, 'success').status).toBe(1);
  });
});

describe('the doctrine check and the Burn-In result job', () => {
  const mirrors = 'scripts/doctrine-checks/check-critical-jobs-mirrors.mjs';
  const exitFor = text =>
    withFiles({ 'test.yml': text }, directory => run(mirrors, [path.join(directory, 'test.yml')])).status;
  const header = `needs: [burn-in-shard]\n    if: always() && (${weekly})\n`;

  it('accepts always() around the condition of the job that stands for the shards', () => {
    expect(workflow).toContain(header);
    expect(exitFor(workflow)).toBe(0);
  });

  it.each([weekly, 'always()', `always() || (${weekly})`])('rejects `if: %s` on it', condition => {
    expect(exitFor(workflow.replace(header, `needs: [burn-in-shard]\n    if: ${condition}\n`))).toBe(1);
  });
});
