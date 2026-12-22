/**
 * A landing GitHub has proved, as recorded from this repository's REST API and
 * trimmed to the fields remote-verify.mjs reads (Equoria-0frao, Equoria-nflo6).
 * The tests change one thing in it at a time.
 */
import {
  alwaysTests,
  branchPrefix,
  jobName,
  planJobName,
  requiredSteps,
  workflowPath,
} from '../../../scripts/preflight/remote-selection.mjs';

export const sha = 'a'.repeat(40);
export const base = 'b'.repeat(40);
export const otherSha = 'c'.repeat(40);
const repository = { full_name: 'machsheltie/Equoria' };
export const horseTest = 'backend/modules/horses/__tests__/horseService.test.mjs';
export const pageTest = 'frontend/src/pages/StablePage.test.tsx';

export const codes = verdict => verdict.reasons.map(r => r.code);

const greenJob = (name, steps) => ({
  name,
  status: 'completed',
  conclusion: 'success',
  head_sha: sha,
  steps: ['Set up job', ...steps, 'Complete job'].map(step => ({
    name: step,
    conclusion: 'success',
  })),
});
export const partJob = (part, partCount) => greenJob(jobName(part, partCount), requiredSteps);
export const planJob = () => greenJob(planJobName, ['Plan the parts']);

/** A landing GitHub has proved; `change` edits one part of it. */
export function proved(change = () => {}) {
  const input = {
    sha,
    base,
    expectedBase: base,
    selection: {
      backend: [...alwaysTests, horseTest],
      frontend: [pageTest],
      changedTests: [horseTest, pageTest],
      definitionChanges: [],
      problems: [],
    },
    runs: {
      total_count: 1,
      workflow_runs: [
        {
          id: 50923461909,
          path: workflowPath,
          event: 'push',
          status: 'completed',
          conclusion: 'success',
          head_branch: `${branchPrefix}0frao`,
          head_sha: sha,
          run_attempt: 1,
          run_number: 7,
          repository,
          head_repository: repository,
        },
      ],
    },
    jobs: { total_count: 2, jobs: [partJob(1, 1), planJob()] },
    evidence: {
      schema: 2,
      part: 1,
      partCount: 1,
      repository: repository.full_name,
      runId: 50923461909,
      runAttempt: 1,
      sha,
      base,
      files: [...alwaysTests, horseTest, pageTest].map(file => ({
        file,
        passed: 3,
        failed: 0,
        notRun: 0,
      })),
    },
  };
  change(input, input.runs.workflow_runs[0]);
  // The decision takes one evidence file per part; a small commit has one part.
  input.evidence &&= [input.evidence];
  return input;
}
