/**
 * The workflow-file doctrine check (Equoria-axyem.6, owner ruling Q-DESK-532 A,
 * 2026-12-08) replaces actionlint with a small Node check: every file under
 * .github/workflows/ must parse as YAML and be a well-formed GitHub Actions
 * workflow, so a broken workflow fails the local gate before it reaches master.
 *
 * The clean-tree case scans the real repository. Planted cases write a
 * throwaway `.github/workflows/` tree in an OS temp directory (never inside the
 * repo) and remove it afterwards.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  checkWorkflowText,
  checkExpression,
  scanWorkflows,
} from '../../scripts/doctrine-checks/check-workflows-lint.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const checkScript = path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-workflows-lint.mjs');
const tempRoots = [];

function makeTempRepo(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'workflowFilesDoctrine-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
  expect(tempRoots).toHaveLength(0);
});

// A minimal valid workflow; each planted case edits one thing.
const validWorkflow = `name: Valid
on:
  push:
    branches: [master]
  workflow_dispatch:
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    outputs:
      shard: \${{ steps.pick-shard.outputs.value }}
    steps:
      - uses: actions/checkout@v6
      - id: pick-shard
        run: echo "value=1" >> "$GITHUB_OUTPUT"
  test:
    needs: build
    if: github.event_name == 'push' && !cancelled()
    runs-on: \${{ matrix.os }}
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest]
    steps:
      - name: Use the shard
        env:
          shard: \${{ fromJSON(needs.build.outputs.shard) }}
        run: echo "$shard"
  reuse:
    needs: [build, test]
    uses: ./.github/workflows/other.yml
    with:
      label: \${{ format('{0}-{1}', github.ref_name, needs.test.result) }}
    secrets: inherit
`;

function messagesFor(text) {
  return checkWorkflowText(text, 'planted.yml').map(v => v.message);
}

describe('workflow-file check: clean trees', () => {
  it('passes on every workflow in the real repository', () => {
    expect(scanWorkflows(repoRoot)).toEqual([]);
  });

  it('passes on a valid workflow using needs outputs, matrix, reusable calls and functions', () => {
    expect(messagesFor(validWorkflow)).toEqual([]);
  });

  it('the command line exits 0 on the real repository', () => {
    const run = spawnSync(process.execPath, [checkScript], { encoding: 'utf8' });
    expect(run.status).toBe(0);
  });
});

describe('workflow-file check: YAML errors', () => {
  it('fails on a YAML syntax error', () => {
    const text = validWorkflow.replace('    branches: [master]', '    branches: [master');
    const messages = messagesFor(text);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/YAML/);
  });

  it('fails on a duplicate key', () => {
    const text = validWorkflow.replace(
      '    runs-on: ubuntu-latest\n',
      '    runs-on: ubuntu-latest\n    runs-on: windows-latest\n',
    );
    expect(messagesFor(text).join('\n')).toMatch(/YAML.*duplicated mapping key/s);
  });

  it('fails on a file that is not a mapping', () => {
    expect(messagesFor('- just\n- a list\n')).toEqual([expect.stringMatching(/not a YAML mapping/)]);
  });

  it('fails on an empty file', () => {
    expect(messagesFor('')).toEqual([expect.stringMatching(/not a YAML mapping/)]);
  });
});

describe('workflow-file check: structure', () => {
  it('fails on an unknown top-level key', () => {
    const text = validWorkflow.replace('permissions:\n', 'permission:\n');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/unknown top-level key "permission"/));
  });

  it('fails when jobs is missing', () => {
    const text = 'name: X\non: push\n';
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/"jobs" is missing/));
  });

  it('fails when on is missing', () => {
    const text = validWorkflow.replace(/^on:\n {2}push:\n {4}branches: \[master\]\n {2}workflow_dispatch:\n/m, '');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/"on" is missing/));
  });

  it('fails on an unknown job-level key (typo of runs-on), and reports runs-on missing', () => {
    const text = validWorkflow.replace('    runs-on: ubuntu-latest\n', '    runs_on: ubuntu-latest\n');
    const messages = messagesFor(text);
    expect(messages).toContainEqual(expect.stringMatching(/jobs\.build: unknown key "runs_on"/));
    expect(messages).toContainEqual(expect.stringMatching(/jobs\.build: "runs-on" is missing/));
  });

  it('fails when a job has no steps', () => {
    const text = 'on: push\njobs:\n  lonely:\n    runs-on: ubuntu-latest\n';
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/jobs\.lonely: "steps" is missing/));
  });

  it('fails when a job has an empty steps list', () => {
    const text = 'on: push\njobs:\n  lonely:\n    runs-on: ubuntu-latest\n    steps: []\n';
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/jobs\.lonely: "steps" must be a non-empty list/));
  });

  it('fails on an unknown step-level key', () => {
    const text = validWorkflow.replace(
      '        run: echo "$shard"\n',
      '        run: echo "$shard"\n        working_directory: backend\n',
    );
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.test\.steps\[0\]: unknown key "working_directory"/),
    );
  });

  it('fails on a step that has both run and uses', () => {
    const text = validWorkflow.replace(
      '      - uses: actions/checkout@v6\n',
      '      - uses: actions/checkout@v6\n        run: echo both\n',
    );
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.build\.steps\[0\]: a step needs exactly one of "run" or "uses"/),
    );
  });

  it('fails on a step that has neither run nor uses', () => {
    const text = validWorkflow.replace('      - uses: actions/checkout@v6\n', '      - name: Does nothing\n');
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.build\.steps\[0\]: a step needs exactly one of "run" or "uses"/),
    );
  });

  it('fails on a duplicated step id within a job', () => {
    const text = validWorkflow.replace(
      '      - uses: actions/checkout@v6\n',
      '      - uses: actions/checkout@v6\n        id: pick-shard\n',
    );
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.build\.steps\[1\]: step id "pick-shard" is already used/),
    );
  });

  it('fails on a reusable-workflow job that also declares steps', () => {
    const text = validWorkflow.replace(
      '    secrets: inherit\n',
      '    secrets: inherit\n    steps:\n      - run: echo no\n',
    );
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.reuse: unknown key "steps" for a job that calls a reusable workflow/),
    );
  });

  it('fails on an unknown strategy key', () => {
    const text = validWorkflow.replace('      fail-fast: false\n', '      failfast: false\n');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/jobs\.test\.strategy: unknown key "failfast"/));
  });

  it('fails on an invalid job id', () => {
    const text = 'on: push\njobs:\n  1st-job:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n';
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/job id "1st-job" is invalid/));
  });
});

describe('workflow-file check: needs references', () => {
  it('fails on needs naming a job that does not exist', () => {
    const text = validWorkflow.replace('    needs: build\n', '    needs: biuld\n');
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.test: needs "biuld", which is not a job in this workflow/),
    );
  });

  it('fails on needs naming the job itself', () => {
    const text = validWorkflow.replace('    needs: build\n', '    needs: [build, test]\n');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/jobs\.test: needs itself/));
  });

  it('fails on a needs cycle', () => {
    const text = validWorkflow.replace('  build:\n    runs-on', '  build:\n    needs: reuse\n    runs-on');
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/needs cycle: build -> reuse -> build|needs cycle: .*build.*reuse/),
    );
  });

  it("fails on a needs.<job> expression for a job not in that job's needs", () => {
    const text = validWorkflow.replace('needs.test.result', 'needs.missing.result');
    expect(messagesFor(text)).toContainEqual(
      expect.stringMatching(/jobs\.reuse: expression reads needs\.missing, but "missing" is not in this job's needs/),
    );
  });
});

describe('workflow-file check: ${{ }} expressions', () => {
  it('fails on an unterminated expression', () => {
    const text = validWorkflow.replace('run: echo "$shard"', 'run: echo ${{ github.sha');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/unterminated \$\{\{/));
  });

  it('fails on an unknown function', () => {
    const text = validWorkflow.replace('fromJSON(needs.build.outputs.shard)', 'fromJson2(needs.build.outputs.shard)');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/unknown function "fromJson2"/));
  });

  it('fails on a misspelled context', () => {
    const text = validWorkflow.replace('github.ref_name', 'gihub.ref_name');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/unknown context "gihub"/));
  });

  it('fails on a dangling operator in a bare if', () => {
    const text = validWorkflow.replace(
      "if: github.event_name == 'push' && !cancelled()",
      "if: github.event_name == 'push' &&",
    );
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/jobs\.test\.if: .*unexpected end of expression/));
  });

  it('fails on a double-quoted string, which Actions does not accept', () => {
    const text = validWorkflow.replace("github.event_name == 'push'", 'github.event_name == "push"');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/unexpected character '"'/));
  });

  it('fails on an unbalanced parenthesis', () => {
    const text = validWorkflow.replace('!cancelled()', '!cancelled(');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/jobs\.test\.if/));
  });

  it('fails on a single = used as comparison', () => {
    const text = validWorkflow.replace("github.event_name == 'push'", "github.event_name = 'push'");
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/unexpected character '='/));
  });

  it('fails on an empty expression', () => {
    const text = validWorkflow.replace('${{ matrix.os }}', '${{ }}');
    expect(messagesFor(text)).toContainEqual(expect.stringMatching(/empty expression/));
  });

  it('accepts the expression forms the repository uses', () => {
    for (const expression of [
      "github.event_name == 'pull_request' && contains(github.event.pull_request.labels.*.name, 'run-e2e')",
      "startsWith(github.ref, 'refs/tags/') || github.ref == 'refs/heads/master'",
      "hashFiles('**/package-lock.json') != ''",
      "always() && (needs.build.result == 'failure' || needs.build.result == 'cancelled')",
      'toJSON(steps)',
      'matrix.shard >= 2 && matrix.shard <= 0x10',
      '-1 < 1.5e3',
      "'it''s quoted'",
      "github.event.inputs['dry-run'] == 'true'",
      "case(true, 'a', 'b')",
      "join(fromJSON('[1,2]'), ', ')",
      'null == false',
    ]) {
      expect({ expression, errors: checkExpression(expression).errors }).toEqual({ expression, errors: [] });
    }
  });
});

