/**
 * Changed tests on GitHub in several parts (Equoria-nflo6): how the tests are
 * split, and that a landing needs every part. As in remoteChangedTests.test.mjs,
 * every blocking case changes one thing in a landing that is accepted.
 */
import { describe, expect, it } from '@jest/globals';
import { partToRun } from '../../scripts/preflight/remote-run.mjs';
import { alwaysTests, filesPerPart, jobName, splitIntoParts } from '../../scripts/preflight/remote-selection.mjs';
import { decideRemoteResult } from '../../scripts/preflight/remote-verify.mjs';
import { codes, otherSha, pageTest, partJob, planJob, proved } from './helpers/remoteLanding.mjs';

/** The same landing with so many test files that GitHub ran them in three parts. */
function provedInParts(change = () => {}) {
  const input = proved();
  const many = Array.from({ length: filesPerPart * 2 + 10 }, (_, n) => `backend/__tests__/many${n}.test.mjs`);
  input.selection = { ...input.selection, backend: [...alwaysTests, ...many].sort(), changedTests: many };
  const [whole] = input.evidence;
  const parts = splitIntoParts(input.selection);
  input.jobs = {
    total_count: parts.length + 1,
    jobs: [planJob(), ...parts.map((_, i) => partJob(i + 1, parts.length))],
  };
  input.evidence = parts.map(({ backend, frontend }, i) => ({
    ...whole,
    part: i + 1,
    partCount: parts.length,
    files: [...backend, ...frontend].map(file => ({ file, passed: 3, failed: 0, notRun: 0 })),
  }));
  change(input, input.runs.workflow_runs[0]);
  return input;
}

describe('decideRemoteResult for a run in several parts', () => {
  it('accepts a run in several parts when every part is green and together they ran every needed test once', () => {
    const input = provedInParts();
    expect(input.evidence).toHaveLength(3);
    expect(decideRemoteResult(input)).toMatchObject({ ok: true, waitable: false, reasons: [] });
  });

  const lastPart = i => i.jobs.jobs.at(-1);
  const blockedParts = [
    ['a part whose job is missing', i => (i.jobs = { total_count: 3, jobs: i.jobs.jobs.slice(0, -1) }), 'jobNotProved'],
    ['a failed part', i => (lastPart(i).conclusion = 'failure'), 'jobNotProved'],
    ['a cancelled part', i => (lastPart(i).conclusion = 'cancelled'), 'jobNotProved'],
    ['a skipped part', i => (lastPart(i).conclusion = 'skipped'), 'jobNotProved'],
    [
      'a part still running',
      i => Object.assign(lastPart(i), { status: 'in_progress', conclusion: null }),
      'jobNotProved',
    ],
    ['a part of another commit', i => (lastPart(i).head_sha = otherSha), 'jobNotProved'],
    ['the same part twice instead of the last', i => (lastPart(i).name = jobName(1, 3)), 'jobNotProved'],
    ['a job nobody planned', i => (i.jobs = { total_count: 5, jobs: [...i.jobs.jobs, partJob(4, 3)] }), 'jobNotProved'],
    ['a job list cut short', i => (i.jobs.total_count += 1), 'jobNotProved'],
    ['a plan job that did not pass', i => (i.jobs.jobs[0].conclusion = 'failure'), 'jobNotProved'],
    [
      'a skipped test step in one part',
      i => (lastPart(i).steps.find(s => s.name === 'Run changed tests').conclusion = 'skipped'),
      'stepNotProved',
    ],
    ['one part without evidence', i => i.evidence.pop(), 'evidenceMissing'],
    ['one unreadable evidence file', i => (i.evidence[2] = null), 'evidenceMissing'],
    ['evidence in the old one-part form', i => (i.evidence[2].schema = 1), 'evidenceMissing'],
    ['the evidence of one part twice', i => (i.evidence[2] = i.evidence[1]), 'evidenceWrongPart'],
    ['evidence of a split into another number of parts', i => (i.evidence[2].partCount = 4), 'evidenceWrongPart'],
    ['more evidence than parts', i => i.evidence.push(i.evidence[2]), 'evidenceWrongPart'],
    ['one part of another commit in the evidence', i => (i.evidence[2].sha = otherSha), 'evidenceWrongCommit'],
    ['one part of another run', i => (i.evidence[2].runId = 1), 'evidenceWrongRun'],
    [
      'one part of an earlier attempt',
      (i, run) => {
        run.run_attempt = 2;
        i.evidence[0].runAttempt = 2;
        i.evidence[1].runAttempt = 2;
      },
      'evidenceWrongRun',
    ],
    ['one part tested against an older master', i => (i.evidence[2].base = otherSha), 'staleBase'],
    ['one part that left out a test', i => i.evidence[2].files.pop(), 'testsNotProved'],
    ['one part with a skipped test', i => (i.evidence[2].files[0].notRun = 1), 'testsNotProved'],
    ['a test run in two parts', i => i.evidence[2].files.push(i.evidence[1].files[0]), 'testsNotAsPlanned'],
    ['a test listed twice in one part', i => i.evidence[2].files.push(i.evidence[2].files[0]), 'testsNotAsPlanned'],
    [
      'a green one-part run for a commit that needs three',
      i => {
        const all = i.evidence.flatMap(e => e.files);
        i.evidence = [{ ...i.evidence[0], partCount: 1, files: all }];
        i.jobs = { total_count: 2, jobs: [planJob(), partJob(1, 1)] };
      },
      'jobNotProved',
    ],
  ];

  it.each(blockedParts)('blocks %s', (_name, change, code) => {
    const verdict = decideRemoteResult(provedInParts(change));
    expect(verdict.ok).toBe(false);
    expect(codes(verdict)).toContain(code);
  });
});

