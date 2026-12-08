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
// names each violating commit by SHA, and flags a sentence whose words claim
// authority (see sentenceClaimsAuthority) after code identifiers, inline code,
// quoted spans, file and script names, and paths/URLs are blanked out.
// The workflow reads the JSON it writes and skips any SHA that already has a
// `principle-6-violation` issue, open or closed (`listIssuesForDedupe`,
// `violationsToReport`).
//
// It only reads git; it never writes to the repository. It is alert-only.
//
// Run: node scripts/check-principle6-commits.mjs --before <sha> --after <sha> --out <file>

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// The matcher works on one sentence of prose at a time and asks which kinds of
// word occur in it, in any order, rather than looking for fixed phrases. Fixed
// phrases kept missing natural rewordings ("without the user's explicit
// approval", "without approval from the user") that the old broad regex caught.

// "without" or "no".
const negationWord = /\b(?:without|no)\b/i;
// An approval or authorization word, in any form. "OK" counts only in capitals.
const approvalWord =
  /\b(?:approv(?:e|es|ed|ing|al|als)|authori[sz](?:e|es|ed|ing|ation|ations)|sign(?:ed)?[- ]?offs?|consent(?:s|ed|ing)?|permissions?)\b/i;
const okWord = /\bOK\b/;
// The authority an agent answers to: user, owner, Stacey, and their 's forms.
// A hyphen compound such as "user-visible" is a different word.
const authorityWord = /\b(?:user|owner|stacey)(?:['’]s)?\b(?!-)/i;
// "without asking the user", "without first consulting Stacey".
const withoutAsking =
  /\bwithout\s+(?:first\s+)?(?:asking|consulting|checking\s+with)\s+(?:the\s+)?(?:user|owner|stacey)\b/i;
// An approval or authorization verb (not the noun), for self-approval.
const approvalVerb = /\b(?:approv(?:e|es|ed|ing)|authori[sz](?:e|es|ed|ing))\b/i;
const selfObject = /\b(?:own|itself|themselves)\b/i;

// Phrases that claim self-approval outright, in any tense.
const selfApprovalPatterns = [
  // "self-authorized", "self authorization", "self-approved", "self-approving"
  /\bself[- ]?(?:authori[sz](?:e|ed|es|ing|ation)|approv(?:e|ed|es|ing|al))\b/i,
  // "agent decided", "agents decide", "agent's decision", "agent approves",
  // "agent approved", "agent-authorized"
  /\bagents?(?:'s)?[- ](?:(?:has|had|have)\s+)?(?:decid(?:e|es|ed|ing)|decision|approv(?:e|es|ed|ing|al)|authori[sz](?:e|ed|es|ing|ation))\b/i,
  // "approved by the agent", "closed by agent"
  /\b(?:approved|authori[sz]ed|decided|closed)\s+by\s+(?:the\s+|an\s+)?agents?\b/i,
];

/** True when one sentence of prose claims authority an agent does not hold. */
function sentenceClaimsAuthority(sentence) {
  const hasApproval = approvalWord.test(sentence) || okWord.test(sentence);
  if (negationWord.test(sentence) && hasApproval && authorityWord.test(sentence)) {
    return true;
  }
  if (withoutAsking.test(sentence)) {
    return true;
  }
  if (approvalVerb.test(sentence) && selfObject.test(sentence)) {
    return true;
  }
  return selfApprovalPatterns.some((pattern) => pattern.test(sentence));
}

/**
 * Splits prose into sentences and stand-alone clauses. A '.', '!', '?' or ':'
 * ends one only when whitespace or the end of the line follows, so a child
 * bead id such as Equoria-u7xr5.3 does not. A ';' and a parenthesis also end
 * one: "Owner ruling approved the migration: there is no burnout" and
 * "ready for user approval (no technical gaps)" are two clauses each.
 */
function sentences(prose) {
  return prose.split(/[.!?:](?=\s|$)|[;()]/);
}

/**
 * A token holding a slash is a path or URL when it has "://", starts with "/"
 * (after any opening bracket or quote), has two or more slashes, or ends in a
 * file extension. "approval/sign-off" and "and/or" stay prose.
 */
function isPathOrUrl(token) {
  return (
    token.includes('://') ||
    /^[("'[{<]*\//.test(token) ||
    (token.match(/\//g) ?? []).length >= 2 ||
    /\/[^/]*\.[A-Za-z]\w*[)\]}>"'.,;:!?]*$/.test(token)
  );
}

/**
 * A whitespace-delimited token that ends in a file extension, such as
 * agent-decided.test.mjs or self-approval.mjs:12, hyphens and dots included.
 * "e.g." and "i.e." count too, which keeps them from ending a sentence. A
 * child bead id such as Equoria-u7xr5.3 does not: its extension is a digit.
 */
const fileNameToken =
  /(?<!\S)[("'[{<]*[\w@.-]*\w\.[A-Za-z][A-Za-z0-9]{0,5}(?::\d+)*[)\]}>"'.,;:!?]*(?!\S)/g;

/**
 * Blanks the parts of a line that are code or quotation rather than the
 * author's own prose: `inline code`, "double-quoted" and “curly-quoted” spans
 * (a commit that quotes a target phrase is talking about it, not claiming it),
 * the script name after `npm run` or `npx`, file names (see fileNameToken),
 * paths and URLs (see isPathOrUrl), camelCase/PascalCase identifiers and
 * snake_case identifiers.
 */
export function proseOnly(line) {
  return line
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/"[^"\n]*"/g, ' ')
    .replace(/“[^”\n]*”/g, ' ')
    .replace(/\b(?:(?:npm|pnpm|yarn)\s+run|npx)\s+\S+/gi, ' ')
    .replace(/\S*\/\S*/g, (token) => (isPathOrUrl(token) ? ' ' : token))
    .replace(fileNameToken, ' ')
    .replace(/\b\w*[a-z]\w*[A-Z]\w*\b/g, ' ')
    .replace(/\b\w+_\w+\b/g, ' ');
}

/** The lines of a commit message that carry authority-claim language. */
export function authorityClaimLines(message) {
  const lines = String(message ?? '').split(/\r?\n/);
  // Double-quoted spans are paired left to right over the whole message, and
  // one may wrap onto the next line. Blank them first, keeping the line breaks
  // so each line is still reported as written.
  const unquoted = lines
    .join('\n')
    .replace(/"[^"\n]*(?:\n[^"\n]*)?"/g, (span) => span.replace(/[^\n]/g, ' '))
    .split('\n');
  return lines
    .filter((line, index) => sentences(proseOnly(unquoted[index])).some(sentenceClaimsAuthority))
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
 * True when a commit in the list names a parent the clone does not hold. The
 * raw commit object is read, because a shallow clone hides cut-off parents
 * from rev-list, and `.git/shallow` keeps its old boundary after a fetch.
 */
function rangeIsCutOff(cwd, shas) {
  const parents = [];
  for (const sha of shas) {
    const raw = git(cwd, ['cat-file', 'commit', sha]);
    if (!raw.ok) {
      throw new Error(`git cat-file commit ${sha} failed: ${raw.stderr.trim()}`);
    }
    const header = raw.stdout.split('\n\n')[0];
    for (const match of header.matchAll(/^parent ([0-9a-f]{40})$/gm)) {
      parents.push(match[1]);
    }
  }
  return parents.some((parent) => !commitExists(cwd, parent));
}

/**
 * The commits new in a push, newest first.
 * - before missing or all zeros (new ref, or a manual dispatch): the head commit only.
 * - before not in the clone (a push deeper than the clone, or a forced push
 *   that rewrote history past it): fetch it once; if it still is not there,
 *   the head commit only ('beforeUnavailable').
 * - otherwise `before..after`, which for a forced push is exactly the commits
 *   reachable from the new head and not from the old one. When that range
 *   runs past the clone's shallow edge, some new commits are missing from it
 *   ('rangeIncomplete').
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
  const shas = range.stdout.split('\n').filter(Boolean);
  return { shas, reason: rangeIsCutOff(cwd, shas) ? 'rangeIncomplete' : 'range' };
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

/**
 * A job-log warning when the scan could not cover every commit new in the
 * push, so it never silently scans fewer; null when it covered them all.
 */
export function scanWarning({ reason, scanned }) {
  if (reason === 'rangeIncomplete') {
    return `This push is deeper than the clone: only ${scanned} of its commits could be scanned for Principle 6 language. Review the older commits of this push by hand.`;
  }
  if (reason === 'beforeUnavailable') {
    return 'The previous head of this push could not be fetched, so only the head commit was scanned for Principle 6 language. Review the other commits of this push by hand.';
  }
  return null;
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

This check opens one issue per commit. A commit that already has an issue, open or closed, is not reported again: a reviewed and closed issue stays closed.
`,
  };
}

/**
 * Drops each violation whose SHA is already named by an issue. The issues are
 * open and closed ones alike: closing an issue means the commit was reviewed,
 * so it is not reported again.
 */
export function violationsToReport(violations, existingIssues) {
  const texts = existingIssues.map(
    (issue) => `${issue.title ?? ''}
${issue.body ?? ''}`
  );
  return violations.filter((violation) => !texts.some((text) => text.includes(violation.sha)));
}

/**
 * Reads every `principle-6-violation` issue, open and closed, page by page.
 * `listPage` takes `{ state, labels, perPage, page }` and resolves to an array.
 */
export async function listIssuesForDedupe(listPage, { perPage = 100 } = {}) {
  const issues = [];
  for (let page = 1; ; page += 1) {
    const batch = await listPage({
      state: 'all',
      labels: 'principle-6-violation',
      perPage,
      page,
    });
    issues.push(...batch);
    if (batch.length < perPage) {
      return issues;
    }
  }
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
  const warning = scanWarning(result);
  if (warning) {
    console.log(`::warning::${warning}`);
  }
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
