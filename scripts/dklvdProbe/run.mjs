// Throwaway, never to land: runs the files of a list in batches of ten, prints every failed test, and is red unless every
// file ran and every test in it passed.  run.mjs <list file> <part> <of>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const [list, part, of] = [
  process.argv[2],
  Number(process.argv[3] ?? 1),
  Number(process.argv[4] ?? 1),
];
const all = fs
  .readFileSync(list, 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);
const files = all.filter((_, i) => i % of === part - 1);
const reportFile = '/tmp/report.json';
const rows = [];
let bad = 0;
for (let i = 0; i < files.length; i += 10) {
  const batch = files.slice(i, i + 10);
  fs.rmSync(reportFile, { force: true });
  const { status } = spawnSync(
    'node',
    [
      '--experimental-vm-modules',
      '--max-old-space-size=1536',
      'node_modules/jest/bin/jest.js',
      '--runInBand',
      '--ci',
      '--silent',
      '--forceExit',
      '--json',
      `--outputFile=${reportFile}`,
      '--runTestsByPath',
      ...batch.map((file) => file.replace('backend/', '')),
    ],
    { cwd: 'backend', stdio: ['ignore', 'ignore', 'inherit'] }
  );
  if (status !== 0) {
    bad++;
  }
  const report = fs.existsSync(reportFile)
    ? JSON.parse(fs.readFileSync(reportFile, 'utf8'))
    : { testResults: [] };
  for (const file of batch) {
    const suite = report.testResults.find(
      (result) => path.relative(process.cwd(), result.name) === file
    );
    const tests = suite?.assertionResults ?? [];
    const failed = tests.filter((test) => test.status === 'failed');
    const passed = tests.filter((test) => test.status === 'passed').length;
    const ok = suite?.status === 'passed' && passed > 0 && passed === tests.length;
    if (!ok) {
      bad++;
    }
    rows.push(`RESULT ${ok ? 'green' : 'RED'} ${file} passed ${passed} of ${tests.length}`);
    for (const test of failed) {
      const text = stripVTControlCharacters(test.failureMessages.join('\n'));
      rows.push(`  FAILED ${test.fullName}\n    ${text.slice(0, 900).replace(/\n/g, '\n    ')}`);
    }
    if (!ok && failed.length === 0) {
      rows.push(`  NOT RUN ${(suite?.message ?? 'not in the report').slice(0, 900)}`);
    }
  }
}
console.log(
  `\n==== SUMMARY ${list} part ${part} of ${of}: ${files.length} of ${all.length} files, bad ${bad}`
);
console.log(`${rows.join('\n')}\n==== END`);
process.exitCode = bad ? 1 : 0;
