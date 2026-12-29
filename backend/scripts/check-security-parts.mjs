/**
 * The security suite runs as parts, side by side, in .github/workflows/test.yml,
 * and the job "Security Gate" stands for all of them (Equoria-z0zk2). It runs this
 * and fails closed unless:
 *   - the part jobs, taken together, ended "success" (cancelled or skipped is not);
 *   - every part sent its test results and its coverage, and that coverage is the
 *     one its results carry, so it is from the same run;
 *   - together the parts ran every file jest.config.security.mjs selects, once,
 *     and every test in it: none skipped, left out by `.only` or only "todo";
 *   - the coverage of all parts, merged, meets that config's coverageThreshold.
 *
 * A part sees only its own share of the coverage, so the parts switch the
 * thresholds off and this is the only place that judges them. Jest itself would
 * have to run the tests again to do it.
 *
 * Run from backend/:
 *   PARTS_RESULT=<needs result> node scripts/check-security-parts.mjs <directory> <parts>
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
// Jest's own coverage library, installed with it: the numbers are the ones Jest compares.
import libCoverage from 'istanbul-lib-coverage';

import { validateMap } from './collect-ci-coverage.mjs';

const metrics = ['statements', 'branches', 'functions', 'lines'];
const mostNamed = 20;
const partName = part => `security-part-${part}`;

function named(files) {
  const shown = files.slice(0, mostNamed).join(', ');
  return files.length > mostNamed ? `${shown} and ${files.length - mostNamed} more` : shown;
}

/** A part's Jest --json results. Throws when they are no proof of a pass. */
function passingResults(text) {
  const results = JSON.parse(text);
  if (!Array.isArray(results?.testResults) || results.testResults.length === 0) {
    throw new Error('lists no test files');
  }
  if (results.success !== true) {
    throw new Error('is from a run that did not pass');
  }
  return results;
}

function fileProblems(ran, expected) {
  const times = new Map(expected.map(file => [file, 0]));
  const extra = [];
  for (const file of ran) {
    if (times.has(file)) {
      times.set(file, times.get(file) + 1);
    } else {
      extra.push(file);
    }
  }
  const missing = [...times].filter(([, count]) => count === 0).map(([file]) => file);
  const repeated = [...times].filter(([, count]) => count > 1).map(([file]) => file);
  return [
    ['not run by any part', missing],
    ['run more than once', repeated],
    ['run but not selected by jest.config.security.mjs', extra],
  ]
    .filter(([, files]) => files.length > 0)
    .map(([what, files]) => `${files.length} ${what}: ${named(files)}`);
}

/**
 * Judges `coverageMap` against Jest's `coverageThreshold`. Only what the security config uses is
 * known here, a percentage for one file; anything else is a problem, never quietly passed over.
 */
export function thresholdProblems(coverageMap, thresholds, rootDir) {
  const groups = Object.entries(thresholds ?? {});
  if (groups.length === 0) {
    return ['jest.config.security.mjs sets no coverage threshold'];
  }
  const covered = new Set(coverageMap.files());
  return groups.flatMap(([name, limits]) => {
    const file = path.resolve(rootDir, name);
    if (!covered.has(file)) {
      return [`no coverage for the threshold "${name}": it must name one covered file`];
    }
    if (Object.keys(limits).length === 0) {
      return [`the threshold "${name}" sets no limit`];
    }
    const coverage = coverageMap.fileCoverageFor(file);
    const summary = coverage.toSummary();
    return Object.entries(limits).flatMap(([metric, limit]) => {
      if (!metrics.includes(metric) || !(limit >= 0 && limit <= 100)) {
        return [`the threshold "${name}" has a limit this check does not know: ${metric} ${limit}`];
      }
      const { pct } = summary[metric];
      if (pct >= limit) {
        return [];
      }
      const lines = coverage.getUncoveredLines();
      const where = lines.length > 0 ? `; uncovered lines ${named(lines)}` : '';
      return [`${metric} coverage of ${name} is ${pct}%, below ${limit}%${where}`];
    });
  });
}

/**
 * What is wrong with a security run in parts; an empty list means nothing is.
 * `result` is the matrix's result as a whole, `sent` holds each part's
 * `{ results, coverage }` texts by artifact name, `expected` every file that should have run.
 */
