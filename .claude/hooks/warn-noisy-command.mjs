#!/usr/bin/env node
// PreToolUse reminder for the Bash and PowerShell tools (Equoria-rjoea, owner ruling Q-DESK-553 A, 2026-12-09).
//
// REMINDS, NEVER BLOCKS. When a command is noisy in virtually every run and nothing limits its output,
// this adds a short note to the agent's context (CLAUDE.md "noisy commands" rule, CONTRIBUTING.md
// "Command-Output Discipline"). It never writes a permissionDecision, so the normal permission flow and
// the guard hooks (guard-bash.mjs) decide whether the command runs.
//
// Flagged when unbounded: bare `eslint .` / `npm run lint`; `npm test` and the broad test scripts
// (`test:backend`, `test:backend:full`, `test:unit`, `test:frontend`, `test:e2e*`) and bare jest / vitest /
// playwright runs; `prisma migrate` / `prisma db push`; `npm run build` / `vite build`; `cat`-style reads of
// a .log file; `git log` with no limit.
// Silent when the command redirects to a file, pipes into head / tail / grep style filters, or carries a
// quiet flag (--silent, --quiet, -q, --reporter=dot, --loglevel=error|silent). `test:backend:targeted` and
// runs that name a test file are not flagged. Text inside quotes and here-strings is ignored.
//
// Input: hook JSON on stdin. Output: { hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext } }
// or nothing. If the input cannot be read, the hook says so on stderr and exits 1 (visible, non-blocking).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function stripQuoted(command) {
  return command
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\s|$)/g, ' ')
    .replace(/@'[\s\S]*?'@/g, ' ')
    .replace(/@"[\s\S]*?"@/g, ' ')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'[^']*'/g, "''");
}

const FILTER_STAGE =
  /^(head|tail|grep|egrep|fgrep|rg|wc|awk|sed|sort|uniq|cut|findstr|select-object|select-string|sls|select|measure-object|out-file|out-null|set-content|tee-object|tee)\b/i;
const FILE_REDIRECT = /(^|[^<=>-])[*\d]?>>?\s*(?!&)\S/;
const QUIET_FLAG =
  /(^|\s)(--silent|--quiet|-q|--reporter[= ]dot|--loglevel[= ](error|silent|warn)|--log-level[= ](error|silent|warn))(?=\s|$)/i;
const TEST_FILE_ARG =
  /\.(test|spec)\.[cm]?[jt]sx?\b|__tests__|(^|\s)tests?[\\/]|--(testPathPatterns?|findRelatedTests|testNamePattern)\b|(^|\s)-t[\s=]\S/i;
// A revision range (a..b, a...b) or a count limit bounds git log output.
const GIT_LOG_LIMIT = /\s-\d+|\s-n\s*\d*|--max-count|\s-\d|--oneline\s+-|(^|\s)[^\s-][^\s]*\.{2,3}[^\s]*|(^|\s)\.{2,3}[^\s.]/;

const REMINDER_FIX =
  'Add a quiet flag (--silent, --quiet, --reporter=dot, --loglevel=error) or redirect the full output to a ' +
  'temp file and read back only a filtered part (for example `> $TMPDIR/out.log 2>&1; tail -50 $TMPDIR/out.log` ' +
  'or `grep -E "FAIL|error" $TMPDIR/out.log`). Never print 200+ lines into the conversation.';

function noisyKind(stage) {
  if (QUIET_FLAG.test(stage)) return null;
  const hasTestFile = TEST_FILE_ARG.test(stage);
  if (/(^|[\s&])eslint(\.cmd)?\s+(\S+\s+)*(\.|\.[\\/])(\s|$)/i.test(stage)) return 'eslint over the whole tree';
  if (/\bnpm(\.cmd)?\s+(--prefix\s+\S+\s+)?run\s+lint(:fix)?(\s*$|\s+(?!--\s))/i.test(stage) && !/\s--\s+\S/.test(stage))
    return 'npm run lint';
  if (/\bnpm(\.cmd)?\s+(--prefix\s+\S+\s+)?(test|t)(\s|$)/i.test(stage) && !hasTestFile) return 'npm test';
  const script = stage.match(/\bnpm(\.cmd)?\s+(--prefix\s+\S+\s+)?run(-script)?\s+(test(?::[\w:-]*)?)(?=\s|$)/i);
  if (script && !/:targeted$/i.test(script[4]) && !hasTestFile) return `npm run ${script[4]}`;
  if (/\b(jest|vitest|playwright\s+test)\b/i.test(stage) && /(^|[\s&])(npx|node|jest|vitest|playwright)/i.test(stage) && !hasTestFile)
    return 'a whole-suite test run';
  if (/\bprisma(\.cmd)?\s+(migrate\s+(dev|deploy|reset|resolve)|db\s+push)\b/i.test(stage)) return 'prisma migrate';
  if (/\bnpm(\.cmd)?\s+(--prefix\s+\S+\s+)?run\s+build(:[\w:-]+)?(\s|$)/i.test(stage) || /\bvite(\.cmd)?\s+build\b/i.test(stage))
    return 'a build';
  if (/(^|[\s&])(cat|type|get-content|gc)\s+\S*\.log\b/i.test(stage) && !/\s-(tail|totalcount|first|last)\b/i.test(stage))
    return 'reading a whole .log file';
  if (/(^|[\s&])git(\s+-[Cc]\s+\S+)*\s+log(\s|$)/.test(stage) && !GIT_LOG_LIMIT.test(stage))
    return 'git log with no limit';
  return null;
}

export function findNoisyCommands(rawCommand) {
  const command = stripQuoted(String(rawCommand ?? ''));
  const found = [];
  for (const pipeline of command.split(/&&|\|\||;|\n/)) {
    const stages = pipeline.split('|').map((s) => s.trim()).filter(Boolean);
    if (stages.length === 0) continue;
    if (stages.slice(1).some((s) => FILTER_STAGE.test(s))) continue; // output is already filtered
    if (stages.some((s) => FILE_REDIRECT.test(s))) continue; // output goes to a file
    const kind = noisyKind(stages[0]);
    if (kind) found.push(kind);
  }
  return [...new Set(found)];
}

export function buildReminder(kinds) {
  if (kinds.length === 0) return null;
  return (
    `Reminder (does not block): this command (${kinds.join(', ')}) usually prints hundreds or thousands of lines ` +
    `and nothing here limits its output. ${REMINDER_FIX}`
  );
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch (err) {
    process.stderr.write(`warn-noisy-command: could not read the hook input (${err.message}); command was not checked\n`);
    process.exit(1);
  }
  const rawCmd = input?.tool_input?.command ?? input?.tool_input?.cmd ?? input?.command;
  const reminder = buildReminder(findNoisyCommands(rawCmd));
  if (!reminder) return;
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: reminder } }),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
