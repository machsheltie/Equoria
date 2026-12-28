#!/usr/bin/env node
/**
 * GitHub-runner side of .github/workflows/changed-tests.yml (Equoria-0frao).
 *
 *   node scripts/preflight/remote-run.mjs plan
 *     Refuses a commit that does not contain the current master and sets the
 *     step outputs `parts` ("[1,2]") and `partCount`: one job runs each part.
 *   node scripts/preflight/remote-run.mjs select
 *     Prints the tests of this job's part and sets the `frontendCount` step
 *     output.
 *   node scripts/preflight/remote-run.mjs run <evidence-file>
 *     Runs those tests and, only when every one of them ran and passed, writes
 *     the part's evidence. remote-verify.mjs demands it of every part before a
 *     landing.
 *
 * TEST_PART and TEST_PART_COUNT say which part `select` and `run` are for. Each
 * job selects and splits the tests again, and fails if its part does not fit,
 * for example because master moved after the plan.
 *
 * A Jest or Vitest exit code of 0 is not enough: each selected file must appear
 * in the runner's JSON report and every test in it must have run and passed, so
 * a file or a test that was filtered out or skipped fails the run. (The
 * repository has no skipped backend or frontend tests; one that appears lands
 * with local tests.)
 *
 * Exit: 0 ok · 1 failed · 2 bad invocation.
 */

import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseRef, profileArgv, withoutGitEnv } from './changed-checks.mjs';
import {
  branchPrefix,
  evidenceSchema,
  repoRoot,
  selectForCommit,
  splitIntoParts,
} from './remote-selection.mjs';

const backendBatchSize = 10;
const log = (msg) => console.error(`[changed-tests] ${msg}`);

function gitSha(ref) {
  const out = spawnSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: withoutGitEnv(),
  });
  if (out.status !== 0) {
    throw new Error(`git rev-parse ${ref} failed: ${out.stderr ?? out.error?.message}`);
  }
  return out.stdout.trim();
}

/**
 * Reduces a Jest or Vitest JSON report to one row per expected file.
 * @returns {{ rows: {file: string, passed: number, failed: number, notRun: number}[], problems: string[] }}
 */
export function summarizeReport({ report, expected, root }) {
  const problems = [];
  const byFile = new Map();
  for (const suite of Array.isArray(report?.testResults) ? report.testResults : []) {
    const rel = path.relative(root, String(suite?.name ?? '')).replace(/\\/g, '/');
    const counts = byFile.get(rel) ?? { passed: 0, failed: 0, notRun: 0 };
    for (const test of suite.assertionResults ?? []) {
      if (test.status === 'passed') {
        counts.passed += 1;
      } else if (test.status === 'failed') {
        counts.failed += 1;
      } else {
        counts.notRun += 1;
      }
    }
    // Jest: "focused" is a file with skipped tests and no failure, "skipped" a
    // file that did not run. A suite that could not load is "failed" with no
    // test results. Any status not known here counts as a failure.
    if (!['passed', 'focused', 'skipped'].includes(suite.status) && counts.failed === 0) {
      counts.failed = 1;
    }
    byFile.set(rel, counts);
  }
  const rows = [];
  for (const file of expected) {
    const counts = byFile.get(file);
    if (!counts) {
      problems.push(`${file} was selected but is not in the test report`);
      continue;
    }
    rows.push({ file, ...counts });
    if (counts.failed > 0) {
      problems.push(`${file} failed`);
    } else if (counts.passed === 0) {
      problems.push(`${file} ran no tests (${counts.notRun} skipped)`);
    } else if (counts.notRun > 0) {
      problems.push(
        `${file} did not run ${counts.notRun} of its ${counts.passed + counts.notRun} tests (skipped or filtered out)`
      );
    }
  }
  return { rows, problems };
}

function runSuite({ label, argv, pkg, files, reportFile }) {
  mkdirSync(path.dirname(reportFile), { recursive: true });
  rmSync(reportFile, { force: true });
  log(`${label}: ${files.length} file(s)`);
  const result = spawnSync(
    argv[0],
    [...argv.slice(1), ...files.map((f) => f.slice(pkg.length + 1))],
    { cwd: path.join(repoRoot, pkg), stdio: 'inherit', env: withoutGitEnv() }
  );
  const problems = [];
  if (result.error || result.status !== 0) {
    problems.push(`${label} exited ${result.error?.message ?? result.status ?? result.signal}`);
  }
  if (!existsSync(reportFile)) {
    return { rows: [], problems: [...problems, `${label} wrote no report`] };
  }
  const summary = summarizeReport({
    report: JSON.parse(readFileSync(reportFile, 'utf8')),
    expected: files,
    root: repoRoot,
  });
  return { rows: summary.rows, problems: [...problems, ...summary.problems] };
}

const packageScript = (pkg, name) =>
  JSON.parse(readFileSync(path.join(repoRoot, pkg, 'package.json'), 'utf8')).scripts?.[name];

/** The laptop's own profile (serial, 1536 MB heap), plus a JSON report. */
export function backendArgv(script, reportFile) {
  const argv = profileArgv(script);
  const needed = ['node_modules/jest/bin/jest.js', '--max-old-space-size=1536', '--runInBand'];
  if (!argv || !needed.every((t) => argv.includes(t))) {
    throw new Error('backend/package.json test:backend:targeted is not the expected Jest command');
  }
  return [
    ...argv,
    '--ci',
    '--forceExit',
    '--json',
    `--outputFile=${reportFile}`,
    '--runTestsByPath',
  ];
}

