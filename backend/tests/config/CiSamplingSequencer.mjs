import TestSequencer from '@jest/test-sequencer';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { readGameWideLockPragma } from '../../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const samplingSuite = /^modules\/horses\/__tests__\/[^/]*CoatColors\.test\.mjs$/i;

// Equoria-6w2ir: workers can overlap at a group boundary, so put the other
// module suites between exclusive game-wide work and long shared-lock draws.
export default class CiSamplingSequencer extends TestSequencer {
  sort(tests) {
    const exclusive = [];
    const modules = [];
    const sampling = [];
    for (const test of super.sort(tests)) {
      const relative = path.relative(test.context.config.rootDir, test.path).replaceAll('\\', '/');
      if (samplingSuite.test(relative)) {
        sampling.push(test);
      } else if (readGameWideLockPragma(readFileSync(test.path, 'utf8')).mode === 'exclusive') {
        exclusive.push(test);
      } else {
        modules.push(test);
      }
    }
    return [...exclusive, ...modules, ...sampling];
  }
}
