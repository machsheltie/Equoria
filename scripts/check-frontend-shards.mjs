#!/usr/bin/env node
// The frontend suite runs as Vitest shards in .github/workflows/test.yml, and
// the job branch protection requires, "Frontend Tests (Vitest)", stands for all
// of them (Equoria-orvio). It runs this first and fails closed unless every
// shard passed, sent its results, and listed what it ran
// (frontend/src/test/shardFilesReporter.ts), and those lists together hold
// every test and story file git tracks at this commit exactly once. So a shard
// that failed, was cancelled, never reported, or passed with files or a whole
// project left out cannot turn into a pass.
//
// Run from the repository root:
//   SHARD_RESULT=<needs result> node scripts/check-frontend-shards.mjs <results> <shards> <file lists>

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The two Vitest projects and the files each one runs, as frontend/vitest.config.ts
// (include) and frontend/.storybook/main.ts (stories) have them. Listed here on
// purpose: asking Vitest what it should run would repeat whatever it dropped.
// The unit project has no name there, so Vitest reports it by its number; every
// project that is not storybook counts as the unit one.
const UNIT = 'unit';
const STORYBOOK = 'storybook';
const projectFiles = [
  [STORYBOOK, /^frontend\/src\/.+\.stories\.(js|jsx|mjs|ts|tsx)$/],
  [UNIT, /^frontend\/src\/.+\.(test|spec)\.(js|mjs|cjs|ts|mts|cts|jsx|tsx)$/],
];
const mostNamed = 20;

const key = (project, file) => `${project}: ${file}`;
/** A browser project reports as "name (instance)". */
const projectOf = (name) => (name.replace(/ \([^)]*\)$/, '') === STORYBOOK ? STORYBOOK : UNIT);

/** Every test and story file among `tracked` repository paths, with its project. */
export function expectedFrontendFiles(tracked) {
  return tracked.flatMap((file) => {
    const match = projectFiles.find(([, pattern]) => pattern.test(file));
    return match ? [{ project: match[0], file }] : [];
  });
}

/** One shard's file list, or the reason it cannot be trusted. */
function readShardReport(text, { name, shard, shards, commit }) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return { problem: `${name} cannot be read as JSON` };
  }
  if (
    !Array.isArray(report?.files) ||
    !report.files.every(
      (each) => typeof each?.project === 'string' && typeof each?.file === 'string'
    )
  ) {
    return { problem: `${name} does not hold a list of files` };
  }
  if (report.commit !== commit) {
    return { problem: `${name} is from another commit: ${report.commit}, not ${commit}` };
  }
  if (report.shard !== shard || report.shards !== shards) {
    return { problem: `${name} is from shard ${report.shard} of ${report.shards}` };
  }
  if (report.files.length === 0) {
    return { problem: `${name} lists no files` };
  }
  return { files: report.files };
}

function named(files) {
  const shown = files.slice(0, mostNamed).join(', ');
  return files.length > mostNamed ? `${shown} and ${files.length - mostNamed} more` : shown;
}

/** How the lists of all shards differ from the files that should have run. */
function completenessProblems(ran, expected) {
  const problems = [];
  for (const [project] of projectFiles) {
    if (!expected.some((each) => each.project === project)) {
      problems.push(`git lists no ${project} files: the listing is broken`);
    }
  }

  const times = new Map(expected.map(({ project, file }) => [key(project, file), 0]));
  const extra = [];
  const unfinished = [];
  for (const { project, file, state } of ran) {
    const id = key(projectOf(project), file);
    if (times.has(id)) {
      times.set(id, times.get(id) + 1);
    } else {
      extra.push(id);
    }
    if (state !== 'passed') {
      unfinished.push(`${id} (${state})`);
    }
  }

  const missing = [...times].filter(([, count]) => count === 0).map(([id]) => id);
  const repeated = [...times].filter(([, count]) => count > 1).map(([id]) => id);
  for (const [what, files] of [
    ['not run by any shard', missing],
    ['run more than once', repeated],
    ['run but not a tracked test or story file of that project', extra],
    ['listed without passing', unfinished],
  ]) {
    if (files.length > 0) {
      problems.push(`${files.length} ${what}: ${named(files)}`);
    }
  }
  return problems;
}

/**
 * What is wrong with a sharded frontend run; an empty list means nothing is.
 * `result` is the matrix's result as a whole, `results` the size of each result
 * file the shards sent by name, `lists` the text of each file list by name,
 * `expected` from `expectedFrontendFiles` and `commit` the one checked out.
 */
export function frontendShardProblems({ result, results, lists, expected, commit, shards }) {
  if (!Number.isInteger(shards) || shards < 1) {
    return [`the number of shards must be a whole number above 0, not ${shards}`];
  }

  const problems = [];
  if (result !== 'success') {
    problems.push(`the shard jobs ended "${result || 'with no result'}", not "success"`);
  }

  const ran = [];
  const resultNames = [];
  const listNames = [];
  for (let shard = 1; shard <= shards; shard += 1) {
    const blob = `blob-${shard}.json`;
    resultNames.push(blob);
    if (!(blob in results)) {
      problems.push(`no results from one shard: ${blob} is missing`);
    } else if (results[blob] === 0) {
      problems.push(`no results from one shard: ${blob} is empty`);
    }

    const name = `files-${shard}.json`;
    listNames.push(name);
    if (!(name in lists)) {
      problems.push(`no file list from one shard: ${name} is missing`);
      continue;
    }
    const report = readShardReport(lists[name], { name, shard, shards, commit });
    if (report.problem) {
      problems.push(report.problem);
    } else {
      ran.push(...report.files);
    }
  }

  for (const name of Object.keys(results).filter((name) => !resultNames.includes(name))) {
    problems.push(`unexpected file among the shard results: ${name}`);
  }
  for (const name of Object.keys(lists).filter((name) => !listNames.includes(name))) {
    problems.push(`unexpected file among the shard file lists: ${name}`);
  }
  return [...problems, ...completenessProblems(ran, expected)];
}

/** `{ name: read(path) }` for a directory; empty when nothing was downloaded. */
function readDirectory(directory, read) {
  let names;
  try {
    names = readdirSync(directory);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    return {};
  }
  return Object.fromEntries(names.map((name) => [name, read(path.join(directory, name))]));
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 2 ** 26 });

function main([resultsDirectory, shards, listsDirectory]) {
  if (!resultsDirectory || !listsDirectory) {
    console.error('usage: check-frontend-shards.mjs <results> <shards> <file lists>');
    process.exit(1);
  }
  const expected = expectedFrontendFiles(
    git('ls-files', '-z', '--', 'frontend/src').split('\0').filter(Boolean)
  );
  const problems = frontendShardProblems({
    result: process.env.SHARD_RESULT,
    results: readDirectory(resultsDirectory, (file) => statSync(file).size),
    lists: readDirectory(listsDirectory, (file) => readFileSync(file, 'utf8')),
    expected,
    commit: git('rev-parse', 'HEAD').trim(),
    shards: Number(shards),
  });
  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`::error title=Frontend shards::${problem.replace(/[\r\n]+/g, ' ')}`);
    }
    process.exit(1);
  }
  console.log(
    `All ${shards} frontend shards passed and together ran every test and story file once ` +
      `(${expected.length} files).`
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2));
}