describe('workflow-file check: fails closed', () => {
  it('throws when .github/workflows is missing', () => {
    const root = makeTempRepo({ 'README.md': 'x\n' });
    expect(() => scanWorkflows(root)).toThrow(/no \.github\/workflows directory/);
  });

  it('throws when .github/workflows holds no workflow files', () => {
    const root = makeTempRepo({ '.github/workflows/notes.txt': 'x\n' });
    expect(() => scanWorkflows(root)).toThrow(/no workflow files/);
  });

  it('reports a planted broken workflow by file name and the command line exits 1', () => {
    const root = makeTempRepo({
      '.github/workflows/good.yml': validWorkflow,
      '.github/workflows/broken.yaml': validWorkflow.replace('    branches: [master]', '    branches: [master'),
    });
    const violations = scanWorkflows(root);
    expect(violations.map(v => v.file)).toEqual(['.github/workflows/broken.yaml']);

    const run = spawnSync(process.execPath, [checkScript, root], { encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/\.github\/workflows\/broken\.yaml/);
  });

  it('the command line exits non-zero when the workflow directory is missing', () => {
    const root = makeTempRepo({ 'README.md': 'x\n' });
    const run = spawnSync(process.execPath, [checkScript, root], { encoding: 'utf8' });
    expect(run.status).toBe(2);
  });
});
