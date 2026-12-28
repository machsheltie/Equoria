#!/usr/bin/env node
// Doctrine: the `critical-jobs-ran` skip sentinel in .github/workflows/test.yml
// decides whether a `skipped` job is a defect or a legitimate exclusion by
// comparing against EXPECT_* env values that MIRROR each conditional job's own
// `if:` expression. Nothing in YAML ties a mirror to the condition it mirrors.
//
// Drift is not theoretical and it is not symmetric:
//   - A job's `if:` tightened while its mirror is not  -> the sentinel FALSE-
//     ALARMS. Safe, but it burns the credibility of the one job whose entire
//     value is that people believe it when it goes red (Equoria-axyem.7 I-1).
//   - A currently-unconditional critical job gains an `if:` with no mirror ->
//     same false alarm. This is the clause that catches `beta-readiness-gate`
//     if it ever grows the `if:` its old comment used to claim.
//   - A mirror made MORE restrictive than its job's `if:` -> a genuine skip is
//     excused. That is the unsafe direction, and it is exactly what the
//     verbatim-string comparison below forbids.
//
// The check asserts, for every critical job named in the sentinel's `needs:`:
//   1. it has a `check <job> "$R_*" <expectation>` line in the sentinel;
//   2. if the expectation is literal `true`, the job has NO job-level `if:`.
//      The two exceptions are `frontend-tests` and `security-gate`, which may
//      declare `if: always()`: each stands for its test shards and fails on their
//      result itself (Equoria-orvio, Equoria-z0zk2);
//   3. if the expectation is `"$EXPECT_FOO"`, the job HAS a job-level `if:`,
//      and EXPECT_FOO's value is exactly `${{ <that same expression> }}`.
//      The two exceptions are `e2e-tests` and `burn-in`, which must wrap it as
//      `always() && (<that same expression>)`: each stands for its browser test
//      shards and fails on their result itself (Equoria-obet7, Equoria-peyl9).
// And inversely, that every `check` line names a job in `needs:`.
//
// Optional argv[2]: alternate workflow path (RED-proof hook, mirroring
// check-gates-run-on-prs.mjs). Production callers pass no argument.
//
// Run: `node scripts/doctrine-checks/check-critical-jobs-mirrors.mjs`
// Auto-runs via `scripts/doctrine-checks/run-all.sh`.

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const WORKFLOW = process.argv[2] ? resolve(process.argv[2]) : '.github/workflows/test.yml';
const sentinelJob = 'critical-jobs-ran';
const resultAfterShardsJobs = ['frontend-tests', 'security-gate'];
const conditionalResultAfterShardsJobs = ['e2e-tests', 'burn-in'];

if (!existsSync(WORKFLOW)) {
  console.error(`[critical-jobs-mirrors] FAIL — workflow not found: ${WORKFLOW}`);
  console.error('  The skip sentinel lives in this file. A missing file is a failure,');
  console.error('  never a vacuous pass.');
  process.exit(1);
}

const lines = readFileSync(WORKFLOW, 'utf8').split(/\r?\n/);

// ── Pass 1: job-level `if:` per job, and the sentinel job's line range. ──────
// Job keys are two-space indented under `jobs:`; job-level keys are four-space
// indented. Step-level `if:` lives deeper (six spaces or more) and under
// `steps:`, so we stop collecting once `    steps:` is seen.
const jobKey = /^ {2}([a-z0-9_-]+):\s*$/;
const jobIfLine = /^ {4}if:\s*(.*?)\s*$/;

const jobIf = new Map(); // job key -> if expression string (job-level only)
const jobOrder = [];
let sentinelStart = -1;
let sentinelEnd = lines.length;

{
  let current = null;
  let inSteps = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const km = line.match(jobKey);
    if (km) {
      if (current === sentinelJob) sentinelEnd = i;
      current = km[1];
      jobOrder.push(current);
      inSteps = false;
      if (current === sentinelJob) sentinelStart = i;
      continue;
    }
    if (!current) continue;
    if (/^ {4}steps:\s*$/.test(line)) {
      inSteps = true;
      continue;
    }
    if (inSteps) continue;
    const im = line.match(jobIfLine);
    if (im && !jobIf.has(current)) jobIf.set(current, im[1]);
  }
}

if (sentinelStart === -1) {
  console.error(`[critical-jobs-mirrors] FAIL — job \`${sentinelJob}\` not found in ${WORKFLOW}.`);
  console.error('  Equoria-axyem.7 added it so that a skipped critical job is red, not grey.');
  console.error('  If it was renamed, update sentinelJob here; if it was deleted, restore it.');
  process.exit(1);
}

const sentinel = lines.slice(sentinelStart, sentinelEnd);

// ── Pass 2: the sentinel's `needs:` list, EXPECT_* env values, check lines. ──
const needs = [];
{
  let inNeeds = false;
  for (const line of sentinel) {
    if (/^ {4}needs:\s*$/.test(line)) {
      inNeeds = true;
      continue;
    }
    if (inNeeds) {
      const m = line.match(/^ {6}- ([a-z0-9_-]+)\s*$/);
      if (m) {
        needs.push(m[1]);
        continue;
      }
      inNeeds = false;
    }
  }
}

