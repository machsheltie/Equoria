/**
 * Module barrel doctrine (Equoria-q4uem.19): a directory under backend/modules/ that holds
 * production source must have an index.mjs barrel, or the module graph does not count it and the
 * boundary gate has a blind spot (leaderboards sat in that blind spot). A directory with no
 * production source (empty, or tests only) is not a module and is ignored.
 *
 * The plant carries the gate's own reserved scratch token (`_ws4graphplant_`), so concurrent
 * doctrine checks skip it; it is removed in `afterEach`, even when an assertion fails.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const gate = path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-module-dependency-graph.mjs');
const modulesDir = path.join(repoRoot, 'backend', 'modules');
const planted = [];

function plant(name, files) {
  const dir = path.join(modulesDir, `_ws4graphplant_${name}`);
  planted.push(dir);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return dir;
}

function runGate() {
  const result = spawnSync(process.execPath, [gate], { cwd: repoRoot, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

afterEach(() => {
  while (planted.length > 0) {
    fs.rmSync(planted.pop(), { recursive: true, force: true });
  }
});

describe('module barrel required (check-module-dependency-graph R7)', () => {
  it('passes on the real tree and counts leaderboards as a module', () => {
    const { status, output } = runGate();
    expect(output).toMatch(/^\[module-dependency-graph\] modules: .*\bleaderboards\b/m);
    expect(status).toBe(0);
  });

  it('fails a barrel-less directory that holds production source', () => {
    plant('prodNoBarrel', { 'services/thing.mjs': 'export const thing = 1;\n' });
    const { status, output } = runGate();
    expect(status).toBe(1);
    expect(output).toMatch(/R7 module directory without index\.mjs: _ws4graphplant_prodNoBarrel\//);
  });

  it('ignores an empty directory and a tests-only directory', () => {
    plant('emptyRetired', {});
    plant('testsOnly', { '__tests__/thing.test.mjs': 'export {};\n' });
    expect(runGate().status).toBe(0);
  });
});
