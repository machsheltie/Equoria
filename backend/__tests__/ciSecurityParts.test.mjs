/**
 * The Security Gate stands for the security suite run in parts (Equoria-z0zk2).
 */
import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import securityConfig from '../jest.config.security.mjs';
import { securityPartsProblems } from '../scripts/check-security-parts.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const backend = path.join(repo, 'backend');
const workflow = readFileSync(path.join(repo, '.github/workflows/test.yml'), 'utf8').replace(/\r\n/g, '\n');
const { jobs } = yaml.load(workflow);
const partJob = jobs['security-tests-part'];
const gate = jobs['security-gate'];
const sentinel = jobs['critical-jobs-ran'];
const step = (job, name) => job.steps.find(candidate => candidate.name?.startsWith(name));

const rootDir = path.resolve('/checkout/backend');
const guarded = './middleware/security.mjs';
const full = { branches: 100, functions: 100, lines: 100, statements: 100 };
const files = ['a', 'b', 'c'].map(name => path.join(rootDir, `__tests__/${name}.test.mjs`));

/** Istanbul coverage of one file with two statements, two functions and one two-way branch. */
function coverageOf(file, { s, f = s, b = s }) {
  const at = line => ({ start: { line, column: 0 }, end: { line, column: 9 } });
  const fn = (name, line) => ({ name, decl: at(line), loc: at(line), line });
  return {
    path: file,
    statementMap: { 0: at(1), 1: at(2) },
    fnMap: { 0: fn('one', 1), 1: fn('two', 2) },
    branchMap: { 0: { type: 'if', loc: at(1), locations: [at(1), at(2)], line: 1 } },
    s: { 0: s[0], 1: s[1] },
    f: { 0: f[0], 1: f[1] },
    b: { 0: b },
  };
}
const coverageText = (hits, names = [guarded], root = rootDir) =>
  JSON.stringify(
    Object.fromEntries(
      names.map(name => {
        const file = path.resolve(root, name);
        return [file, coverageOf(file, hits)];
      }),
    ),
  );
const resultsText = (names, success = true) =>
  JSON.stringify({ success, numTodoTests: 0, testResults: names.map(name => ({ name, status: 'passed' })) });
/** Jest's results with the coverage map of their own run; unreadable input stays as it is. */
const withMapOf = (results, coverage) => {
  try {
    return JSON.stringify({ ...JSON.parse(results), coverageMap: JSON.parse(coverage) });
  } catch {
    return results;
  }
};
const part = (names, coverage) => ({ results: withMapOf(resultsText(names), coverage), coverage });

const sentParts = () => ({
  'security-part-1': part(files.slice(0, 2), coverageText({ s: [3, 0] })),
  'security-part-2': part(files.slice(2), coverageText({ s: [0, 1] })),
});
/** A run whose two parts each cover one half of the guarded file; `change` breaks one thing. */
const problems = (change = {}) =>
  securityPartsProblems({
    result: 'success',
    sent: sentParts(),
    expected: files,
    thresholds: { [guarded]: full },
    parts: 2,
    rootDir,
    ...change,
  });
/** Part 2 with `change`; its results keep carrying the coverage sent beside them. */
const withPart2 = change => {
  const sent = sentParts();
  const changed = { ...sent['security-part-2'], ...change };
  changed.results = withMapOf(changed.results, changed.coverage);
  return problems({ sent: { ...sent, 'security-part-2': changed } });
};
/** Part 2 exactly as given: nothing makes its results and coverage agree. */
const asSent = change => {
  const sent = sentParts();
  return problems({ sent: { ...sent, 'security-part-2': { ...sent['security-part-2'], ...change } } });
};
/** Part 2's results with `fields` of its one file, or of the whole run, replaced. */
const editedResults = ({ file = {}, run = {} }) => {
  const results = JSON.parse(sentParts()['security-part-2'].results);
  results.testResults[0] = { ...results.testResults[0], ...file };
  return JSON.stringify({ ...results, ...run });
};