const expects = new Map(); // EXPECT_FOO -> raw value string
for (const line of sentinel) {
  const m = line.match(/^\s+(EXPECT_[A-Z0-9_]+):\s*(.*?)\s*$/);
  if (m) expects.set(m[1], m[2]);
}

// `check <job> "$R_FOO" true` | `check <job> "$R_FOO" "$EXPECT_FOO"`
const checks = new Map(); // job -> expectation token
for (const line of sentinel) {
  const m = line.match(/^\s+check\s+([a-z0-9_-]+)\s+"\$R_[A-Z0-9_]+"\s+(\S+)\s*$/);
  if (m) checks.set(m[1], m[2]);
}

// ── Assertions ──────────────────────────────────────────────────────────────
const failures = [];

if (needs.length === 0) {
  failures.push(`\`${sentinelJob}\` has no parsable \`needs:\` list. The sentinel guards nothing.`);
}

for (const job of needs) {
  if (!jobOrder.includes(job)) {
    // check-needs-references.mjs owns this class; named here for completeness.
    failures.push(`\`${sentinelJob}\` needs \`${job}\`, which is not a job in this workflow.`);
    continue;
  }

  const expectation = checks.get(job);
  if (!expectation) {
    failures.push(
      `\`${job}\` is in \`${sentinelJob}.needs\` but has no \`check ${job} ...\` line.\n` +
        `      It would be waited on and then never verified — a silent hole in the sentinel.`
    );
    continue;
  }

  const realIf = jobIf.get(job);

  if (expectation === 'true') {
    // `always()` (exactly that) excludes no run, but it also runs a job after a
    // failed dependency, so only a job that checks its dependency's result itself
    // may declare it (Equoria-orvio, Equoria-z0zk2).
    const allowedAlways = resultAfterShardsJobs.includes(job) && realIf === 'always()';
    if (realIf !== undefined && !allowedAlways) {
      failures.push(
        `\`${job}\` is checked as unconditional (\`true\`) but declares a job-level \`if:\`:\n` +
          `        if: ${realIf}\n` +
          `      On runs that condition excludes, the sentinel will FALSE-ALARM.\n` +
          `      Add an EXPECT_* mirror for it and pass that instead of \`true\`.`
      );
    }
    continue;
  }

  const varMatch = expectation.match(/^"\$(EXPECT_[A-Z0-9_]+)"$/);
  if (!varMatch) {
    failures.push(
      `\`${job}\` has an unrecognised expectation token \`${expectation}\`.\n` +
        `      Expected literal \`true\` or \`"$EXPECT_<NAME>"\`.`
    );
    continue;
  }

  const varName = varMatch[1];
  if (realIf === undefined) {
    failures.push(
      `\`${job}\` is checked against mirror \`${varName}\` but has NO job-level \`if:\`.\n` +
        `      The mirror can only be more restrictive than the job, which EXCUSES a\n` +
        `      genuine skip. Check it as \`true\` instead.`
    );
    continue;
  }

  const raw = expects.get(varName);
  if (raw === undefined) {
    failures.push(
      `\`${job}\` references mirror \`${varName}\`, which is not defined in the env block.`
    );
    continue;
  }

  const inner = raw.match(/^\$\{\{\s*(.*?)\s*\}\}$/);
  if (!inner) {
    failures.push(
      `Mirror \`${varName}\` is not a \`\${{ ... }}\` expression: ${raw}\n` +
        `      It cannot be compared to \`${job}\`'s \`if:\` and cannot be trusted.`
    );
    continue;
  }

  // Without always() a failed shard would skip this job, not fail it.
  const requiredIf = conditionalResultAfterShardsJobs.includes(job)
    ? `always() && (${inner[1]})`
    : inner[1];
  if (requiredIf !== realIf) {
    failures.push(
      `MIRROR DRIFT — \`${job}\`:\n` +
        `        job  if: ${realIf}\n` +
        `        required: ${requiredIf}\n` +
        `        ${varName}: ${inner[1]}\n` +
        `      The first two must be character-identical. A mirror narrower than its job's\n` +
        `      \`if:\` excuses a real skip; a mirror wider false-alarms.`
    );
  }
}

for (const job of checks.keys()) {
  if (!needs.includes(job)) {
    failures.push(
      `\`${sentinelJob}\` checks \`${job}\` but does not list it in \`needs:\`.\n` +
        `      \`needs.${job}.result\` would be undefined; under \`set -u\` the step dies.`
    );
  }
}

// ── Report ──────────────────────────────────────────────────────────────────
if (failures.length > 0) {
  console.error(`[critical-jobs-mirrors] FAIL — ${failures.length} violation(s) in ${WORKFLOW}:`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error('');
  console.error('  Doctrine: Equoria-axyem.7 / Equoria-gvslq. The skip sentinel is only');
  console.error('  believable while every EXPECT_* mirror is verbatim its job’s `if:`.');
  process.exit(1);
}

const conditional = [...checks.entries()].filter(([, e]) => e !== 'true').length;
console.log(
  `[critical-jobs-mirrors] OK — ${needs.length} critical job(s) guarded by \`${sentinelJob}\`; ` +
    `${conditional} mirror(s) match their job's \`if:\` verbatim; ` +
    `${needs.length - conditional} unconditional job(s) confirmed to exclude no run.`
);
