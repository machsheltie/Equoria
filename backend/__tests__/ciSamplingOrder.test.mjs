import { expect, it } from '@jest/globals';
import TestSequencer from '@jest/test-sequencer';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import CiSamplingSequencer from '../tests/config/CiSamplingSequencer.mjs';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const workflow = yaml.load(readFileSync(path.join(rootDir, '../.github/workflows/test.yml'), 'utf8'));
const job = workflow.jobs['backend-tests'];
const step = job.steps.find(candidate => candidate.env?.SHARD_PATTERN);

it('opts only the mixed module and sampling jobs into the CI sequencer', () => {
  expect(step.env.SAMPLING_LAST).toBe(
    '${{ matrix.shard == 4 || matrix.shard == 5 || matrix.shard == 6 || matrix.shard == 7 || matrix.shard == 8 }}',
  );
  expect(step.run).toMatch(
    /if \[ "\$SAMPLING_LAST" = "true" \]; then\s+jest_args\+=\(--testSequencer=\.\/tests\/config\/CiSamplingSequencer\.mjs\)/,
  );
});

it('queues exclusive staff suites, other modules and sampling in that order, retaining Jest order within each', () => {
  const context = { config: { rootDir, cache: false }, hasteFS: { getSize: file => statSync(file).size } };
  const suite = (domain, name) => ({ context, path: path.join(rootDir, 'modules', domain, '__tests__', name) });
  const exclusive = [
    suite('staff', 'staffLoginSightingRetention.integration.test.mjs'),
    suite('staff', 'staffTimeBackWeeklyRewardOwed.integration.test.mjs'),
  ];
  const shared = [suite('staff', 'staffSchema.integration.test.mjs'), suite('staff', 'forumWordMatching.test.mjs')];
  const sampling = [
    suite('horses', 'belgianRidingPonyCoatColors.test.mjs'),
    suite('horses', 'australianPonyCoatColors.test.mjs'),
  ];
  const files = [...sampling, ...shared, ...exclusive];
  const stock = new TestSequencer().sort([...files]);
  const expected = [exclusive, shared, sampling].flatMap(group => stock.filter(file => group.includes(file)));
  expect(new CiSamplingSequencer().sort(files)).toEqual(expected);
});
