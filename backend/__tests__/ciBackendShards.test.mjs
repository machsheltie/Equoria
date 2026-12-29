import { describe, expect, it } from '@jest/globals';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import jestConfig from '../jest.config.mjs';
import { isTreeSuite, quietTimingSuites } from '../scripts/tree-lane-plan.mjs';
import {
  enumerateJestTestFiles,
  extractShardPatterns,
  validateQuietPass,
  validateShardExclusivity,
  validateShardExhaustiveness,
} from '../../scripts/doctrine-checks/check-ci-shard-exclusivity.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const workflow = readFileSync(path.join(repo, '.github/workflows/test.yml'), 'utf8');
const { jobs } = yaml.load(workflow);
const backend = jobs['backend-tests'];
const matrix = backend.strategy.matrix.include;
const coverage = jobs['coverage-gate'];
const horses = 'backend/modules/horses/__tests__/';
const suffix = 'CoatColors.test.mjs';

// Jest 30 compiles --testPathPatterns with the case-insensitive flag.
function mainShards(file) {
  return matrix.filter(({ pattern }) => new RegExp(pattern, 'i').test(file)).map(({ shard }) => shard);
}

// Equoria-w6a5p (was Equoria-3t9v4: ten ranges): sixteen ranges weighted by measured suite
// time, by the first three letters. A non-letter among the first three goes to the last shard.
const rangeStarts = [
  ['wif', 18],
  ['uaa', 17],
  ['spi', 16],
  ['sar', 15],
  ['pfa', 14],
  ['nor', 13],
  ['mer', 12],
  ['man', 11],
  ['ken', 10],
  ['han', 9],
  ['gal', 8],
  ['dom', 7],
  ['cau', 6],
  ['bor', 5],
  ['arg', 4],
];

function rangeShard(prefix) {
  if (/^[a-z]{0,2}[^a-z]/.test(prefix)) {
    return 18;
  }
  return rangeStarts.find(([start]) => prefix >= start)?.[1] ?? 1;
}

// Equoria-cecf7: the file inventory cannot show a gap where no suite exists yet.
function misplacedPrefixes(prefixes) {
  return prefixes.flatMap(prefix => {
    const hits = mainShards(horses + prefix + suffix);
    return hits.length === 1 && hits[0] === rangeShard(prefix) ? [] : [`${prefix}: [${hits}]`];
  });
}

const letters = [...'abcdefghijklmnopqrstuvwxyz'];
const threeLetters = letters.flatMap(a => letters.flatMap(b => letters.map(c => a + b + c)));

