import { describe, expect, it } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

import { frontendShardProblems } from '../../scripts/check-frontend-shards.mjs';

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
const blobs = count => Array.from({ length: count }, (_, i) => `blob-${i + 1}.json`);

/** Run a repo script as CI does and report how it exited. */
function run(script, args, env = {}) {
  return spawnSync(process.execPath, [path.join(repo, script), ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

/** Give `use` a throwaway directory holding the named files. */
function withFiles(files, use) {
  const directory = mkdtempSync(path.join(tmpdir(), 'ciFrontend-'));
  try {
    for (const [name, text] of Object.entries(files)) {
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
    expect(shards.length).toBeGreaterThan(1);
    expect(shardJob.strategy['fail-fast']).toBe(false);
    expect(shardJob['timeout-minutes']).toBe(15);
    expect(shardJob.if).toBeUndefined();
    const tests = step(shardJob, 'Run Vitest with coverage');
    expect(tests.run.trim()).toBe(
      'npm run test:coverage -- --shard=${{ matrix.shard }}/${{ strategy.job-total }} ' +
        '--reporter=default --reporter=blob ' +
        '--outputFile.blob=vitest-blobs/blob-${{ matrix.shard }}.json',
    );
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
    const check = step(resultJob, 'Fail unless every shard passed and reported');
    expect(check.run).toBe(`node scripts/check-frontend-shards.mjs frontend/vitest-blobs ${shards.length}`);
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
    const merge = step(resultJob, 'Merge test and coverage results');
    expect(merge.run).toBe('npx vitest run --merge-reports=vitest-blobs --coverage');
    expect(merge.if).toBeUndefined();
    const order = [
      'Download the results of every shard',
      'Fail unless every shard passed and reported',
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
  it('passes only when every shard passed and reported', () => {
    expect(frontendShardProblems({ result: 'success', files: blobs(4), shards: 4 })).toEqual([]);
  });

  it.each(['failure', 'cancelled', 'skipped', '', undefined])(
    'fails when the shard jobs ended %j, even with every result present',
    result => {
      expect(frontendShardProblems({ result, files: blobs(4), shards: 4 })).toHaveLength(1);
    },
  );

  it('fails for a missing shard, a stray file and a nonsense shard count', () => {
    const missing = frontendShardProblems({
      result: 'success',
      files: ['blob-1.json', 'blob-3.json', 'blob-4.json'],
      shards: 4,
    });
    expect(missing).toEqual(['no results from one shard: blob-2.json is missing']);
    expect(frontendShardProblems({ result: 'success', files: blobs(5), shards: 4 })).toEqual([
      'unexpected file among the shard results: blob-5.json',
    ]);
    expect(frontendShardProblems({ result: 'success', files: [], shards: 0 })).toHaveLength(1);
    expect(frontendShardProblems({ result: 'success', files: [], shards: NaN })).toHaveLength(1);
  });

  it('exits as CI needs: 0 for a full green set, 1 for a failed or missing shard', () => {
    const script = 'scripts/check-frontend-shards.mjs';
    const files = Object.fromEntries(blobs(2).map(name => [name, '[]']));
    withFiles(files, directory => {
      expect(run(script, [directory, '2'], { SHARD_RESULT: 'success' }).status).toBe(0);
      expect(run(script, [directory, '2'], { SHARD_RESULT: 'cancelled' }).status).toBe(1);
      expect(run(script, [directory, '3'], { SHARD_RESULT: 'success' }).status).toBe(1);
      const nothing = path.join(directory, 'nothingDownloaded');
      expect(run(script, [nothing, '2'], { SHARD_RESULT: 'success' }).status).toBe(1);
    });
  });
});

describe('the sentinel mirror check and a job that always runs', () => {
  const script = 'scripts/doctrine-checks/check-critical-jobs-mirrors.mjs';
  const exitFor = text =>
    withFiles({ 'test.yml': text }, directory => run(script, [path.join(directory, 'test.yml')])).status;
  const resultHeader = 'needs: [frontend-tests-shard]\n    if: always()\n';

  it('accepts always() on a job the sentinel expects on every run', () => {
    expect(workflow).toContain(resultHeader);
    expect(exitFor(workflow)).toBe(0);
  });

  it.each(['failure()', '!cancelled()', "github.ref == 'refs/heads/master'"])(
    'still rejects `if: %s` on such a job',
    condition => {
      const planted = workflow.replace(resultHeader, `needs: [frontend-tests-shard]\n    if: ${condition}\n`);
      expect(exitFor(planted)).toBe(1);
    },
  );
});
