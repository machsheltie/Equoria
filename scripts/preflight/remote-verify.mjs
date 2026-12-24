#!/usr/bin/env node
/**
 * Decides whether GitHub has proved a commit's changed tests (Equoria-0frao).
 *
 *   node scripts/preflight/remote-verify.mjs [--sha <40-hex>] [--wait-minutes <n>]
 *                                            [--newer-than <run number>]
 *
 * --newer-than ignores runs up to that number, so a landing that has just asked
 * for a new run does not judge the old one before the new one is listed.
 *
 * Run it from the worktree whose HEAD is the commit. .husky/pre-push reaches
 * the same decision through acceptRemoteResult() unless EQUORIA_CHANGED_TESTS=local.
 *
 * It passes only when the newest changed-tests.yml run for exactly this commit
 * is a completed, successful push run in this repository, the test step of each
 * of its parts really ran, and their evidence shows that every test this commit
 * needs (selected and split again here, against the master tip GitHub reports
 * now) passed in the one part it belongs to. Everything else
 * blocks, including any error while asking; with --wait-minutes a passing
 * network or GitHub error is asked again until then. A green run alone is not
 * proof:
 * see "Changed tests on GitHub before landing" in docs/devops-cicd.md.
 *
 * NOT covered: evidence is written by the run itself, so a commit written to
 * deceive could forge it, exactly as it could fool the local run. Only accounts
 * with write access can start a run.
 *
 * Exit: 0 proved · 1 blocked · 2 bad invocation.
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePushRefs, unreadablePushLines } from './candidate-state.mjs';
import { withoutGitEnv } from './changed-checks.mjs';
import {
  artifactName,
  branchPrefix,
  evidenceFileName,
  evidenceSchema,
  jobName,
  planJobName,
  remoteRepo,
  repoRoot,
  requiredSteps,
  selectForCommit,
  splitIntoParts,
  workflowPath,
} from './remote-selection.mjs';

const shaRe = /^[0-9a-f]{40}$/;
const masterRef = 'refs/heads/master';
// Git sends an all-zero local id for a ref it is about to delete.
const isDeletion = ({ localSha }) => /^0+$/.test(localSha);
const isBranch = ({ remoteRef }) => remoteRef.startsWith('refs/heads/');
const pollMs = 30 * 1000;
const ghTimeoutMs = 60 * 1000;
const maxEvidenceBytes = 5 * 1024 * 1024;
// Reasons that time alone can clear.
const waitable = new Set(['runMissing', 'runNotFinished', 'githubUnreachable']);
// Errors from gh that asking again cannot clear: no access, nothing there, no gh.
const permanentErrorRe = /HTTP 40[14]\b|no (?:valid )?artifacts? |gh auth login|ENOENT/;
const overCapShown = 5;
// Ordinary branch names. Anything else is refused as unclear.
const branchRe = /^refs\/heads\/[\w.+@#-]+(?:\/[\w.+@#-]+)*$/;
// Names easily mistaken for master or for a request: Master, origin/master,
// refs/heads/refs/heads/master, HEAD, remotecheck/x.
const lookalikeRe = /\/(?:master|head)$|^refs\/heads\/remotecheck\//i;
// Printed by the hook, so the way on is never a bypass.
const askHint = `to have GitHub test this commit: git push origin HEAD:refs/heads/${branchPrefix}<name>`;
const landHint = `${askHint}, wait with node scripts/preflight/remote-verify.mjs --wait-minutes 110, then push again`;
const laptopHint = 'to run the changed tests on this laptop instead: EQUORIA_CHANGED_TESTS=local';

/** The newest changed-tests run for exactly `sha`, or the reason there is none. */
export function chooseRun(runsResponse, sha, newerThan = 0) {
  const listed = runsResponse?.workflow_runs;
  if (!Array.isArray(listed) || !Number.isInteger(runsResponse.total_count)) {
    return { run: null, reason: ['runsUnreadable', 'GitHub returned no readable list of runs'] };
  }
  if (runsResponse.total_count > listed.length) {
    return { run: null, reason: ['runsUnreadable', 'GitHub returned only part of the runs'] };
  }
  const runs = listed.filter(
    (r) =>
      r.path === workflowPath &&
      r.head_sha === sha &&
      r.run_number > newerThan &&
      r.event === 'push' &&
      String(r.head_branch).startsWith(branchPrefix) &&
      r.repository?.full_name === remoteRepo &&
      r.head_repository?.full_name === remoteRepo
  );
  if (runs.length === 0) {
    return {
      run: null,
      reason: ['runMissing', `no ${workflowPath} run exists for exactly ${sha.slice(0, 9)}`],
    };
  }
  return { run: runs.reduce((a, b) => (b.run_number > a.run_number ? b : a)), reason: null };
}