function frontendArgv(script, reportFile) {
  const argv = profileArgv(script, {
    leading: 'vitest',
    replaceWith: [process.execPath, path.join(repoRoot, 'frontend/node_modules/vitest/vitest.mjs')],
  });
  if (!argv) {
    throw new Error('frontend/package.json test:run is not the expected `vitest run ...` command');
  }
  return [...argv, '--reporter=default', '--reporter=json', `--outputFile.json=${reportFile}`];
}

function runTests(selection, reportDir) {
  const rows = [];
  const problems = [];
  const run = (suite) => {
    const result = runSuite(suite);
    rows.push(...result.rows);
    problems.push(...result.problems);
  };
  // A fresh Jest process per batch keeps memory under the per-process test guard.
  for (let i = 0; i < selection.backend.length; i += backendBatchSize) {
    const reportFile = path.join(reportDir, `backend${i}.json`);
    run({
      label: 'backend jest',
      argv: backendArgv(packageScript('backend', 'test:backend:targeted'), reportFile),
      pkg: 'backend',
      files: selection.backend.slice(i, i + backendBatchSize),
      reportFile,
    });
  }
  if (selection.frontend.length > 0) {
    const reportFile = path.join(reportDir, 'frontend.json');
    run({
      label: 'frontend vitest',
      argv: frontendArgv(packageScript('frontend', 'test:run'), reportFile),
      pkg: 'frontend',
      files: selection.frontend,
      reportFile,
    });
  }
  return { rows, problems };
}

/** The part named by TEST_PART and TEST_PART_COUNT. Throws unless it fits this commit's split. */
export function partToRun(selection, env) {
  const parts = splitIntoParts(selection);
  const part = parts.findIndex((_, i) => String(i + 1) === env.TEST_PART) + 1;
  if (part === 0 || env.TEST_PART_COUNT !== String(parts.length)) {
    throw new Error(
      `asked for part ${env.TEST_PART} of ${env.TEST_PART_COUNT}, but this commit needs parts 1 to ${parts.length}`
    );
  }
  return { part, partCount: parts.length, ...parts[part - 1] };
}

const setOutputs = (env, outputs) => {
  if (env.GITHUB_OUTPUT) {
    appendFileSync(
      env.GITHUB_OUTPUT,
      Object.entries(outputs)
        .map(([name, value]) => `${name}=${value}\n`)
        .join('')
    );
  }
};

async function main() {
  const [command, evidenceFile] = process.argv.slice(2);
  if (!['plan', 'select'].includes(command) && !(command === 'run' && evidenceFile)) {
    console.error('usage: remote-run.mjs plan | select | run <evidence-file>');
    return 2;
  }
  const env = process.env;
  if (
    env.GITHUB_EVENT_NAME !== 'push' ||
    !env.GITHUB_REF?.startsWith(`refs/heads/${branchPrefix}`)
  ) {
    log(`FAILED: runs only in GitHub Actions for a push to ${branchPrefix}**`);
    return 1;
  }
  const sha = gitSha('HEAD');
  const base = gitSha(baseRef);
  if (sha !== env.GITHUB_SHA) {
    log(`FAILED: checked out ${sha}, but this run is for ${env.GITHUB_SHA}`);
    return 1;
  }

  const selection = await selectForCommit({ sha, base });
  log(`commit ${sha}, master ${base}`);
  for (const file of selection.notCovered) {
    log(`note: changed test not run here (GitHub's full gate runs it after landing): ${file}`);
  }
  for (const hub of selection.hubs) {
    log(
      `note: ${hub.file} is loaded by ${hub.tests} tests; those not selected are left to the full gate`
    );
  }
  if (selection.overCap.length > 0) {
    log(
      `note: ${selection.overCap.length} related test file(s) over the cap left to the full gate`
    );
  }
  if (selection.definitionChanges.length > 0) {
    log(
      `note: this commit changes the check itself (${selection.definitionChanges.join(', ')}); a landing will not accept this result`
    );
  }
  if (selection.problems.length > 0) {
    selection.problems.forEach((p) => log(`FAILED: ${p}`));
    return 1;
  }

  if (command === 'plan') {
    const parts = splitIntoParts(selection);
    log(
      `${selection.backend.length + selection.frontend.length} test file(s), ${parts.length} part(s)`
    );
    setOutputs(env, {
      parts: JSON.stringify(parts.map((_, i) => i + 1)),
      partCount: parts.length,
    });
    return 0;
  }

  const mine = partToRun(selection, env);
  log(`part ${mine.part} of ${mine.partCount}`);
  for (const file of [...mine.backend, ...mine.frontend]) {
    log(`  ${file}`);
  }
  if (command === 'select') {
    setOutputs(env, { frontendCount: mine.frontend.length });
    return 0;
  }

  const reportDir = path.join(path.dirname(path.resolve(evidenceFile)), 'reports');
  const { rows, problems } = runTests(mine, reportDir);
  if (problems.length > 0) {
    problems.forEach((p) => log(`FAILED: ${p}`));
    return 1;
  }
  mkdirSync(path.dirname(evidenceFile), { recursive: true });
  writeFileSync(
    evidenceFile,
    `${JSON.stringify(
      {
        schema: evidenceSchema,
        repository: env.GITHUB_REPOSITORY,
        runId: Number(env.GITHUB_RUN_ID),
        runAttempt: Number(env.GITHUB_RUN_ATTEMPT),
        sha,
        base,
        part: mine.part,
        partCount: mine.partCount,
        files: rows,
      },
      null,
      2
    )}\n`
  );
  log(`ok: ${rows.length} test file(s), ${rows.reduce((n, r) => n + r.passed, 0)} test(s) passed`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      log(`FATAL: ${error.stack || error.message}`);
      process.exit(1);
    }
  );
}