describe('decideRemoteResult without a usable selection', () => {
  it.each([
    ['a selection with a problem', i => i.selection.problems.push('not rebased')],
    ['no selection', i => (i.selection = null)],
  ])('blocks on %s and says nothing about parts it cannot know', (_name, change) => {
    expect(codes(decideRemoteResult(provedInParts(change)))).toEqual(['selectionFailed']);
  });
});

describe('splitIntoParts', () => {
  const split = (backendCount, frontendCount = 0) => {
    const backend = Array.from({ length: backendCount }, (_, n) => `backend/__tests__/b${n}.test.mjs`);
    const frontend = Array.from({ length: frontendCount }, (_, n) => `frontend/src/f${n}.test.tsx`);
    return { all: [...backend, ...frontend].sort(), parts: splitIntoParts({ backend, frontend }) };
  };
  const filesOf = part => [...part.backend, ...part.frontend];

  it('keeps a small bead in one part, and starts a second only past the limit', () => {
    expect(split(1).parts).toHaveLength(1);
    expect(split(filesPerPart - 5, 5).parts).toHaveLength(1);
    expect(split(filesPerPart - 5, 6).parts).toHaveLength(2);
    expect(split(0).parts).toHaveLength(1);
  });

  it.each([
    [1, 0],
    [381, 0],
    [120, 37],
    [0, 101],
  ])('gives every one of %i backend and %i frontend files to exactly one part, evenly', (backend, frontend) => {
    const { all, parts } = split(backend, frontend);
    expect(parts.flatMap(filesOf).sort()).toEqual(all);
    const sizes = parts.map(part => filesOf(part).length);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(filesPerPart);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    expect(parts.every(part => part.backend.every(p => p.startsWith('backend/')))).toBe(true);
    expect(parts.every(part => part.frontend.every(p => p.startsWith('frontend/')))).toBe(true);
  });

  it('gives the same split whatever order the files are listed in', () => {
    const backend = Array.from({ length: 130 }, (_, n) => `backend/__tests__/b${n}.test.mjs`);
    expect(splitIntoParts({ backend: [...backend].reverse(), frontend: [] })).toEqual(
      splitIntoParts({ backend, frontend: [] }),
    );
  });

  // A breed has a slow coat test next to a quick database test, so dealing files
  // out by name would give every slow one to the same parts.
  it('shares out each kind of test, so no part gets most of the slow ones', () => {
    const backend = Array.from({ length: 200 }, (_, n) => `backend/modules/horses/__tests__/breed${n}`).flatMap(p => [
      `${p}.integration.test.mjs`,
      `${p}CoatColors.test.mjs`,
    ]);
    const slow = splitIntoParts({ backend, frontend: [] }).map(
      part => part.backend.filter(p => p.endsWith('CoatColors.test.mjs')).length,
    );
    expect(slow).toHaveLength(8);
    expect(Math.max(...slow) - Math.min(...slow)).toBeLessThanOrEqual(1);
  });
});

describe('the GitHub runner', () => {
  it('runs only a part that fits the split of this commit', () => {
    const selection = {
      backend: Array.from({ length: filesPerPart + 1 }, (_, n) => `backend/__tests__/b${n}.test.mjs`),
      frontend: [pageTest],
    };
    const parts = splitIntoParts(selection);
    expect(parts).toHaveLength(2);
    const pick = (part, partCount) => partToRun(selection, { TEST_PART: part, TEST_PART_COUNT: partCount });
    expect([pick('1', '2'), pick('2', '2')]).toEqual([
      { part: 1, partCount: 2, ...parts[0] },
      { part: 2, partCount: 2, ...parts[1] },
    ]);
    for (const [part, partCount] of [
      ['1', '1'],
      ['3', '2'],
      ['0', '2'],
      ['1', '3'],
      ['', '2'],
      ['1x', '2'],
      ['1', ''],
      [undefined, undefined],
    ]) {
      expect(() => pick(part, partCount)).toThrow(/this commit needs parts 1 to 2/);
    }
  });
});