function jobReasons(jobsResponse, sha, partCount) {
  const jobs = Array.isArray(jobsResponse?.jobs) ? jobsResponse.jobs : [];
  const partNames = Array.from({ length: partCount }, (_, i) => jobName(i + 1, partCount));
  const wanted = [planJobName, ...partNames];
  if (jobs.length !== wanted.length || jobsResponse.total_count !== wanted.length) {
    return [
      [
        'jobNotProved',
        `the run does not have exactly the ${wanted.length} jobs this commit needs (${partCount} part(s) and the plan)`,
      ],
    ];
  }
  return wanted.flatMap((name) => {
    // The number of jobs is right, so a repeated one means another is missing.
    const job = jobs.find((j) => j.name === name);
    if (!job) {
      return [['jobNotProved', `job "${name}" is missing`]];
    }
    if (job.status !== 'completed' || job.conclusion !== 'success' || job.head_sha !== sha) {
      return [['jobNotProved', `job "${name}" is ${job.conclusion ?? job.status}`]];
    }
    return (name === planJobName ? [] : requiredSteps)
      .map((step) => [step, (job.steps ?? []).filter((s) => s.name === step)])
      .filter(([, steps]) => steps.length !== 1 || steps[0].conclusion !== 'success')
      .map(([step, steps]) => [
        'stepNotProved',
        `step "${step}" of "${name}" is ${steps.length === 1 ? steps[0].conclusion : 'missing or repeated'}`,
      ]);
  });
}

const hasPassed = (row) =>
  Number.isInteger(row?.passed) && row.passed > 0 && row.failed === 0 && row.notRun === 0;

/** What is wrong with one part's evidence. `planned` lists the files that part had to run. */
function partReasons({ evidence, part, partCount, planned, run, sha, base }) {
  if (!evidence || evidence.schema !== evidenceSchema || !Array.isArray(evidence.files)) {
    return [['evidenceMissing', 'no readable evidence of which tests ran']];
  }
  const reasons = [];
  if (evidence.sha !== sha) {
    reasons.push(['evidenceWrongCommit', `the evidence is for commit ${evidence.sha}`]);
  }
  if (
    evidence.repository !== remoteRepo ||
    evidence.runId !== run.id ||
    evidence.runAttempt !== run.run_attempt
  ) {
    reasons.push(['evidenceWrongRun', 'the evidence belongs to another run or attempt']);
  }
  if (evidence.part !== part || evidence.partCount !== partCount) {
    reasons.push([
      'evidenceWrongPart',
      `the evidence is for part ${evidence.part} of ${evidence.partCount}`,
    ]);
  }
  if (evidence.base !== base) {
    reasons.push([
      'staleBase',
      `tests ran against master ${String(evidence.base).slice(0, 9)}, but master is now ${base.slice(0, 9)}`,
    ]);
  }
  const rows = new Map(evidence.files.map((row) => [row?.file, row]));
  const missing = planned.filter((file) => !hasPassed(rows.get(file)));
  if (missing.length > 0) {
    reasons.push([
      'testsNotProved',
      `${missing.length} required test file(s) have no passing result: ${missing.slice(0, 5).join(', ')}`,
    ]);
  }
  // With every planned file present, any other row is a repeat or another part's
  // file. The parts share no file, so this is what makes "exactly once" true.
  if (missing.length === 0 && evidence.files.length !== planned.length) {
    reasons.push([
      'testsNotAsPlanned',
      `the evidence lists ${evidence.files.length} test file(s), but this part has ${planned.length}`,
    ]);
  }
  return reasons;
}

function evidenceReasons({ evidence, run, sha, base, parts }) {
  if (!Array.isArray(evidence)) {
    return [['evidenceMissing', 'the run left no readable evidence of which tests it ran']];
  }
  const reasons = parts.flatMap(({ backend, frontend }, i) =>
    partReasons({
      evidence: evidence[i],
      part: i + 1,
      partCount: parts.length,
      planned: [...backend, ...frontend],
      run,
      sha,
      base,
    }).map(([code, message]) => [
      code,
      parts.length === 1 ? message : `part ${i + 1} of ${parts.length}: ${message}`,
    ])
  );
  if (evidence.length > parts.length) {
    reasons.push([
      'evidenceWrongPart',
      `there are ${evidence.length} evidence files for ${parts.length} part(s)`,
    ]);
  }
  return reasons;
}

