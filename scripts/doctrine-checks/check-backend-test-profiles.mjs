#!/usr/bin/env node
/**
 * Keeps backend package profiles, pre-push, CI, and DB capacity in sync.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMainScript } from '../preflight/isMainScript.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const EXPECTED = {
  full: 'node scripts/run-suite-sharded.mjs --jest-shards=8 --lanes=2 --heap=768 --timeout=600',
  ciPre: "node -e \"require('node:fs').mkdirSync('test-results', { recursive: true })\"",
  // Per-environment heap sizing (2026-08-18 user directive): CI keeps 4096 on
  // the 7GB runners, with the same 512MB recycle limit as the local profiles
  // (Equoria-8yra7: jest-worker compares the limit to V8 heapUsed, so 1500MB
  // never recycled before resident memory passed the 1.5GB test memory
  // guard); while the local profiles run the strict 16GB-laptop budget (1536 heap,
  // maxWorkers 2, 512MB recycle; see CONTRIBUTING.md 'Test-Run Resource
  // Budget').
  ci:
    'node --experimental-vm-modules --max-old-space-size=4096 ' +
    'node_modules/jest/bin/jest.js --maxWorkers=2 --workerIdleMemoryLimit=512MB ' +
    '--ci --forceExit --json --outputFile=test-results/jest-results.json',
  // Equoria-rfv9j: CI's serial shard (the suites that plant files in, or walk,
  // the shared tree). Identical to `ci` except one worker; jest-cli rejects
  // --runInBand beside --maxWorkers, so serial needs its own profile.
  'ci:serial':
    'node --experimental-vm-modules --max-old-space-size=4096 ' +
    'node_modules/jest/bin/jest.js --maxWorkers=1 --workerIdleMemoryLimit=512MB ' +
    '--ci --forceExit --json --outputFile=test-results/jest-results.json',
  targeted:
    'node --experimental-vm-modules --max-old-space-size=1536 ' +
    'node_modules/jest/bin/jest.js --runInBand',
  diagnostic: 'node scripts/diagnose-full-suite.mjs',
};
const expectedRoot = {
  'test:backend:full': 'npm --prefix backend run test:backend:full',
  'test:backend:ci': 'npm --prefix backend run test:backend:ci',
  'test:backend:targeted': 'npm --prefix backend run test:backend:targeted --',
  'test:backend:diagnostic': 'npm --prefix backend run test:backend:diagnostic --',
};

export function validateBackendTestProfiles({
  backendPackage,
  rootPackage,
  prePush,
  workflowDocument,
  maxWorkers,
  poolSize,
}) {
  const failures = [];
  const scripts = backendPackage.scripts ?? {};

  for (const [profile, expected] of Object.entries(EXPECTED)) {
    const scriptName = profile === 'ciPre' ? 'pretest:backend:ci' : `test:backend:${profile}`;
    const actual = scripts[scriptName];
    if (actual !== expected) {
      failures.push(`${scriptName} drifted from the canonical command`);
    }
  }
  for (const [scriptName, expected] of Object.entries(expectedRoot)) {
    if (rootPackage.scripts?.[scriptName] !== expected) {
      failures.push(`root ${scriptName} drifted from the backend profile`);
    }
  }

  const executablePrePushLines = prePush
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('#'))
    .map((line) => line.trim());

  // Owner ruling q233 (2026-10-28, Equoria-zstml): the full check runs only on
  // GitHub; the laptop runs only the changed tests. The hook must run the
  // changed-file checks and must never start a whole suite.
  if (
    !executablePrePushLines.some((line) =>
      /node "\$REPO_ROOT\/scripts\/preflight\/changed-checks\.mjs"/.test(line)
    )
  ) {
    failures.push('pre-push must run scripts/preflight/changed-checks.mjs');
  }
  const fullSuite =
    /test:backend:full|run-suite-sharded|test:backend(?:\s|;|$)|test:backend:ci|test:frontend|test:coverage|vitest run(?:\s*;|\s*$)|--shard=/;
  if (executablePrePushLines.some((line) => fullSuite.test(line))) {
    failures.push('pre-push must not run a full test suite (the full gate runs on GitHub)');
  }

  const backendSteps = workflowDocument?.jobs?.['backend-tests']?.steps ?? [];
  const backendRunScripts = backendSteps
    .map((step) => step?.run)
    .filter((run) => typeof run === 'string');
  if (!backendRunScripts.some((run) => /^\s*npm run test:backend:ci --(?:\s|\\)/m.test(run))) {
    failures.push('backend CI must call test:backend:ci');
  }
  const resultUpload = backendSteps.find(
    (step) =>
      typeof step?.uses === 'string' &&
      step.uses.startsWith('actions/upload-artifact@') &&
      step?.with?.name === 'backend-test-results-shard-${{ matrix.shard }}'
  );
  if (
    !resultUpload ||
    resultUpload.if !== 'failure()' ||
    resultUpload.with?.path !== './backend/test-results/'
  ) {
    failures.push('backend CI must upload per-shard failure artifacts');
  }
  const summaryStep = backendSteps.find(
    (step) =>
      typeof step?.name === 'string' &&
      step.name.startsWith('Summarize backend failure') &&
      step.if === 'failure()'
  );
  if (
    !summaryStep ||
    typeof summaryStep.run !== 'string' ||
    !summaryStep.run.includes(
      'node scripts/summarize-jest-results.mjs test-results/jest-results.json test-results/jest-summary.txt'
    )
  ) {
    failures.push('backend CI must summarize Jest failures before artifact upload');
  }

  if (!Number.isInteger(maxWorkers) || !Number.isInteger(poolSize)) {
    failures.push('worker/pool budget must use explicit numeric defaults');
  } else if (maxWorkers * poolSize > 80) {
    failures.push(`worker/pool budget exceeds reserved capacity: ${maxWorkers} * ${poolSize} > 80`);
  }

  return failures;
}

async function main() {
  const { default: yaml } = await import('js-yaml');
  const backendPackage = JSON.parse(readFileSync(path.join(ROOT, 'backend/package.json'), 'utf8'));
  const rootPackage = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const [{ default: jestConfig }, { getPoolConfig }] = await Promise.all([
    import(pathToFileURL(path.join(ROOT, 'backend/jest.config.mjs')).href),
    import(pathToFileURL(path.join(ROOT, 'packages/database/dbPoolConfig.mjs')).href),
  ]);
  const failures = validateBackendTestProfiles({
    backendPackage,
    rootPackage,
    prePush: readFileSync(path.join(ROOT, '.husky/pre-push'), 'utf8'),
    workflowDocument: yaml.load(
      readFileSync(path.join(ROOT, '.github/workflows/test.yml'), 'utf8')
    ),
    maxWorkers: jestConfig.maxWorkers,
    poolSize: getPoolConfig({ NODE_ENV: 'test' }).connection_limit,
  });

  if (failures.length) {
    for (const failure of failures) {
      console.error(`[backend-test-profiles] ${failure}`);
    }
    process.exit(1);
  }
  console.log('[backend-test-profiles] PASS');
}

if (isMainScript(import.meta.url)) {
  await main();
}
