#!/usr/bin/env node
// The browser suite runs as Playwright shards in .github/workflows/test.yml, and
// the job other jobs wait for, "E2E Tests (Playwright)", stands for all of them
// (Equoria-obet7). It runs this and fails closed unless every shard job
// succeeded, sent its report, and the reports together hold every test of an
// unsplit list, run and passed, exactly once. The accessibility suite runs
// whole beside the first shard and has its own report, held to the same rule.
//
// Every spec file git tracks has to be on that list, so a file the Playwright
// configuration stopped picking up cannot disappear from both sides at once.
//
// Run from the repository root; <reports> holds shard-<n>.json and a11y.json,
// and <list> is the output of the same projects with --list, all written by
// Playwright's JSON reporter:
//   SHARD_RESULT=<needs result> node scripts/check-e2e-shards.mjs <reports> <shards> <list>

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const testDirectory = 'tests/e2e/';
const browserProject = 'chromium';
const a11yProject = 'a11y';
// readiness/ has its own gate (playwright.beta-readiness.config.ts) and
// baseline/ is a screenshot tool, not a test; playwright.config.ts leaves both
// out of the projects this job runs.
const notInThisJob = /^(readiness|baseline)\//;
const specFile = /\.(spec|test)\.[cm]?[jt]sx?$/;
const passed = ['expected', 'flaky'];
const mostNamed = 20;

/** The spec files this job answers for, among `tracked` repository paths. */
export function expectedSpecFiles(tracked) {
  return tracked
    .filter((file) => file.startsWith(testDirectory) && specFile.test(file))
    .map((file) => file.slice(testDirectory.length))
    .filter((file) => !notInThisJob.test(file));
}

/** Every test in a Playwright JSON report, with the name that identifies it. */
function testsIn(report) {
  const tests = [];
  const visit = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        tests.push({
          id: `[${test.projectName}] ${[...titles, spec.title].join(' › ')}`,
          project: test.projectName,
          file: spec.file,
          status: test.results.length > 0 ? test.status : 'did not run',
        });
      }
    }
    for (const child of suite.suites ?? []) {
      visit(child, [...titles, child.title]);
    }
  };
  visit(report, []);
  return tests;
}

/** One report's tests, or the reason it cannot be trusted. */
function readReport(text, name) {
  let report;
  let tests;
  try {
    report = JSON.parse(text);
    tests = testsIn(report);
  } catch {
    return { problem: `${name} cannot be read as a Playwright report` };
  }
  if (!report || !Array.isArray(report.suites) || !Array.isArray(report.errors)) {
    return { problem: `${name} is not a Playwright report` };
  }
  if (report.errors.length > 0) {
    return { problem: `${name} holds ${report.errors.length} error(s) outside any test` };
  }
  if (tests.length === 0) {
    return { problem: `${name} holds no tests` };
  }
  return { tests, shard: report.config?.shard ?? null, duration: report.stats?.duration };
}

function named(items) {
  const shown = items.slice(0, mostNamed).join(', ');
  return items.length > mostNamed ? `${shown} and ${items.length - mostNamed} more` : shown;
}

/** What is wrong with the unsplit list itself. */
function listProblems(listed, specFiles) {
  const problems = [];
  for (const project of [browserProject, a11yProject]) {
    if (!listed.some((test) => test.project === project)) {
      problems.push(`the unsplit list holds no ${project} tests`);
    }
  }
  const listedFiles = new Set(listed.map((test) => test.file));
  const unlisted = specFiles.filter((file) => !listedFiles.has(file));
  if (specFiles.length === 0) {
    problems.push('git lists no spec files: the listing is broken');
  }
  if (unlisted.length > 0) {
    problems.push(`${unlisted.length} tracked spec file(s) not picked up: ${named(unlisted)}`);
  }
  return problems;
}

