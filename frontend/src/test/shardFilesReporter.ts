/**
 * What one CI frontend shard actually ran (Equoria-orvio).
 *
 * A shard can pass while leaving files out: Equoria-bnwip is a whole project
 * dropped with exit 0, and `RequireAllProjectsReporter` stands down inside a
 * shard. So each shard writes `vitest-shard-files/files-<shard>.json` with every
 * test module it ran, and `scripts/check-frontend-shards.mjs` compares the lists
 * of all shards with the test and story files git tracks.
 *
 * Added on the shard command in `.github/workflows/test.yml`; it writes nothing
 * outside a sharded run.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Reporter, TestModule, Vitest } from 'vitest/node';

export default class ShardFilesReporter implements Reporter {
  private ctx: Vitest | undefined;

  onInit(ctx: Vitest): void {
    this.ctx = ctx;
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>): void {
    const shard = this.ctx?.config.shard;
    if (!this.ctx || !shard) {
      return;
    }
    const { root } = this.ctx.config;
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
    // Where the Vitest root sits in the repository, e.g. "frontend/".
    const prefix = git('rev-parse', '--show-prefix');
    const report = {
      commit: git('rev-parse', 'HEAD'),
      shard: shard.index,
      shards: shard.count,
      files: testModules.map((module) => ({
        project: module.project.name,
        file: prefix + path.relative(root, module.moduleId).split(path.sep).join('/'),
        state: module.state(),
      })),
    };
    const directory = path.join(root, 'vitest-shard-files');
    mkdirSync(directory, { recursive: true });
    writeFileSync(path.join(directory, `files-${shard.index}.json`), JSON.stringify(report));
  }
}
