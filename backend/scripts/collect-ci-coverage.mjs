/**
 * The artifact downloader can succeed with a subset of matches. nyc also
 * treats unreadable JSON as {}. Require one usable Istanbul map per matrix
 * entry before nyc merge, using the workflow from this checkout.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { isMainScript } from '../../scripts/preflight/isMainScript.mjs';

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateMap(text) {
  const data = JSON.parse(text);
  if (!isRecord(data) || Object.keys(data).length === 0) {
    throw new Error('Empty coverage map');
  }
  for (const entry of Object.values(data)) {
    const fields = ['statementMap', 'fnMap', 'branchMap', 's', 'f', 'b'];
    if (!entry?.path || !fields.every(key => isRecord(entry[key]))) {
      throw new Error('Invalid Istanbul file coverage');
    }
  }
}

export function collectCoverage(backendDir) {
  const workflow = new URL('../../.github/workflows/test.yml', import.meta.url);
  const { jobs } = yaml.load(readFileSync(workflow, 'utf8'));
  const shards = jobs['backend-tests'].strategy.matrix.include.map(({ shard }) => shard);
  if (
    !shards.length ||
    new Set(shards).size !== shards.length ||
    !shards.every(Number.isSafeInteger)
  ) {
    throw new Error('Expected distinct integer shard IDs in the backend matrix');
  }

  const inputs = path.join(backendDir, 'coverage-inputs');
  mkdirSync(inputs, { recursive: true });
  for (const shard of shards) {
    const artifact = `coverage-shard-${shard}`;
    const source = path.join(backendDir, 'coverage-shards', artifact, 'coverage-final.json');
    const text = readFileSync(source, 'utf8');
    try {
      validateMap(text);
    } catch (cause) {
      throw new Error(`${artifact}: ${cause.message}`, { cause });
    }
    writeFileSync(path.join(inputs, `${artifact}.json`), text);
  }
}

if (isMainScript(import.meta.url)) {
  collectCoverage(process.cwd());
}
