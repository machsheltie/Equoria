#!/usr/bin/env node
// Principle 6 commit-message scan for .github/workflows/detect-principle6-violations.yml
// (Equoria-qmrpi, from the Equoria-u16l2 triage of issues #148-155).
//
// The workflow used to grep the last 10 commit messages on every push with
// `self.*auth|agent.*decid|...`. That had two faults:
//   1. One matching commit was re-reported on each of the next ~10 pushes
//      (eight identical issues for 1b3cf5169).
//   2. `self.*auth` matched the code identifier `requireSelfAccess` followed
//      by the URL `/auth/profile`.
//
// This script scans only the commits new in the push (`before..after`),
// names each violating commit by SHA, and matches whole authority-claim
// phrases after code identifiers, inline code and paths/URLs are blanked out.
// The workflow reads the JSON it writes and skips any SHA that already has an
// open `principle-6-violation` issue (`violationsToReport`).
//
// It only reads git; it never writes to the repository. It is alert-only.
//
// Run: node scripts/check-principle6-commits.mjs --before <sha> --after <sha> --out <file>

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// Whole phrases that claim authority an agent does not hold. Gaps stay inside
// one sentence so words from unrelated clauses cannot pair up.
const authorityClaimPatterns = [
  // "self-authorized", "self authorization", "self-approved"
  /\bself[- ]?(?:authori[sz](?:e|ed|es|ing|ation)|approv(?:e|ed|es|ing|al))\b/i,
  // "agent decided", "agent's decision", "agent approved", "agent-authorized"
  /\bagents?(?:'s)?[- ](?:(?:has|had|have)\s+)?(?:decided|decision|approved|approval|authori[sz]ed|authori[sz]ation)\b/i,
  // "approved by the agent", "closed by agent"
  /\b(?:approved|authori[sz]ed|decided|closed)\s+by\s+(?:the\s+|an\s+)?agents?\b/i,
  // "closed without user approval", "closed ... without the owner's sign-off"
  /\bclosed\b[^.!?\n]{0,60}?\bwithout\s+(?:the\s+)?(?:user|owner|stacey)(?:'s)?\s+(?:approval|sign[- ]?off|consent|authori[sz]ation|confirmation|ruling)\b/i,
  // "closed without asking the user"
  /\bclosed\b[^.!?\n]{0,60}?\bwithout\s+(?:asking|consulting|checking\s+with)\s+(?:the\s+)?(?:user|owner|stacey)\b/i,
];

/**
 * Blanks the parts of a line that are code rather than prose: `inline code`,
 * any token holding a slash (paths, URLs, routes), camelCase/PascalCase
 * identifiers and snake_case identifiers.
 */
export function proseOnly(line) {
  return line
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\S*\/\S*/g, ' ')
    .replace(/\b\w*[a-z]\w*[A-Z]\w*\b/g, ' ')
    .replace(/\b\w+_\w+\b/g, ' ');
}

/** The lines of a commit message that carry authority-claim language. */
export function authorityClaimLines(message) {
  return String(message ?? '')
    .split(/\r?\n/)
    .filter((line) => {
      const prose = proseOnly(line);
      return authorityClaimPatterns.some((pattern) => pattern.test(prose));
    })
    .map((line) => line.trim());
}

const shaPattern = /^[0-9a-f]{40}$/i;
const zeroShaPattern = /^0{40}$/;

// GIT_* variables are dropped so a caller's GIT_DIR (a git hook, for example)
// can never point the scan at a repository other than `cwd`.
function git(cwd, args) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key))
  );
  const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  return { ok: result.status === 0, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function commitExists(cwd, sha) {
  return git(cwd, ['cat-file', '-e', `${sha}^{commit}`]).ok;
}

/**
 * The commits new in a push, newest first.
 * - before missing or all zeros (new ref, or a manual dispatch): the head commit only.
 * - before not in the clone (a forced push rewrote history past the fetch
 *   depth): fetch it once; if it still is not there, the head commit only.
 * - otherwise `before..after`, which for a forced push is exactly the commits
 *   reachable from the new head and not from the old one.
 */
export function resolveNewCommits({ before, after, cwd = process.cwd() }) {
  const head = shaPattern.test(after ?? '') ? after : git(cwd, ['rev-parse', 'HEAD']).stdout.trim();
  if (!shaPattern.test(head)) {
    throw new Error(`cannot resolve the pushed head commit (after=${after})`);
  }
  if (!shaPattern.test(before ?? '') || zeroShaPattern.test(before)) {
    return { shas: [head], reason: 'noBefore' };
  }
  if (!commitExists(cwd, before)) {
    git(cwd, ['fetch', '--no-tags', '--quiet', '--depth=50', 'origin', before]);
    if (!commitExists(cwd, before)) {
      return { shas: [head], reason: 'beforeUnavailable' };
    }
  }
  const range = git(cwd, ['rev-list', `${before}..${head}`]);
  if (!range.ok) {
    throw new Error(`git rev-list ${before}..${head} failed: ${range.stderr.trim()}`);
  }
  return { shas: range.stdout.split('\n').filter(Boolean), reason: 'range' };
}

/** Violations among the commits new in the push: one entry per commit. */
export function scanCommits({ before, after, cwd = process.cwd() }) {
  const { shas, reason } = resolveNewCommits({ before, after, cwd });
  const violations = [];
  for (const sha of shas) {
    const shown = git(cwd, ['show', '-s', '--format=%s%x00%B', sha]);
    if (!shown.ok) {
      throw new Error(`git show ${sha} failed: ${shown.stderr.trim()}`);
    }
    const [subject, message] = shown.stdout.split('\0');
    const lines = authorityClaimLines(message);
    if (lines.length > 0) {
      violations.push({ sha, subject: subject.trim(), lines });
    }
  }
  return { scanned: shas.length, reason, violations };
}

/** The issue title and body for one violating commit. The full SHA is in both. */
export function issueForViolation({ sha, subject, lines }) {
  const quoted = lines.map((line) => `> ${line}`).join('\n');
  return {
    title: `[AUTO] Principle 6: commit ${sha.slice(0, 9)} has agent authorization language`,
    body: `## Principle 6 check: commit ${sha}

**Commit:** ${sha}
**Subject:** ${subject}

**Matched lines:**
${quoted}

**What is Principle 6?**
User authority over agent initiative. Agents (including AI) may NOT:
- Close or mark stories as done without explicit user approval
- Make user-level decisions on their own authority
- Authorize their own work or changes to governance state

**What to do:**
1. Review the commit above
2. If you approve it, comment "approved" and close this issue
3. If you do not approve, request a revert of the commit
4. If the match is a false alarm, close this issue and adjust \`scripts/check-principle6-commits.mjs\`

This check opens one issue per commit and skips a commit that already has an open issue.
`,
  };
}

/** Drops each violation whose SHA is already named by an open issue. */
export function violationsToReport(violations, openIssues) {
  const texts = openIssues.map((issue) => `${issue.title ?? ''}\n${issue.body ?? ''}`);
  return violations.filter((violation) => !texts.some((text) => text.includes(violation.sha)));
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key?.startsWith('--')) {
      throw new Error(`unexpected argument: ${key}`);
    }
    args[key.slice(2)] = argv[i + 1] ?? '';
  }
  return args;
}

function main() {
  const { before = '', after = '', out } = parseArgs(process.argv.slice(2));
  if (!out) {
    throw new Error('--out <file> is required');
  }
  const result = scanCommits({ before, after });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(
    `Scanned ${result.scanned} commit(s) new in this push (${result.reason}); ${result.violations.length} with agent authorization language.`
  );
  for (const violation of result.violations) {
    console.log(`  ${violation.sha} ${violation.subject}`);
    for (const line of violation.lines) {
      console.log(`    > ${line}`);
    }
  }
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `foundCommitViolations=${result.violations.length > 0}\n`
    );
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}
