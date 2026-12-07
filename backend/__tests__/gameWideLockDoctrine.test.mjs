/**
 * The game-wide lock doctrine check (Equoria-g750f.7): a backend test file that
 * runs a job over every player's rows must hold the game-wide suite lock
 * exclusive, and only such files may.
 *
 * The clean-tree case scans the real repository. The planted cases write a
 * throwaway tree in an OS temp directory (never inside the repo) and remove it
 * afterwards. The pragma reader is checked against Jest's own docblock parser,
 * the one that hands the pragma to the test environment.
 *
 * Reads files only, so it opts out of the lock.
 *
 * @gameWideLock none
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  allRowEntryPoints,
  findAllRowCalls,
  readGameWideLockPragma,
  scanGameWideLock,
  scopableEntryPoints,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const jestDocblock = createRequire(path.join(repoRoot, 'node_modules', 'jest-runner', 'package.json'))('jest-docblock');
const noAllowlist = { calls: [], exclusive: [] };
const tempRoots = [];

const exclusiveHeader = '/**\n * Runs the foaling pass.\n *\n * @gameWideLock exclusive\n */\n';

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockDoctrine-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

const kinds = result => result.violations.map(v => `${v.file}:${v.line} ${v.kind}`);

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('game-wide lock doctrine check (Equoria-g750f.7)', () => {
  it('passes on the clean repository tree', () => {
    expect(scanGameWideLock(repoRoot).violations).toEqual([]);
  });

  it('fails a shared file that runs an all-row job, and passes it once it is exclusive', () => {
    const body = "import { runFoalingJob } from 'x';\nit('foals', async () => {\n  await runFoalingJob();\n});\n";
    const shared = makeTempTree({ 'backend/modules/horses/__tests__/foal.test.mjs': body });
    expect(kinds(scanGameWideLock(shared, noAllowlist))).toEqual([
      'backend/modules/horses/__tests__/foal.test.mjs:3 allRowWithoutExclusive',
    ]);

    const exclusive = makeTempTree({ 'backend/modules/horses/__tests__/foal.test.mjs': exclusiveHeader + body });
    expect(kinds(scanGameWideLock(exclusive, noAllowlist))).toEqual([]);
  });

  it('allows a scoped call and fails the same entry point unscoped', () => {
    const root = makeTempTree({
      'backend/__tests__/scoped.test.mjs': [
        'await processWeeklySalaries(now, { userId: user.id });',
        'await executeClosedShows({ body: { showIds: [show.id] } }, res);',
        'await runNightlyTraitReveal({',
        '  rng,',
        '  horseIds: [horse.id],',
        '});',
        'await processWeeklyCareerProgression(owner.id);',
        '',
      ].join('\n'),
      'backend/__tests__/unscoped.test.mjs': [
        'await processWeeklySalaries(now);',
        'await executeClosedShows({ body: {} }, res);',
        'await processWeeklyCareerProgression();',
        '',
      ].join('\n'),
    });
    expect(kinds(scanGameWideLock(root, noAllowlist))).toEqual([
      'backend/__tests__/unscoped.test.mjs:1 allRowWithoutExclusive',
      'backend/__tests__/unscoped.test.mjs:2 allRowWithoutExclusive',
      'backend/__tests__/unscoped.test.mjs:3 allRowWithoutExclusive',
    ]);
  });

  it('counts the all-row routes and cron registry job runs', () => {
    const source = [
      'await post(`${staffApi}/time-back/apply`, owner, body);',
      'await post(`${staffApi}/time-back/${id}/undo`, owner, body);',
      "await post('/api/v1/admin/foaling/trigger', admin, {});",
      'const summary = await retentionJob.run(cronJobService);',
      'await cleanup.run();',
      "await post('/api/v1/admin/horses/42/set-age', owner, {});",
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([
      { entryPoint: 'route time-back apply', line: 1 },
      { entryPoint: 'route time-back undo', line: 2 },
      { entryPoint: 'route foaling trigger', line: 3 },
      { entryPoint: 'cron registry job run', line: 4 },
    ]);
  });

  it('does not count a job named in a comment or a test title', () => {
    const source = [
      '// runFoalingJob() would foal every mare',
      '/* transitionElectionStatuses() */',
      "describe('executeOvernightShows()', () => {",
      "  it('runs processRiderRetirement() elsewhere', () => {});",
      '});',
      '',
    ].join('\n');
    expect(findAllRowCalls(source)).toEqual([]);
  });

  it('fails an exclusive file that runs no all-row job, unless the allowlist names it', () => {
    const files = { 'backend/__tests__/reader.test.mjs': `${exclusiveHeader}it('reads', () => {});\n` };
    expect(kinds(scanGameWideLock(makeTempTree(files), noAllowlist))).toEqual([
      'backend/__tests__/reader.test.mjs:1 exclusiveWithoutAllRowJob',
    ]);
    const allowed = { calls: [], exclusive: [{ file: 'backend/__tests__/reader.test.mjs', reason: 'planted' }] };
    expect(kinds(scanGameWideLock(makeTempTree(files), allowed))).toEqual([]);
  });

  it('fails a misplaced, repeated or unknown pragma and a manual game-wide key', () => {
    const root = makeTempTree({
      'backend/__tests__/late.test.mjs': "import x from 'y';\n/**\n * @gameWideLock exclusive\n */\n",
      'backend/__tests__/twice.test.mjs': '/**\n * @gameWideLock exclusive\n * @gameWideLock shared\n */\n',
      'backend/__tests__/typo.test.mjs': '/**\n * @gameWideLock exclusiv\n */\n',
      'backend/__tests__/manual.test.mjs': 'const lock = advisorySuiteLock(gameWideSuiteKey);\n',
    });
    expect(kinds(scanGameWideLock(root, noAllowlist))).toEqual([
      'backend/__tests__/late.test.mjs:1 pragma',
      'backend/__tests__/manual.test.mjs:1 manualLock',
      'backend/__tests__/twice.test.mjs:1 pragma',
      'backend/__tests__/typo.test.mjs:1 pragma',
    ]);
  });

  it('skips an allowlisted call and fails an allowlist entry that matches nothing', () => {
    const root = makeTempTree({
      'backend/__tests__/authz.test.mjs': "await post('/api/v1/admin/foaling/trigger', player, {});\n",
    });
    const allowlist = {
      calls: [
        { file: 'backend/__tests__/authz.test.mjs', entryPoint: 'route foaling trigger', reason: 'refused' },
        { file: 'backend/__tests__/gone.test.mjs', entryPoint: 'runFoalingJob', reason: 'stale' },
      ],
      exclusive: [],
    };
    expect(kinds(scanGameWideLock(root, allowlist))).toEqual(['backend/__tests__/gone.test.mjs:0 staleAllowlist']);
  });

  it('reads the pragma exactly as Jest hands it to the test environment', () => {
    const sources = [
      '',
      "import x from 'y';\n",
      '/** One line. */\n',
      '/** @gameWideLock exclusive */\n',
      '/**\n * Text first.\n *\n * @gameWideLock exclusive\n */\n',
      '/**\n * @jest-environment node\n * @gameWideLock none\n */\n',
      '#!/usr/bin/env node\n/**\n * @gameWideLock exclusive\n */\n',
      '\n\n/*\n * @gameWideLock exclusive\n */\n',
    ];
    for (const source of sources) {
      const jestValue = jestDocblock.parse(jestDocblock.extract(source)).gameWideLock;
      expect({ source, mode: readGameWideLockPragma(source).mode }).toEqual({ source, mode: jestValue ?? 'shared' });
    }
  });

  it('names only entry points that exist in the backend', () => {
    const sourceFiles = [];
    const walk = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', '__tests__', 'tests', 'coverage', '.jest-cache'].includes(entry.name)) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.mjs')) {
          sourceFiles.push(fs.readFileSync(full, 'utf8'));
        }
      }
    };
    walk(path.join(repoRoot, 'backend'));
    const helpers = fs.readFileSync(
      path.join(repoRoot, 'backend/modules/staff/__tests__/helpers/timeBackFixtures.mjs'),
      'utf8',
    );
    const all = sourceFiles.join('\n') + helpers;
    const missing = [...allRowEntryPoints, ...Object.keys(scopableEntryPoints)].filter(
      name => !new RegExp(`(function\\s+${name}\\b|\\b${name}\\s*[(:=])`).test(all),
    );
    expect(missing).toEqual([]);
  });
});