describe('CI security parts', () => {
  it('deals the whole suite over every part of one matrix, within the old limit', () => {
    expect(partJob.strategy).toEqual({ 'fail-fast': false, matrix: { part: [1, 2] } });
    expect(partJob['timeout-minutes']).toBe(20);
    expect(partJob.if).toBeUndefined();
    expect(partJob.needs).toBeUndefined();
    const command = step(partJob, 'Run backend security suite').run.replace(/\\\n\s*/g, '');
    expect(command.trim().split('\n')).toEqual([
      'mkdir -p coverage-security',
      'npm run test:security -- --shard=${{ matrix.part }}/${{ strategy.job-total }} ' +
        "--coverageThreshold='{}' --coverageReporters=json --coverageReporters=text-summary " +
        '--json --outputFile=coverage-security/test-results.json',
    ]);
    expect(step(partJob, 'Upload the results').with).toMatchObject({
      name: 'security-part-${{ matrix.part }}',
      'if-no-files-found': 'error',
    });
  });

  it('gives the verdict under the old name, whatever became of the parts', () => {
    expect(gate.name).toBe('Security Gate');
    expect(gate.needs).toEqual(['security-tests-part']);
    expect(gate.if).toBe('always()');
    const check = step(gate, 'Fail unless every part passed');
    expect(check.env.PARTS_RESULT).toBe('${{ needs.security-tests-part.result }}');
    expect(check.run).toBe(
      `node scripts/check-security-parts.mjs security-parts ${partJob.strategy.matrix.part.length}`,
    );
    expect(step(gate, 'Download the results').with).toMatchObject({
      pattern: 'security-part-*',
      path: './backend/security-parts',
      'merge-multiple': false,
    });
  });

  it('keeps the allowlist sentinel and both audits blocking', () => {
    for (const name of ['Audit-allowlist sentinel', 'npm audit — backend', 'npm audit — frontend']) {
      expect(step(gate, name)).toBeDefined();
    }
    for (const job of [partJob, gate]) {
      expect(job['continue-on-error']).toBeUndefined();
      expect(job.steps.filter(each => each['continue-on-error'] || each.if)).toEqual([]);
    }
  });

  it('is waited for by the readiness and deployment gates, and watched by the skip sentinel', () => {
    for (const waiting of ['beta-readiness-gate', 'deployment-gate']) {
      expect(jobs[waiting].needs).toContain('security-gate');
      expect(jobs[waiting].if).not.toMatch(/always|failure|cancelled/);
    }
    expect(sentinel.needs).toEqual(expect.arrayContaining(['security-tests-part', 'security-gate']));
    expect(sentinel.steps[0].env.R_SECURITY_PARTS).toBe('${{ needs.security-tests-part.result }}');
    expect(sentinel.steps[0].run).toContain('check security-tests-part "$R_SECURITY_PARTS"  true');
    expect(sentinel.steps[0].run).toContain('check security-gate       "$R_SECURITY_GATE"   true');
  });
});