describe('CI backend workload (Equoria-6w2ir)', () => {
  const files = enumerateJestTestFiles(jestConfig, { cwd: repo });

  it('divides the measured sampling workload into sixteen disjoint batches outside shard 2', () => {
    const breeds = files.filter(file => `${path.posix.dirname(file)}/` === horses && file.endsWith(suffix));
    const batches = new Set(breeds.flatMap(mainShards));
    expect(batches).toEqual(new Set([1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]));
    for (const file of breeds) {
      const name = path.basename(file, suffix);
      const prefix = name.slice(0, 3).toLowerCase();
      const shard = rangeShard(prefix);
      expect(mainShards(file)).toEqual([shard]);
    }
    expect(backend.strategy['max-parallel']).toBe(8);
    expect(backend.strategy['fail-fast']).toBe(false);
    expect(backend['timeout-minutes']).toBe(30);
    expect(matrix.filter(({ serial }) => serial).map(({ shard }) => shard)).toEqual([3, 19]);
  });

  it('covers future names, preserving ordinary modules and the separate script suites', () => {
    for (const name of ['Abc', 'Jade', 'Kite', 'Oregon', 'Pony', 'z', '42', '_new', 'Été', '']) {
      const hits = mainShards(horses + name + suffix);
      expect(hits).toHaveLength(1);
      expect([1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]).toContain(hits[0]);
    }
    expect(mainShards(`${horses}futureCoatColors.integration.test.mjs`)).toEqual([2]);
    expect(mainShards(`${horses}nested/new${suffix}`)).toEqual([2]);
    expect(mainShards(`backend/modules/other/__tests__/new${suffix}`)).toEqual([2]);
    expect(mainShards(`backend/scripts/audit${suffix}`)).toEqual([1]);
  });

  it('gives every three-letter coat prefix, aaa to zzz, the one shard of the range table', () => {
    expect(threeLetters).toHaveLength(26 ** 3);
    expect(misplacedPrefixes(threeLetters)).toEqual([]);
  });

  it('gives a coat name with a non-letter among its first three characters one shard', () => {
    const others = ['4', '_', '-', 'é'];
    const prefixes = others.flatMap(other =>
      letters.flatMap(a => [`${other}${a}${a}`, `${a}${other}${a}`, ...letters.map(b => a + b + other)]),
    );
    expect(misplacedPrefixes(prefixes)).toEqual([]);
  });

  // Equoria-d3n1k: the serial tree set is split over two jobs, each with its own checkout and
  // database. Both halves stay serial.
  it('gives the middle top-level test folders their own serial shard and leaves the rest on shard 3', () => {
    for (const dir of ['integration', 'jobs', 'middleware', 'helpers', 'scripts']) {
      expect(mainShards(`backend/__tests__/${dir}/future.test.mjs`)).toEqual([19]);
      expect(mainShards(`__tests__/${dir}/nested/future.test.mjs`)).toEqual([19]);
    }
    expect(mainShards('backend/__tests__/future.test.mjs')).toEqual([3]);
    expect(mainShards('backend/__tests__/integrationFuture.test.mjs')).toEqual([3]);
    expect(mainShards('backend/__tests__/routes/future.test.mjs')).toEqual([3]);
    expect(mainShards('backend/scripts/__tests__/future.test.mjs')).toEqual([3]);
    expect(mainShards('backend/seed/__tests__/future.test.mjs')).toEqual([3]);
  });

  it('runs every tree-touching suite on a serial shard', () => {
    const serial = matrix.filter(shard => shard.serial).map(({ shard }) => shard);
    const tree = files.filter(file => isTreeSuite(file.replace(/^backend\//, '')));
    expect(tree.length).toBeGreaterThan(0);
    expect(tree.filter(file => !mainShards(file).every(shard => serial.includes(shard)))).toEqual([]);
  });

  // Equoria-d3n1k: the horses suites outside breed sampling and the shade groups are shared
  // out by first letter: a and c-f on shard 6, b on shard 7, all others on shard 12.
  it('gives every other horses suite one shard by its first letter', () => {
    const expected = letter => (letter === 'b' ? 7 : 'acdef'.includes(letter) ? 6 : 12);
    for (const first of [...letters, '_', '4']) {
      for (const name of [first, first.toUpperCase()]) {
        expect(mainShards(`${horses}${name}Future.test.mjs`)).toEqual([expected(first)]);
      }
    }
    expect(mainShards(`${horses}foalingJob.test.mjs`)).toEqual([2]);
    expect(mainShards(`${horses}enhancedMilestoneEvaluationTest.test.mjs`)).toEqual([2]);
    expect(mainShards(`${horses}birthFuture.integration.test.mjs`)).toEqual([11]);
    expect(mainShards(`${horses}birthFutureShadeColors.test.mjs`)).toEqual([4]);
  });

  it('detects an omitted batch and a duplicate assignment even with mixed case', () => {
    const testFiles = [`${horses}Ardennes${suffix}`];
    const missing = matrix.filter(({ shard }) => shard !== 1);
    expect(validateShardExhaustiveness({ patterns: missing, testFiles })).toHaveLength(1);
    const extra = { shard: 8, pattern: 'ardennesCoatColors' };
    expect(validateShardExclusivity({ patterns: [...matrix, extra], testFiles })).toHaveLength(1);
    const quiet = quietTimingSuites.map(file => `backend/${file}`);
    expect(
      validateQuietPass({
        patterns: [...matrix, { shard: 8, pattern: 'TimingOracle' }],
        testFiles: quiet,
        expectedQuietFiles: quiet,
      }),
    ).toHaveLength(quiet.length);
  });

  it('assigns the entire Jest inventory once, with exactly the canonical quiet suites', () => {
    const patterns = extractShardPatterns(workflow);
    expect(patterns).toEqual(matrix.map(({ serial: _serial, fullHistory: _fullHistory, ...selection }) => selection));
    const inventory = { patterns, testFiles: files };
    expect(validateShardExclusivity(inventory)).toEqual([]);
    expect(validateShardExhaustiveness(inventory)).toEqual([]);
    expect(
      validateQuietPass({
        ...inventory,
        expectedQuietFiles: quietTimingSuites.map(file => `backend/${file}`),
      }),
    ).toEqual([]);
    expect(matrix.filter(({ quiet }) => quiet).map(({ shard }) => shard)).toEqual([2]);
  });
});

// Equoria-6ywww: the two-deploys check reads commit history. A one-commit checkout made the
// suite fetch it from GitHub while running, and that fetch once passed the check's time limit.
describe('CI backend history (Equoria-6ywww)', () => {
  const twoDeploys = 'backend/__tests__/destructiveMigrationTwoDeploysDoctrine.test.mjs';
  const workflows = path.join(repo, '.github/workflows');
  const startsTests = /\bjest(\.js)?\s|remote-run\.mjs run\b|\bnpm (run )?test(?!:e2e)[\w:-]*/;
  const checkoutsOf = job => job.steps.filter(step => step.uses?.startsWith('actions/checkout@'));

  // Every workflow job that starts backend tests: 'suite' where its run can include the
  // two-deploys suite, else what it runs instead. A new job fails here until it is listed.
  const backendTestJobs = {
    'changed-tests.yml changedTests': 'suite',
    'ci-cd.yml session-lifetime-nightly': 'modules/health/__tests__/session-lifetime only',
    'test-auth-cookies.yml backend-auth-tests': 'auth-cookies.test.mjs only',
    'test.yml backend-tests': 'suite',
    'test.yml burn-in-shard': 'tests/integration/ only',
    'test.yml performance-tests': '*.perf.test.mjs only',
    'test.yml security-tests-part': 'suite',
  };

  // A job that calls another workflow has no steps of its own, so it counts until listed.
  function startsBackendTests(job) {
    if (job.uses) {
      return true;
    }
    return job.steps.some(step => {
      const dir = step['working-directory'] ?? job.defaults?.run?.['working-directory'] ?? '.';
      const commands = (step.run ?? '').split('\n').filter(line => !/^\s*#/.test(line));
      return !/^(\.\/)?frontend\b/.test(dir) && commands.some(line => startsTests.test(line));
    });
  }

  function workflowJobs() {
    const files = readdirSync(workflows).filter(name => /\.ya?ml$/.test(name));
    return Object.fromEntries(
      files.flatMap(name => {
        const parsed = yaml.load(readFileSync(path.join(workflows, name), 'utf8'));
        return Object.entries(parsed.jobs).map(([id, job]) => [`${name} ${id}`, job]);
      }),
    );
  }

  // The path is typed in here and matched by patterns elsewhere: a moved suite must fail.
  it('finds the two-deploys suite at the path this guard checks', () => {
    expect(existsSync(path.join(repo, twoDeploys))).toBe(true);
  });

  it('lists every workflow job that starts backend tests', () => {
    const all = workflowJobs();
    const found = Object.keys(all).filter(id => startsBackendTests(all[id]));
    expect(found.sort()).toEqual(Object.keys(backendTestJobs).sort());
  });

  // The shard matrix is checked below: only its one shard with the suite needs history.
  it('checks out full commit history on every other job that runs the two-deploys suite', () => {
    const all = workflowJobs();
    const others = Object.keys(backendTestJobs).filter(
      id => backendTestJobs[id] === 'suite' && id !== 'test.yml backend-tests',
    );
    expect(others).toEqual(['changed-tests.yml changedTests', 'test.yml security-tests-part']);
    const oneCommit = others.filter(id => {
      const checkouts = checkoutsOf(all[id]);
      return checkouts.length === 0 || checkouts.some(step => String(step.with?.['fetch-depth']) !== '0');
    });
    expect(oneCommit).toEqual([]);
  });

  it('checks out full commit history on the shard that runs the two-deploys suite, and only there', () => {
    const running = mainShards(twoDeploys);
    expect(running).toHaveLength(1);
    expect(matrix.filter(({ fullHistory }) => fullHistory === true).map(({ shard }) => shard)).toEqual(running);
    const checkouts = checkoutsOf(backend);
    expect(checkouts).toHaveLength(1);
    // The quotes matter: a bare 0 is false in a GitHub expression, so the depth would stay 1.
    expect(checkouts[0].with).toEqual({
      'fetch-depth': "${{ matrix.fullHistory && '0' || '1' }}",
      filter: "${{ matrix.fullHistory && 'blob:none' || '' }}",
    });
  });
});

describe('CI backend coverage', () => {
  it('requires per-shard uploads, downloads without overwriting, and gates the merged report', () => {
    const upload = backend.steps.find(step => step.with?.name === 'coverage-shard-${{ matrix.shard }}');
    expect(upload?.with).toMatchObject({ path: './backend/coverage/', 'if-no-files-found': 'error' });
    expect(coverage.needs).toContain('backend-tests');
    const download = coverage.steps.find(step => step.uses?.startsWith('actions/download-artifact@'));
    expect(download.with).toMatchObject({
      pattern: 'coverage-shard-*',
      path: './backend/coverage-shards',
      'merge-multiple': false,
    });
    const merge = coverage.steps.find(step => step.run?.includes('nyc merge'));
    expect(merge['working-directory']).toBe('./backend');
    expect(merge.run).toMatch(
      /node scripts\/collect-ci-coverage\.mjs\s+npx nyc merge coverage-inputs \.nyc_output\/merged\.json/,
    );
    expect(merge.run).toMatch(/npx nyc report[\s\S]*--temp-dir=\.nyc_output/);
  });

  it('collects every real matrix ID and rejects missing, empty or invalid shard coverage', async () => {
    const { collectCoverage } = await import('../scripts/collect-ci-coverage.mjs');
    const dir = mkdtempSync(path.join(tmpdir(), 'ciCoverage-'));
    try {
      const artifact = id => path.join(dir, 'coverage-shards', `coverage-shard-${id}`, 'coverage-final.json');
      const expected = [];
      for (const { shard } of matrix) {
        const file = `source${shard}.mjs`;
        const data = { [file]: { path: file, statementMap: {}, fnMap: {}, branchMap: {}, s: {}, f: {}, b: {} } };
        mkdirSync(path.dirname(artifact(shard)), { recursive: true });
        writeFileSync(artifact(shard), JSON.stringify(data));
        expected.push(data);
      }
      collectCoverage(dir);
      const inputs = matrix.map(({ shard }) =>
        JSON.parse(readFileSync(path.join(dir, 'coverage-inputs', `coverage-shard-${shard}.json`), 'utf8')),
      );
      expect(inputs).toEqual(expected);

      for (const { shard } of matrix) {
        const file = artifact(shard);
        const original = readFileSync(file);
        rmSync(file);
        expect(() => collectCoverage(dir)).toThrow(`coverage-shard-${shard}`);
        writeFileSync(file, original);
      }
      const last = matrix.at(-1).shard;
      for (const invalid of ['', '{}', '[]', 'null', '{', '{"x":{}}']) {
        writeFileSync(artifact(last), invalid);
        expect(() => collectCoverage(dir)).toThrow(`coverage-shard-${last}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
