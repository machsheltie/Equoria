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
    ['staff', 4],
    ['grooms', 5],
    ['users', 5],
    ['competition', 6],
  ])('assigns direct and nested %s suites to shard %i alone', (domain, shard) => {
    const root = `backend/modules/${domain}`;
    expect(mainShards(`${root}/__tests__/example.test.mjs`)).toEqual([shard]);
    expect(mainShards(`${root}/services/__tests__/nested/example.test.mjs`)).toEqual([shard]);
  });

  it('matches only the top-level domain, leaving integration and serial suites in place', () => {
    expect(mainShards('backend/modules/staffing/__tests__/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/modules/other/modules/users/__tests__/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/tests/integration/competition/example.test.mjs')).toEqual([2]);
    expect(mainShards('backend/modules/docs/__tests__/staff/example.test.mjs')).toEqual([3]);
  });
});