function uncoveredNotes(selection) {
  const { notCovered = [], overCap = [] } = selection ?? {};
  const notes = [];
  if (notCovered.length > 0) {
    notes.push(`changed test file(s) this check never runs: ${notCovered.join(', ')}`);
  }
  if (overCap.length > 0) {
    const more = overCap.length > overCapShown ? ', ...' : '';
    notes.push(
      `${overCap.length} related test file(s) over the cap: ${overCap.slice(0, overCapShown).join(', ')}${more}`
    );
  }
  return notes;
}

/**
 * The whole decision, pure. Raw GitHub responses in, verdict out.
 *
 * @param {object} input
 * @param {string} input.sha                commit to land
 * @param {string|null} input.base          master tip GitHub reports now
 * @param {string|null} [input.expectedBase] master tip git reported to the hook
 * @param {object|null} input.selection     selectForCommit() result for sha and base
 * @param {object|null} input.runs          GET actions/runs?head_sha=
 * @param {object|null} input.jobs          GET actions/runs/<id>/jobs
 * @param {object[]|null} input.evidence    parsed evidence.json of each part of that run attempt, in order
 * @param {string[]} [input.errors]         anything that went wrong while asking
 * @param {number} [input.newerThan]        ignore runs up to this run number
 * @returns {{ ok: boolean, waitable: boolean, reasons: {code: string, message: string}[], notes: string[], run: object|null }}
 *   notes name tests this verdict does not cover.
 */
export function decideRemoteResult({
  sha,
  base,
  expectedBase = null,
  selection,
  runs,
  jobs,
  evidence,
  errors = [],
  newerThan = 0,
}) {
  const reasons = errors.map((message) => ['githubUnreachable', message]);
  let run = null;
  if (!shaRe.test(String(sha))) {
    reasons.push(['badCommit', `"${sha}" is not a full commit SHA`]);
  } else if (!shaRe.test(String(base))) {
    reasons.push(['masterUnknown', 'GitHub did not say where master is']);
  } else {
    if (expectedBase !== null && expectedBase !== base) {
      reasons.push(['staleBase', 'master moved: fetch, rebase and test again']);
    }
    if (!selection) {
      reasons.push(['selectionFailed', 'could not work out which tests this commit needs']);
    } else {
      for (const problem of selection.problems) {
        reasons.push(['selectionFailed', problem]);
      }
      if (selection.definitionChanges.length > 0) {
        reasons.push([
          'checkDefinitionChanged',
          `this commit changes the check itself (${selection.definitionChanges.join(', ')}); land it with local tests`,
        ]);
      }
      if (
        selection.problems.length === 0 &&
        selection.backend.length + selection.frontend.length === 0
      ) {
        reasons.push(['noTestsSelected', 'no tests were selected, so a green run proves nothing']);
      }
    }
    const chosen = chooseRun(runs, sha, newerThan);
    run = chosen.run;
    if (!run) {
      // An unreachable GitHub is already reported; do not also call the run missing.
      if (runs || errors.length === 0) {
        reasons.push(chosen.reason);
      }
    } else if (run.status !== 'completed') {
      reasons.push(['runNotFinished', `the run is ${run.status}`]);
    } else if (run.conclusion !== 'success') {
      reasons.push(['runNotSuccessful', `the run ended "${run.conclusion}"`]);
    } else if (selection && selection.problems.length === 0) {
      // Without a usable selection (already a reason above) there is no split to
      // compare the run with.
      const parts = splitIntoParts(selection);
      reasons.push(...jobReasons(jobs, sha, parts.length));
      reasons.push(...evidenceReasons({ evidence, run, sha, base, parts }));
    }
  }
  const blocking = reasons.map(([code, message]) => ({ code, message }));
  // After an error, an answer that was never received says nothing by itself.
  const unanswered = new Set(
    errors.length === 0
      ? []
      : [
          base === null && 'masterUnknown',
          jobs === null && 'jobNotProved',
          evidence === null && 'evidenceMissing',
        ]
  );
  const mayClear = ({ code }) => waitable.has(code) || unanswered.has(code);
  return {
    ok: blocking.length === 0,
    // Waiting helps only when nothing but time is missing. A changed check
    // definition never clears, but a trial of it still wants the run's result.
    waitable:
      blocking.some(mayClear) &&
      blocking.every((r) => mayClear(r) || r.code === 'checkDefinitionChanged') &&
      !errors.some((message) => permanentErrorRe.test(message)),
    reasons: blocking,
    notes: uncoveredNotes(selection),
    run,
  };
}