describe('the security parts check', () => {
  it('passes when the parts meet the threshold only together', () => {
    expect(problems()).toEqual([]);
  });

  it('fails when a line neither part covers appears', () => {
    expect(withPart2({ coverage: coverageText({ s: [1, 0] }) })).toEqual(
      ['branches', 'functions', 'lines', 'statements'].map(
        metric => `${metric} coverage of ${guarded} is 50%, below 100%; uncovered lines 2`,
      ),
    );
  });

  it('fails on a branch nobody took, though every line ran', () => {
    expect(withPart2({ coverage: coverageText({ s: [0, 1], b: [1, 0] }) })).toEqual([
      `branches coverage of ${guarded} is 50%, below 100%`,
    ]);
  });

  it.each(['failure', 'cancelled', 'skipped', '', undefined])(
    'fails when the parts ended %j, even with everything sent',
    result => {
      expect(problems({ result })).toEqual([expect.stringContaining('the part jobs ended')]);
    },
  );

  it('fails when a part sent nothing, or an unexpected one arrives', () => {
    const { 'security-part-1': first } = sentParts();
    expect(problems({ sent: { 'security-part-1': first } })).toEqual(
      expect.arrayContaining([
        'security-part-2 sent no test results',
        'security-part-2 sent no coverage',
        `1 not run by any part: ${files[2]}`,
      ]),
    );
    expect(problems({ sent: { ...sentParts(), 'security-part-3': {} } })).toEqual(['unexpected part: security-part-3']);
  });

  it.each([
    ['from a failed run', resultsText(files.slice(2), false), 'did not pass'],
    ['empty', resultsText([]), 'lists no test files'],
    ['not JSON', 'nothing', 'the test results are unusable'],
  ])('fails when the test results are %s', (_what, results, problem) => {
    expect(withPart2({ results })).toEqual([expect.stringContaining(problem), `1 not run by any part: ${files[2]}`]);
  });

  it.each([
    ['empty', '{}'],
    ['not JSON', 'nothing'],
    ['not Istanbul coverage', '{"a":{}}'],
  ])('fails when the coverage is %s', (_what, coverage) => {
    expect(withPart2({ coverage })[0]).toContain('security-part-2: the coverage is unusable');
  });

  it('fails when a file ran twice or was not selected', () => {
    const stray = path.join(rootDir, 'modules/x.test.mjs');
    expect(withPart2({ results: resultsText([files[1], files[2], stray]) })).toEqual([
      `1 run more than once: ${files[1]}`,
      `1 run but not selected by jest.config.security.mjs: ${stray}`,
    ]);
  });

  // Jest says `success: true` for all of these: "skipped" is a file without one test run,
  // "focused" one where `.only` or `.skip` left some out.
  it.each(['skipped', 'focused', 'failed', '', undefined])(
    'fails when a file of a passing run has status %j',
    status => {
      expect(asSent({ results: editedResults({ file: { status } }) })).toEqual([
        `1 did not run every test: ${files[2]} (${status || 'no status'})`,
      ]);
    },
  );

  it.each([1, undefined])('fails when the run counts %j todo tests', numTodoTests => {
    expect(asSent({ results: editedResults({ run: { numTodoTests } }) })).toEqual([
      `security-part-2: the test results count ${numTodoTests ?? 'no number of'} todo tests, not 0`,
    ]);
  });

  const foreign = 'security-part-2: the coverage is not from the same run as its test results';
  const uncovered = ['branches', 'functions', 'lines', 'statements'].map(
    metric => `${metric} coverage of ${guarded} is 50%, below 100%; uncovered lines 2`,
  );

  it('does not count coverage from another run than the results beside it', () => {
    // Neither part ran line 2 this time; an older coverage file says part 2 did.
    const results = withMapOf(sentParts()['security-part-2'].results, coverageText({ s: [1, 0] }));
    expect(asSent({ results, coverage: coverageText({ s: [0, 1] }) })).toEqual([foreign, ...uncovered]);
  });

  it.each([
    ['no coverage map', undefined],
    ['an empty coverage map', {}],
    ['a coverage map of null', null],
  ])('fails when the results carry %s', (_what, coverageMap) => {
    expect(asSent({ results: editedResults({ run: { coverageMap } }) })).toEqual([foreign, ...uncovered]);
  });

  it('compares the coverage maps as data, not as text', () => {
    const coverage = JSON.stringify(JSON.parse(sentParts()['security-part-2'].coverage), null, 2);
    expect(asSent({ coverage })).toEqual([]);
  });

  it.each([
    ['none', undefined, 'sets no coverage threshold'],
    ['an empty set', {}, 'sets no coverage threshold'],
    ['a global one', { global: full }, 'must name one covered file'],
    ['a folder', { './middleware/': full }, 'must name one covered file'],
    ['a file without coverage', { './middleware/gone.mjs': full }, 'must name one covered file'],
    ['a file without limits', { [guarded]: {} }, 'sets no limit'],
    ['a count of uncovered lines', { [guarded]: { lines: -5 } }, 'does not know: lines -5'],
    ['a misspelled limit', { [guarded]: { line: 100 } }, 'does not know: line 100'],
  ])('fails closed on a threshold that is %s', (_what, thresholds, problem) => {
    expect(problems({ thresholds })).toEqual([expect.stringContaining(problem)]);
  });

  it('fails when nothing should have run, and for a nonsense part count', () => {
    expect(problems({ expected: [] })).toContain('jest.config.security.mjs selects no files');
    for (const parts of [0, NaN]) {
      expect(problems({ parts })).toHaveLength(1);
    }
  });

  it('exits as CI needs, with the real selection and the real thresholds', () => {
    // A git hook's or this Jest's own settings must not reach the listing.
    const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(GIT_|JEST_)/.test(name)));
    const inBackend = args => spawnSync(process.execPath, args, { cwd: backend, encoding: 'utf8', env: inherited });
    const listing = inBackend([
      '--experimental-vm-modules',
      '--max-old-space-size=1536',
      'node_modules/jest/bin/jest.js',
      '--config=jest.config.security.mjs',
      '--listTests',
      '--json',
    ]);
    const all = JSON.parse(listing.stdout);
    expect(all).toContain(fileURLToPath(import.meta.url));

    const guardedFiles = Object.keys(securityConfig.coverageThreshold);
    const directory = mkdtempSync(path.join(tmpdir(), 'ciSecurity-'));
    const exit = ({ result = 'success', second = all.slice(200), hits = [1, 1] } = {}) => {
      for (const [part, names] of [
        [1, all.slice(0, 200)],
        [2, second],
      ]) {
        const folder = path.join(directory, `security-part-${part}`);
        mkdirSync(folder, { recursive: true });
        const coverage = coverageText({ s: hits }, guardedFiles, backend);
        writeFileSync(path.join(folder, 'test-results.json'), withMapOf(resultsText(names), coverage));
        writeFileSync(path.join(folder, 'coverage-final.json'), coverage);
      }
      return spawnSync(process.execPath, ['scripts/check-security-parts.mjs', directory, '2'], {
        cwd: backend,
        encoding: 'utf8',
        env: { ...inherited, PARTS_RESULT: result },
      });
    };
    try {
      const passed = exit();
      expect(passed.stderr).not.toContain('FAIL');
      expect(passed.status).toBe(0);
      expect(exit({ result: 'cancelled' }).status).toBe(1);
      const short = exit({ second: all.slice(201) });
      expect(short.status).toBe(1);
      expect(short.stderr).toContain(all[200]);
      const dropped = exit({ hits: [1, 0] });
      expect(dropped.status).toBe(1);
      for (const file of guardedFiles) {
        expect(dropped.stderr).toContain(`lines coverage of ${file} is 50%, below 100%`);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('the sentinel mirror check and the Security Gate', () => {
  const header = 'needs: [security-tests-part]\n    if: always()\n';
  const exitFor = text => {
    const directory = mkdtempSync(path.join(tmpdir(), 'ciSecurity-'));
    try {
      const file = path.join(directory, 'test.yml');
      writeFileSync(file, text);
      const script = path.join(repo, 'scripts/doctrine-checks/check-critical-jobs-mirrors.mjs');
      return spawnSync(process.execPath, [script, file], { cwd: repo, encoding: 'utf8' }).status;
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  };

  it('accepts always() there and no other condition', () => {
    expect(workflow).toContain(header);
    expect(exitFor(workflow)).toBe(0);
    for (const condition of ['!cancelled()', "github.ref == 'refs/heads/master'"]) {
      expect(exitFor(workflow.replace(header, `needs: [security-tests-part]\n    if: ${condition}\n`))).toBe(1);
    }
  });
});