export function securityPartsProblems({ result, sent, expected, thresholds, parts, rootDir }) {
  if (!Number.isInteger(parts) || parts < 1) {
    return [`the number of parts must be a whole number above 0, not ${parts}`];
  }

  const problems = [];
  if (result !== 'success') {
    problems.push(`the part jobs ended "${result || 'with no result'}", not "success"`);
  }
  if (expected.length === 0) {
    problems.push('jest.config.security.mjs selects no files');
  }

  const ran = [];
  const incomplete = [];
  const merged = libCoverage.createCoverageMap({});
  const names = Array.from({ length: parts }, (_, index) => partName(index + 1));
  for (const name of names) {
    const { results, coverage } = sent[name] ?? {};
    let passing;
    if (results === undefined) {
      problems.push(`${name} sent no test results`);
    } else {
      try {
        passing = passingResults(results);
        for (const { name: file, status } of passing.testResults) {
          ran.push(file);
          // Jest calls the run a success with files "skipped" or "focused" (some tests left out).
          if (status !== 'passed') {
            incomplete.push(`${file} (${status || 'no status'})`);
          }
        }
        if (passing.numTodoTests !== 0) {
          const todo = passing.numTodoTests ?? 'no number of';
          problems.push(`${name}: the test results count ${todo} todo tests, not 0`);
        }
      } catch (error) {
        problems.push(`${name}: the test results are unusable: ${error.message}`);
      }
    }
    if (coverage === undefined) {
      problems.push(`${name} sent no coverage`);
    } else {
      try {
        validateMap(coverage);
        const map = JSON.parse(coverage);
        // Jest puts the run's coverage in its results too; a file that differs is from elsewhere.
        if (passing && !isDeepStrictEqual(map, passing.coverageMap)) {
          problems.push(`${name}: the coverage is not from the same run as its test results`);
        } else {
          merged.merge(map);
        }
      } catch (error) {
        problems.push(`${name}: the coverage is unusable: ${error.message}`);
      }
    }
  }
  for (const name of Object.keys(sent).filter(name => !names.includes(name))) {
    problems.push(`unexpected part: ${name}`);
  }

  if (incomplete.length > 0) {
    problems.push(`${incomplete.length} did not run every test: ${named(incomplete)}`);
  }

  return [
    ...problems,
    ...fileProblems(ran, expected),
    ...thresholdProblems(merged, thresholds, rootDir),
  ];
}

/** Every file the security config selects, asked of Jest itself; no test runs. */
function selectedFiles(backendDir) {
  const output = execFileSync(
    process.execPath,
    [
      '--experimental-vm-modules',
      '--max-old-space-size=1536',
      'node_modules/jest/bin/jest.js',
      '--config=jest.config.security.mjs',
      '--listTests',
      '--json',
    ],
    { cwd: backendDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  );
  return JSON.parse(output);
}

function readParts(directory) {
  const read = file => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
  const names = existsSync(directory) ? readdirSync(directory) : [];
  return Object.fromEntries(
    names.map(name => [
      name,
      {
        results: read(path.join(directory, name, 'test-results.json')),
        coverage: read(path.join(directory, name, 'coverage-final.json')),
      },
    ]),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const backendDir = process.cwd();
  const [directory, parts] = process.argv.slice(2);
  const { default: config } = await import('../jest.config.security.mjs');
  const expected = selectedFiles(backendDir);
  const problems = securityPartsProblems({
    result: process.env.PARTS_RESULT,
    sent: readParts(directory),
    expected,
    thresholds: config.coverageThreshold,
    parts: Number(parts),
    rootDir: backendDir,
  });
  if (problems.length > 0) {
    console.error(`[security-parts] FAIL: ${problems.length} problem(s)`);
    for (const problem of problems) {
      console.error(`  - ${problem}`);
    }
    process.exit(1);
  }
  const judged = Object.keys(config.coverageThreshold).join(', ');
  console.info(
    `[security-parts] OK: ${parts} parts passed and ran all ${expected.length} files once; ` +
      `their merged coverage meets the threshold of ${judged}`,
  );
}