function gh(args) {
  const out = spawnSync('gh', args, {
    encoding: 'utf8',
    env: withoutGitEnv(),
    timeout: ghTimeoutMs,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (out.error || out.status !== 0) {
    const why = out.error?.message ?? String(out.stderr).trim().split('\n')[0];
    throw new Error(`gh ${args[0]} failed: ${why || `exit ${out.status}`}`);
  }
  return out.stdout;
}

// The host and repository are fixed: GH_HOST, GH_REPO or a changed git remote
// must not be able to point this at somebody else's green run.
const ghApi = (route) =>
  JSON.parse(gh(['api', '--hostname', 'github.com', `repos/${remoteRepo}/${route}`]));

function downloadEvidence(run, part) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'equoriaRemoteEvidence-'));
  try {
    gh([
      'run',
      'download',
      String(run.id),
      '--repo',
      `github.com/${remoteRepo}`,
      '--name',
      artifactName(run.run_attempt, part),
      '--dir',
      dir,
    ]);
    const file = path.join(dir, evidenceFileName);
    if (statSync(file).size > maxEvidenceBytes) {
      throw new Error('the evidence file is implausibly large');
    }
    return JSON.parse(readFileSync(file, 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Asks GitHub once and decides. Any error becomes a blocking reason. */
export async function verifyRemote({ sha, expectedBase = null, newerThan = 0 }) {
  const asked = { base: null, selection: null, runs: null, jobs: null, evidence: null };
  const errors = [];
  try {
    asked.base = ghApi('git/ref/heads/master')?.object?.sha ?? null;
    if (shaRe.test(String(asked.base))) {
      asked.selection = await selectForCommit({ sha, base: asked.base });
    }
    asked.runs = ghApi(`actions/runs?head_sha=${sha}&per_page=100`);
    const { run } = chooseRun(asked.runs, sha, newerThan);
    if (run?.status === 'completed' && run.conclusion === 'success') {
      asked.jobs = ghApi(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
      if (asked.selection) {
        // Kept only when complete: after an error, some parts say nothing.
        asked.evidence = splitIntoParts(asked.selection).map((_, i) =>
          downloadEvidence(run, i + 1)
        );
      }
    }
  } catch (error) {
    errors.push(error.message);
  }
  return decideRemoteResult({ sha, expectedBase, ...asked, errors, newerThan });
}

function report(verdict, sha, log) {
  if (verdict.run) {
    log(`run ${verdict.run.html_url ?? verdict.run.id} (attempt ${verdict.run.run_attempt})`);
  }
  for (const note of verdict.notes ?? []) {
    log(`NOT RUN, left to the full gate on master: ${note}`);
  }
  for (const { code, message } of verdict.reasons) {
    log(`BLOCKED (${code}): ${message}`);
  }
  if (verdict.ok) {
    log(`ok: GitHub ran and passed every required test for ${sha}`);
  }
  return verdict.ok;
}

/**
 * Why git may not send these refs, whatever the tests say, or null. The hook asks
 * this in both modes (Equoria-k3h3j): a push sends exactly one plainly named
 * branch, or only deletes branches, and master is never deleted.
 */
export function pushedRefsProblem(refsText) {
  const unreadable = unreadablePushLines(refsText);
  if (unreadable.length > 0) {
    return `cannot read what is being pushed: "${unreadable[0]}"`;
  }
  const refs = parsePushRefs(refsText);
  if (refs.length === 0) {
    // Git also leaves out a branch it is about to reject as non-fast-forward.
    return (
      'nothing to push. Either the remote already has this commit, or its branch has commits yours does not (git fetch, then rebase). ' +
      `To have GitHub test a commit it already has, push it to a new ${branchPrefix}<name> branch`
    );
  }
  if (refs.every(isDeletion)) {
    const master = refs.find((ref) => ref.remoteRef.toLowerCase() === masterRef);
    if (master) {
      return `${master.remoteRef} may not be deleted`;
    }
    const other = refs.find((ref) => !isBranch(ref));
    return other ? `${other.remoteRef} is not a branch; only branches are deleted` : null;
  }
  if (refs.length > 1) {
    return `push one branch at a time (got ${refs.length} refs)`;
  }
  const [{ remoteRef }] = refs;
  if (!isBranch(refs[0])) {
    return `${remoteRef} is not a branch; only branches are pushed`;
  }
  const plain = remoteRef === masterRef || remoteRef.startsWith(`refs/heads/${branchPrefix}`);
  if (!plain && (!branchRe.test(remoteRef) || lookalikeRe.test(remoteRef))) {
    return `${remoteRef} is not a clear branch name; use one like refs/heads/bead/<id>`;
  }
  return null;
}

/**
 * The pre-push hook's question, unless local tests were asked for. True when the
 * push only deletes branches other than master, or updates exactly one branch that is
 *   - remoteCheck/**, which only asks GitHub for a run,
 *   - master, and GitHub has proved exactly this commit, or
 *   - any other plainly named branch: only master is deployed, so it goes
 *     through with a line saying its tests were not run (Equoria-k3h3j).
 * pushedRefsProblem() refuses the rest.
 */
export async function acceptRemoteResult({ refsText, log, verify = verifyRemote }) {
  const problem = pushedRefsProblem(refsText);
  if (problem) {
    log(`REFUSED: ${problem}`);
    return false;
  }
  const refs = parsePushRefs(refsText);
  if (refs.every(isDeletion)) {
    return true;
  }
  const [{ localSha, remoteRef, remoteSha }] = refs;
  if (remoteRef.startsWith(`refs/heads/${branchPrefix}`)) {
    log(`${remoteRef}: this push asks GitHub to run the changed tests; none run here`);
    return true;
  }
  if (remoteRef !== masterRef) {
    log(`NOT TESTED: ${remoteRef} is pushed without its changed tests having been run`);
    log(askHint);
    log(laptopHint);
    return true;
  }
  const verdict = await verify({ sha: localSha, expectedBase: remoteSha });
  const accepted = report(verdict, localSha, log);
  if (!accepted) {
    // GitHub can never prove a commit that changes the check itself.
    if (!verdict.reasons.some((r) => r.code === 'checkDefinitionChanged')) {
      log(landHint);
    }
    log(laptopHint);
  }
  return accepted;
}

function parseArgs(argv) {
  const options = { sha: null, waitMinutes: 0, newerThan: 0 };
  for (let i = 0; i < argv.length; i += 2) {
    const value = argv[i + 1];
    if (argv[i] === '--sha' && shaRe.test(String(value))) {
      options.sha = value;
    } else if (argv[i] === '--wait-minutes' && /^\d{1,3}$/.test(String(value))) {
      options.waitMinutes = Number(value);
    } else if (argv[i] === '--newer-than' && /^\d{1,9}$/.test(String(value))) {
      options.newerThan = Number(value);
    } else {
      return null;
    }
  }
  return options;
}

/**
 * Asks until the answer is final or `waitMs` is over, and returns the last
 * verdict. It never turns a blocked verdict into a pass.
 */
export async function waitForVerdict({
  ask,
  waitMs,
  log,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const deadline = now() + waitMs;
  let lastSeen = '';
  for (;;) {
    const verdict = await ask();
    if (verdict.ok || !verdict.waitable || now() >= deadline) {
      return verdict;
    }
    const seen = verdict.reasons.map((r) => r.message).join('; ');
    if (seen !== lastSeen) {
      log(`waiting: ${seen}`);
      lastSeen = seen;
    }
    await sleep(pollMs);
  }
}

async function main() {
  const log = (msg) => console.error(`[remote-verify] ${msg}`);
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.error(
      'usage: remote-verify.mjs [--sha <full commit SHA>] [--wait-minutes <n>] [--newer-than <n>]'
    );
    return 2;
  }
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  const headSha = String(head.stdout).trim();
  const sha = options.sha ?? headSha;
  if (head.status !== 0 || sha !== headSha) {
    log(
      `BLOCKED: run this from the worktree of ${sha}; this checkout is at ${headSha || 'unknown'}`
    );
    return 1;
  }
  const verdict = await waitForVerdict({
    ask: () => verifyRemote({ sha, newerThan: options.newerThan }),
    waitMs: options.waitMinutes * 60 * 1000,
    log,
  });
  return report(verdict, sha, log) ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`[remote-verify] FATAL: ${error.stack || error.message}`);
      process.exit(1);
    }
  );
}
