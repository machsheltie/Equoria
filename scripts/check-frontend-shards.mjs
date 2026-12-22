#!/usr/bin/env node
// The frontend suite runs as Vitest shards in .github/workflows/test.yml, and
// the job branch protection requires, "Frontend Tests (Vitest)", stands for all
// of them (Equoria-orvio). It runs this first: it fails unless every shard
// passed and each one sent exactly its own results, so a shard that failed, was
// cancelled or skipped, or never reported cannot turn into a pass.
//
// Run: SHARD_RESULT=<needs result> node scripts/check-frontend-shards.mjs <dir> <shards>

import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * What is wrong with a sharded frontend run; an empty list means nothing is.
 * `result` is the matrix's result as a whole, `files` what the shards sent.
 */
export function frontendShardProblems({ result, files, shards }) {
  if (!Number.isInteger(shards) || shards < 1) {
    return [`the number of shards must be a whole number above 0, not ${shards}`];
  }

  const problems = [];
  if (result !== 'success') {
    problems.push(`the shard jobs ended "${result || 'with no result'}", not "success"`);
  }

  const expected = Array.from({ length: shards }, (_, i) => `blob-${i + 1}.json`);
  for (const name of expected.filter((name) => !files.includes(name))) {
    problems.push(`no results from one shard: ${name} is missing`);
  }
  for (const name of files.filter((name) => !expected.includes(name))) {
    problems.push(`unexpected file among the shard results: ${name}`);
  }
  return problems;
}

function main([directory, shards]) {
  let files = [];
  try {
    files = readdirSync(directory);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw error;
    }
    // No directory: nothing was downloaded, so every shard is missing.
  }

  const problems = frontendShardProblems({
    result: process.env.SHARD_RESULT,
    files,
    shards: Number(shards),
  });
  if (problems.length > 0) {
    for (const problem of problems) {
      console.error(`::error title=Frontend shards::${problem}`);
    }
    process.exit(1);
  }
  console.log(`All ${shards} frontend shards passed and sent their results.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2));
}
