import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';

const workflow = yaml.load(readFileSync(new URL('../../.github/workflows/test.yml', import.meta.url), 'utf8'));
const matrix = workflow.jobs['backend-tests'].strategy.matrix.include;

function mainShards(file) {
  return matrix.filter(({ pattern }) => new RegExp(pattern, 'i').test(file)).map(({ shard }) => shard);
}

describe('CI backend module assignments (Equoria-6w2ir)', () => {
  it.each([
    ['staff', 13],
    ['grooms', 1],
    ['users', 1],
    ['competition', 8],
    ['traits', 18],
    ['economy', 18],
    ['training', 18],
    ['marketplace', 18],
    ['breeding', 18],
    ['trainers', 18],
    ['community', 18],
    ['crafting', 18],
  ])('assigns direct and nested %s suites to shard %i alone', (domain, shard) => {
    const root = `backend/modules/${domain}`;
    expect(mainShards(`${root}/__tests__/example.test.mjs`)).toEqual([shard]);
    expect(mainShards(`${root}/services/__tests__/nested/example.test.mjs`)).toEqual([shard]);
  });

  it('matches only the top-level domain, leaving integration and serial suites in place', () => {
    expect(mainShards('backend/modules/staffing/__tests__/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/modules/traitsExtra/__tests__/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/modules/auth/__tests__/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/modules/other/modules/users/__tests__/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/tests/integration/competition/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/modules/docs/__tests__/staff/example.test.mjs')).toEqual([3]);
  });

  it.each([
    ['modules/competition/__tests__/contests/integration/results.test.mjs', 8],
    ['modules/staff/tests/integration/__tests__/rota.test.mjs', 13],
    ['modules/other/backend/modules/users/__tests__/example.test.mjs', 2],
    ['modules/users/__tests__/tests/example.test.mjs', 1],
    ['modules/grooms/__tests__/models/example.test.mjs', 1],
    ['modules/staff/modules/docs/__tests__/example.test.mjs', 13],
    ['modules/competition/modules/horses/__tests__/AbcCoatColors.test.mjs', 8],
    ['modules/users/modules/auth/__tests__/loginTimingOracle.integration.test.mjs', 1],
    ['__tests__/backend/modules/users/__tests__/example.test.mjs', 3],
    ['tests/integration/competition/__tests__/example.test.mjs', 2],
    ['services/__tests__/example.test.mjs', 3],
  ])('keeps %s on shard %i when a nested path resembles another shard root', (file, shard) => {
    // Jest evaluates backend-relative paths. The doctrine check uses repository-relative paths.
    for (const path of [`backend/${file}`, file]) {
      expect(mainShards(path)).toEqual([shard]);
      expect(matrix.some(({ quiet }) => quiet && new RegExp(quiet, 'i').test(path))).toBe(false);
    }
  });
});