/** How the tests that ran differ from the unsplit list. */
function completenessProblems(ran, listed) {
  const times = new Map(listed.map(({ id }) => [id, 0]));
  const extra = [];
  for (const { id } of ran) {
    if (times.has(id)) {
      times.set(id, times.get(id) + 1);
    } else {
      extra.push(id);
    }
  }
  const idsWith = (test) => [...times].filter(([, count]) => test(count)).map(([id]) => id);
  return [
    ['not run by any shard', idsWith((count) => count === 0)],
    ['run more than once', idsWith((count) => count > 1)],
    ['run but not on the unsplit list', extra],
    [
      'reported without passing',
      ran
        .filter(({ status }) => !passed.includes(status))
        .map(({ id, status }) => `${id} (${status})`),
    ],
  ]
    .filter(([, ids]) => ids.length > 0)
    .map(([what, ids]) => `${ids.length} test(s) ${what}: ${named(ids)}`);
}

/**
 * What is wrong with a sharded browser run (`problems`, empty when nothing is)
 * and one line per readable report (`summary`). `result` is the matrix's result
 * as a whole, `reports` the text of each downloaded report by file name, `list`
 * the text of the unsplit list and `specFiles` from `expectedSpecFiles`.
 */
export function checkE2eShards({ result, reports, list, specFiles, shards }) {
  if (!Number.isInteger(shards) || shards < 1) {
    return {
      problems: [`the number of shards must be a whole number above 0, not ${shards}`],
      summary: [],
    };
  }

  const problems = [];
  const summary = [];
  if (result !== 'success') {
    problems.push(`the shard jobs ended "${result || 'with no result'}", not "success"`);
  }

  const wanted = new Map([['a11y.json', null]]);
  for (let shard = 1; shard <= shards; shard += 1) {
    wanted.set(`shard-${shard}.json`, shard);
  }
  const ran = [];
  for (const [name, shard] of wanted) {
    if (!(name in reports)) {
      problems.push(`${name} is missing`);
      continue;
    }
    const report = readReport(reports[name], name);
    if (report.problem) {
      problems.push(report.problem);
      continue;
    }
    const matches =
      shard === null
        ? report.shard === null
        : report.shard?.current === shard && report.shard?.total === shards;
    if (!matches) {
      problems.push(`${name} is from shard ${JSON.stringify(report.shard)}`);
      continue;
    }
    ran.push(...report.tests);
    summary.push(
      `${name}: ${report.tests.length} tests in ${(report.duration / 60000).toFixed(1)} minutes`
    );
  }
  for (const name of Object.keys(reports).filter((name) => !wanted.has(name))) {
    problems.push(`unexpected file among the reports: ${name}`);
  }

  const listed = readReport(list, 'the unsplit list');
  if (listed.problem) {
    return { problems: [...problems, listed.problem], summary };
  }
  summary.push(`unsplit list: ${listed.tests.length} tests`);
  return {
    problems: [
      ...problems,
      ...listProblems(listed.tests, specFiles),
      ...completenessProblems(ran, listed.tests),
    ],
    summary,
  };
}

/** The text of each file in a directory; empty when nothing was downloaded. */
function readDirectory(directory) {
  let names;
  try {
    names = readdirSync(directory);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    return {};
  }
  return Object.fromEntries(
    names.map((name) => [name, readFileSync(path.join(directory, name), 'utf8')])
  );
}

function main([reportsDirectory, shards, listFile]) {
  if (!reportsDirectory || !listFile) {
    console.error('usage: check-e2e-shards.mjs <reports> <shards> <list>');
    process.exit(1);
  }
  const tracked = execFileSync('git', ['ls-files', '-z', '--', testDirectory], {
    encoding: 'utf8',
  });
  const { problems, summary } = checkE2eShards({
    result: process.env.SHARD_RESULT,
    reports: readDirectory(reportsDirectory),
    list: readFileSync(listFile, 'utf8'),
    specFiles: expectedSpecFiles(tracked.split('\0').filter(Boolean)),
    shards: Number(shards),
  });
  for (const line of summary) {
    console.log(line);
  }
  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`::error title=Browser test shards::${problem.replace(/[\r\n]+/g, ' ')}`);
    }
    process.exit(1);
  }
  console.log(`All ${shards} browser shards passed and together ran every listed test once.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2));
}
