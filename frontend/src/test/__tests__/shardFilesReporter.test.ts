/**
 * Equoria-orvio — a shard that passes with part of the suite missing must not
 * turn the required frontend check green.
 *
 * Spawns the REAL vitest CLI as CI does (two shards, blob reporter, the REAL
 * shard file reporter, then `--merge-reports` with the REAL
 * RequireAllProjectsReporter) in a throwaway git repository, then runs the REAL
 * `scripts/check-frontend-shards.mjs` over what the shards wrote. The throwaway
 * "storybook" project is a plain node project: no browser is started.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const requireAll = path.resolve(here, '../requireAllProjectsReporter.ts');
const shardFiles = path.resolve(here, '../shardFilesReporter.ts');
const check = path.resolve(here, '../../../../scripts/check-frontend-shards.mjs');
const vitestBin = path.join(
  path.dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs'
);

const names = ['one', 'two', 'three', 'four', 'five', 'six'];
const stories = names.map((name) => `frontend/src/${name}.stories.js`);

/** The environment without the outer run's VITEST_* and any hook's GIT_*. */
function cleanEnv(extra: Record<string, string> = {}) {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('VITEST') || key.startsWith('GIT_')) delete env[key];
  }
  return { ...env, ...extra };
}

describe('frontend shard completeness, end to end', () => {
  let root: string;
  let frontend: string;

  const node = (args: string[], cwd: string, extra: Record<string, string> = {}) => {
    const result = spawnSync(process.execPath, args, {
      cwd,
      encoding: 'utf-8',
      env: cleanEnv(extra),
      timeout: 120_000,
    });
    return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
  };

  const vitest = (config: string, extra: string[]) =>
    node([vitestBin, 'run', '--config', config, '--maxWorkers=1', ...extra], frontend);

  /** Run both shards, the second with its own config, then keep their output. */
  const runShards = (label: string, secondShardConfig: string) => {
    const statuses = ['vitest.all.mjs', secondShardConfig].map((config, i) => {
      const shard = i + 1;
      return vitest(config, [
        `--shard=${shard}/2`,
        '--reporter=default',
        '--reporter=blob',
        `--outputFile.blob=vitest-blobs/blob-${shard}.json`,
        `--reporter=${shardFiles}`,
      ]).status;
    });
    const out = path.join(frontend, label);
    for (const directory of ['vitest-blobs', 'vitest-shard-files']) {
      cpSync(path.join(frontend, directory), path.join(out, directory), { recursive: true });
      rmSync(path.join(frontend, directory), { recursive: true, force: true });
    }
    const merge = vitest('vitest.all.mjs', [`--merge-reports=${label}/vitest-blobs`]);
    const checked = node(
      [check, `frontend/${label}/vitest-blobs`, '2', `frontend/${label}/vitest-shard-files`],
      root,
      { SHARD_RESULT: 'success' }
    );
    return { statuses, merge, checked, out };
  };

  beforeAll(() => {
    root = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), 'equoria-orvio-')));
    frontend = path.join(root, 'frontend');
    mkdirSync(path.join(frontend, 'src'), { recursive: true });
    for (const name of names) {
      for (const kind of ['test', 'stories']) {
        writeFileSync(
          path.join(frontend, 'src', `${name}.${kind}.js`),
          `test('${name} ${kind} runs', () => {});\n`
        );
      }
    }
    const config = (storybookInclude: string) => `
import Reporter from ${JSON.stringify(pathToFileURL(requireAll).href)};
export default {
  test: {
    reporters: ['default', new Reporter()],
    projects: [
      { extends: true, test: { globals: true, include: ['src/**/*.test.js'] } },
      { extends: true, test: { name: 'storybook', globals: true, include: [${JSON.stringify(storybookInclude)}] } },
    ],
  },
};
`;
    writeFileSync(path.join(frontend, 'vitest.all.mjs'), config('src/**/*.stories.js'));
    writeFileSync(path.join(frontend, 'vitest.dropped.mjs'), config('nothing/**/*.stories.js'));

    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], {
        cwd: root,
        env: cleanEnv(),
      });
    git('init', '--quiet');
    git('add', 'frontend/src');
    git('commit', '--quiet', '--no-gpg-sign', '-m', 'throwaway');
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('passes when the shards together ran every file once', () => {
    const { statuses, merge, checked, out } = runShards('whole', 'vitest.all.mjs');
    expect(statuses).toEqual([0, 0]);
    expect(merge.status).toBe(0);
    expect(checked.output).toContain('every test and story file once');
    expect(checked.status).toBe(0);
    const ran = [1, 2].flatMap(
      (shard) =>
        JSON.parse(readFileSync(path.join(out, `vitest-shard-files/files-${shard}.json`), 'utf8'))
          .files
    );
    expect(ran).toHaveLength(names.length * 2);
  }, 400_000);

  it('fails when one shard drops a project, though the shards and the merge pass', () => {
    const { statuses, merge, checked } = runShards('dropped', 'vitest.dropped.mjs');
    // The false green this check exists for: nothing else notices.
    expect(statuses).toEqual([0, 0]);
    expect(merge.status).toBe(0);
    expect(merge.output).not.toContain('Missing:');

    expect(checked.status).toBe(1);
    expect(checked.output).toContain('not run by any shard');
    expect(stories.some((file) => checked.output.includes(file))).toBe(true);
  }, 400_000);
});
