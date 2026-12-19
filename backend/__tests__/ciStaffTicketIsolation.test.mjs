import { expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';

const workflow = yaml.load(readFileSync(new URL('../../.github/workflows/test.yml', import.meta.url), 'utf8'));
const matrix = workflow.jobs['backend-tests'].strategy.matrix.include;
const observer = 'staffTicketTargetsAuthz.integration.test.mjs';

it.each([
  [`__tests__/${observer}`, 3],
  ['__tests__/staffTicketRecipientsAuthz.integration.test.mjs', 13],
  ['__tests__/staffTicketsAuthz.integration.test.mjs', 13],
  ['__tests__/staffTicketEmailOutbox.integration.test.mjs', 13],
  [`services/__tests__/${observer}`, 13],
  [`__tests__/nested/${observer}`, 13],
  ['__tests__/staffTicketTargetsAuthz.test.mjs', 13],
])('isolates the staff notification count from ticket filings — %s runs only on shard %i', (file, expected) => {
  for (const root of ['modules/staff/', 'backend/modules/staff/']) {
    const path = root + file;
    const selected = matrix.filter(({ pattern }) => new RegExp(pattern, 'i').test(path));
    expect(selected.map(({ shard }) => shard)).toEqual([expected]);
    if (expected === 3) {
      expect(selected[0].serial).toBe(true);
    }
    expect(matrix.some(({ quiet }) => quiet && new RegExp(quiet, 'i').test(path))).toBe(false);
  }
});
