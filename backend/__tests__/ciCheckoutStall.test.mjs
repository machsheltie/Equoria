import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

// Equoria-xbxge: a code download that stalls used to hold its job until the job
// limit cancelled it. With these two variables Git gives up on a transfer that
// stays under 500,000 bytes a second for 60 seconds, and actions/checkout then
// tries the fetch again (three attempts). They have to be set for the whole
// workflow: the checkout step is the first thing a job does.
const expected = { GIT_HTTP_LOW_SPEED_LIMIT: '500000', GIT_HTTP_LOW_SPEED_TIME: '60' };

const directory = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));
const workflows = readdirSync(directory)
  .filter(name => /\.ya?ml$/.test(name))
  .map(name => ({ name, document: yaml.load(readFileSync(path.join(directory, name), 'utf8')) }))
  .filter(({ document }) =>
    Object.values(document.jobs).some(job => job.steps?.some(step => step.uses?.startsWith('actions/checkout@'))),
  );

describe('a stalled code download ends early in every workflow that checks out', () => {
  it('finds the gates that download the code', () => {
    expect(workflows.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['test.yml', 'changed-tests.yml', 'doctrine-gate.yml']),
    );
  });

  it.each(workflows)('$name sets the low-speed limit for all its jobs and never overrides it', ({ document }) => {
    const settings = env =>
      Object.fromEntries(Object.entries(env ?? {}).filter(([key]) => /^GIT_HTTP_LOW_SPEED_/.test(key)));

    expect(settings(document.env)).toEqual(expected);
    for (const job of Object.values(document.jobs)) {
      for (const scope of [job, ...(job.steps ?? [])]) {
        expect(settings(scope.env)).toEqual({});
      }
    }
  });
});
