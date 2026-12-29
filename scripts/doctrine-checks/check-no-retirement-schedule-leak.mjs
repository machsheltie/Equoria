#!/usr/bin/env node
// Doctrine: a groom's retirement age must stay undiscoverable to the player
// until the week it takes effect (owner ruling 2026-09-08, Equoria-sg79g).
// The age lives on the 1:1 `GroomRetirementSchedule` table, so Prisma only
// emits it when a query explicitly `include`s or `select`s the relation.
// The two files below are the only legitimate callers of that relation;
// anywhere else, `retirementSchedule` as a Prisma include/select key is the
// exact moment a player-facing read could start leaking the hidden age.
//
// TWO PATTERNS, because there are two ways the age reaches a non-owner file.
//
// PATTERN 1 — the Prisma include/select KEY. A textual match on the object-key
// form `retirementSchedule:`, bare OR quoted (`retirementSchedule:`,
// `'retirementSchedule':`, `"retirementSchedule":`) — colon on the SAME LINE as
// the identifier. In this codebase that token has no meaning other than a
// Prisma include/select key on `Groom` — there is no other field, variable, or
// type named `retirementSchedule` — so the key form alone is sufficient without
// parsing brace nesting.
//
// PATTERN 2 — the schedule module's own FUNCTION NAMES
// (`ensureRetirementSchedule`, `drawRetirementAge`, `readRetirementAge`). Added
// Equoria-m9lz1 fix round 3 after a whole-branch pass found that pattern 1 alone
// was blind to the real leak that existed:
// `modules/grooms/services/groomRetirementService.mjs` re-exported
// `{ drawRetirementAge, ensureRetirementSchedule }`, and
// `modules/grooms/index.mjs` star-exports that module, so
// `ensureRetirementSchedule` — which RETURNS the age — was published to the
// entire backend. A player-facing controller could then write
// `const age = await ensureRetirementSchedule(prisma, groom.id)` and hand the
// hidden number straight to a response WITHOUT the token `retirementSchedule:`
// appearing anywhere. Pattern 1 passed that silently.
//
//   Exemption tiers for pattern 2 (pattern 1 uses ownerFiles only):
//     - ownerFiles: unrestricted. These two files ARE the age's home.
//     - drawTriggerFiles (the two hire controllers): allowed to IMPORT
//       `ensureRetirementSchedule` from the schedule module by path and to CALL
//       it as a value-DISCARDING statement (`await ensureRetirementSchedule(
//       …);`), which is all a hire needs — it draws the age so the groom has one
//       and never looks at it. Capturing the return value there
//       (`const age = await ensureRetirementSchedule(…)`), or naming
//       `drawRetirementAge` / `readRetirementAge` at all, is a violation just as
//       it is anywhere else. So the exemption permits the side effect without
//       permitting the value.
//
// PATTERN 3 — RE-PUBLICATION of the schedule API from any file except the
// schedule module itself: `export { … ensureRetirementSchedule … }` or
// `export * from '…/groomRetirementScheduleService.mjs'`. Added in the same
// round, after probing pattern 2 against the defect it was written for: patterns
// 1 and 2 do not apply inside an OWNER file, so restoring the offending
// `export { drawRetirementAge, ensureRetirementSchedule }` to
// groomRetirementService.mjs left the check green even though that one line was
// the whole leak. Pattern 2 would still have caught every CONSUMER of the
// barrel, so the age could not actually have escaped — but the check should be
// able to name the line that publishes it, not only the lines that use it.
// Pattern 3 applies to owner files and draw-trigger files as well; only
// groomRetirementScheduleService.mjs, which declares and default-exports these
// functions, is outside it.
//
// WHAT THIS DOES NOT CATCH (read this before trusting it as a guarantee):
//   1. A DYNAMICALLY COMPUTED include/select — e.g. a key built from a
//      variable, a spread object, or `JSON.parse`'d shape — never appears in
//      source as the literal token `retirementSchedule:` and is invisible to
//      this scan. The same applies to a dynamically resolved function name
//      (`svc['ensure' + 'RetirementSchedule']`, or a property access on an
//      imported namespace/default object such as `svc.ensureRetirementSchedule`
//      where `svc` is the module's default export — which is why the schedule
//      functions are no longer on any default export or barrel).
//   2. Someone COPYING the age value into a different column or response field
//      once it has already been read INSIDE A FILE THAT IS ALLOWED TO READ IT
//      (e.g. stashing it on `groom.debugRetirementAge` in one of the two owner
//      files, or leaking the value a DRAW_TRIGGER_FILE captured in a way this
//      check's line-level regex does not recognise as a capture — a multi-line
//      assignment, say). The patterns guard how the age is OBTAINED and how it
//      is PUBLISHED, not what a file entitled to obtain it does afterward.
//   2b. A re-publication that is not a static export statement: attaching a
//      schedule function to an object an owner file already exports
//      (`export default { …, ensureRetirementSchedule }` — which is why the
//      default export of groomRetirementService.mjs no longer carries them),
//      or assigning it onto some other exported value at runtime. Pattern 3
//      reads `export { … }` / `export * from …` lines only.
//   3. A key whose colon sits on a FOLLOWING line (e.g. `retirementSchedule\n
//      : true`). Detection is per line (so violation reports can cite a line
//      number, matching the convention of the sibling checks this mirrors);
//      a colon separated from the identifier by a line break is invisible to
//      this scan. Likewise a pattern-2 identifier whose call parenthesis or
//      assignment sits on another line is classified by the line it appears on.
//
// PATTERN 4 — RIDERS (Equoria-mt4f9, owner ruling 2026-10-23, Equoria-or2ua).
// A rider's retirement age is hidden and random, rolled at hire and never
// exposed. It lives on the 1:1 `RiderRetirementSchedule` table, reached through
// the `riderRetirementSchedule` relation, so the name is the single grep that
// finds every read. Any mention of that name in non-test backend source outside
// the three rider files in `riderOwnerFiles` is a violation: the relation as an
// include/select/where key or a `prisma.riderRetirementSchedule` delegate call.
// The groom schedule module is NOT exempt from this pattern: only the three rider
// owner files are, so it is scanned for the rider name like every other file.
// The raw table name `rider_retirement_schedules` (the `@@map` of that model) is
// flagged too (case-insensitively, as Postgres folds unquoted names), so raw SQL
// cannot reach the age without the relation name. Its one legitimate user
// outside the owners is the time-back undo,
// `backend/modules/staff/services/timeBackRules.mjs`, exempted by full path
// (`riderRawTableExemptFiles`) for ONE line only: the rule's exact
// `table: 'rider_retirement_schedules',` line (`riderTimeBackTableLineRx`), once
// per file. Every other mention of the table name in that file is a violation
// (`SELECT *`, `RETURNING *`, multi-line SQL, a second rule for the table), any
// line there that names `retirementAge` is a violation (`rider-schedule-age`),
// and every other pattern is still checked. It resets only the `noticeSentAt`
// clock.
// Raw SQL that builds the table name from pieces is still invisible (see the
// limits above). Each line is checked against two comment strips, and a match in
// EITHER is a violation (see `scanRetirementScheduleLeaks`).
// The relation name is matched as a whole identifier, case-sensitive:
// `riderRetirementScheduleService.mjs`
// import paths do not match, and the capitalised model/table name
// `RiderRetirementSchedule` (time-back classification strings, the backfill
// script) is not the payload-reaching relation and is not scanned. Tests are not
// scanned, the same as every other pattern here.
// This is a cheap static tripwire, not a full data-flow guarantee.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Equoria-q7lqz: a walked file/dir can vanish mid-scan (a concurrent Jest
// sentinel plants and deletes its own scratch files). Tolerate ONLY ENOENT,
// loudly, via the shared helpers — never a bespoke silent catch. Mirrors
// check-no-prisma-in-routes.mjs and check-no-unsafe-raw-sql.mjs.
import {
  readScannedFileSyncTolerant,
  readdirSyncTolerant,
} from '../lib/doctrine-scan-patterns.mjs';
import { isMainScript } from '../preflight/isMainScript.mjs';

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), '..', '..');

// The only two files allowed to include/select the relation (verified against
// current source, Equoria-sg79g / Task 19-21).
export const ownerFiles = new Set([
  'backend/modules/grooms/services/groomRetirementScheduleService.mjs',
  'backend/modules/grooms/services/groomRetirementService.mjs',
]);

// Pattern 2's narrower exemption: the two hire controllers must TRIGGER the draw
// (a groom hired today needs a schedule row) but must never see the number.
// Verified against current source 2026-09-09: each contains exactly one import
// of `ensureRetirementSchedule` from the schedule module and exactly one
// value-discarding `await ensureRetirementSchedule(<tx>, groom.id);` statement.
export const drawTriggerFiles = new Set([
  'backend/modules/grooms/controllers/groomRosterController.mjs',
  'backend/modules/grooms/controllers/groomMarketplaceController.mjs',
]);

// Pattern 4's owners: the service that rolls and reads the schedule, the
// weekly retirement pass, and the one-off backfill. Nothing else may name it.
export const riderOwnerFiles = new Set([
  'backend/modules/riders/services/riderRetirementScheduleService.mjs',
  'backend/modules/riders/services/riderRetirementService.mjs',
  'backend/modules/riders/services/riderRetirementBackfillService.mjs',
]);

// Raw-SQL spelling of the same table (`@@map("rider_retirement_schedules")`).
// Case-insensitive: Postgres folds unquoted identifiers, so `RIDER_RETIREMENT_SCHEDULES`
// reaches the same table (Equoria-w4ep5).
export const riderRawTableRx = /(?<![A-Za-z0-9_$])rider_retirement_schedules(?![A-Za-z0-9_$])/i;

// The time-back undo resets the notice clock by table name; it never reads the age.
// The exemption covers exactly one line per file: the rule's
// `table: 'rider_retirement_schedules',` value (`riderTimeBackTableLineRx`). A
// second such line (a new rule for the table) and every other mention of the
// table name in that file are violations, and so is any line there that names
// the `retirementAge` column (`riderAgeColumnRx`), since the engine copies whole
// rows into its log (Equoria-w4ep5).
export const riderRawTableExemptFiles = new Set([
  'backend/modules/staff/services/timeBackRules.mjs',
]);
export const riderTimeBackTableLineRx = /^\s*table:\s*'rider_retirement_schedules',?\s*$/;
export const riderAgeColumnRx = /retirementAge/i;

// Words after which a `/` begins a regular-expression literal, not a division.
const regexPrecedingWords = new Set([
  'return',
  'typeof',
  'case',
  'do',
  'else',
  'in',
  'of',
  'void',
  'delete',
  'throw',
  'new',
  'yield',
  'await',
  'instanceof',
]);

// Previous significant characters after which a `/` is a division: the end of a
// value (identifier, number, closing bracket, string, regex). A `)` is the
// exception when it closes the head of `if`/`while`/`for`/`with`: a statement
// follows, so a `/` there starts a regex.
const valueEndRx = /[A-Za-z0-9_$)\]'"`]/;
const controlHeadWords = new Set(['if', 'while', 'for', 'with']);

/**
 * Remove every comment from JavaScript source, keeping the line structure so a
 * violation's line number still matches the file. Line comments are cut; block
 * comments become spaces (newlines kept). One pass over the whole file, so the
 * state carries across lines:
 *
 *  - string literals (single, double) and template literals (including
 *    `${ ... }` code inside them) hide a `//` or a block-comment opener, and a
 *    block comment is never opened by a `'dir/*'` string;
 *  - regular-expression literals are recognised (a `/` after an operator,
 *    opening bracket, comma, `}`, statement start, the `)` of an
 *    `if`/`while`/`for`/`with` head, or a keyword such as `return` that is not a
 *    property name like `o.in`), so a quote, `//` or `/*` inside a regex cannot
 *    open a string or comment. Regex text is kept as code.
 *
 * The regex-or-division choice is a guess from the previous token. A `/` with no
 * closing `/` on the same line is read as a division. A WRONG guess is not
 * harmless: a misread can swallow a quote or backtick, flip the string/template
 * state for the rest of the file, and hide code up to the end of the file (for
 * example `a++ / 2 + \`/${d}\`` read as a regex). This function on its own is
 * therefore NOT guaranteed to be never blinder than a per-line strip; the scan
 * gets that guarantee by also checking `stripCommentsLineByLine` (see
 * `scanRetirementScheduleLeaks`). A `//` or a block-comment opener outside a
 * literal is always a comment (an empty regex is not valid JS). Unterminated
 * single/double strings end at the line break, as in JS.
 */
export function stripComments(source) {
  let out = '';
  let i = 0;
  const n = source.length;
  // Brace depth of the code inside each open `${ ... }`, innermost last.
  const templateDepths = [];
  let braceDepth = 0;
  // Last significant (non-whitespace, non-comment) code character and word.
  let lastSig = '';
  let lastWord = '';
  // Whether `lastWord` follows a `.` (a property name such as `o.in`, not a keyword).
  let wordAfterDot = false;
  // One entry per open `(`: true when it opens an `if`/`while`/`for`/`with` head.
  const parenIsControlHead = [];
  // Whether the last `)` closed such a head.
  let lastParenControlHead = false;

  const readTemplate = () => {
    // `i` sits just after the opening backtick or a `}` closing a `${`.
    while (i < n) {
      const ch = source[i];
      if (ch === '\\') {
        out += source.slice(i, i + 2);
        i += 2;
      } else if (ch === '`') {
        out += ch;
        i++;
        lastSig = '`';
        lastWord = '';
        return;
      } else if (ch === '$' && source[i + 1] === '{') {
        out += '${';
        i += 2;
        templateDepths.push(braceDepth);
        braceDepth++;
        lastSig = '{';
        lastWord = '';
        return;
      } else {
        out += ch;
        i++;
      }
    }
  };

  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i++;
    } else if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < n && source[j] !== ch && source[j] !== '\n') {
        j += source[j] === '\\' ? 2 : 1;
      }
      const stop = source[j] === ch ? j + 1 : Math.min(j, n);
      out += source.slice(i, stop);
      i = stop;
      lastSig = ch;
      lastWord = '';
    } else if (ch === '`') {
      out += ch;
      i++;
      readTemplate();
    } else if (ch === '/') {
      const keywordBefore = regexPrecedingWords.has(lastWord) && !wordAfterDot;
      const regexAllowed =
        lastSig === '' ||
        (lastSig === ')' ? lastParenControlHead : !valueEndRx.test(lastSig)) ||
        keywordBefore;
      let end = -1;
      if (regexAllowed) {
        let j = i + 1;
        let inClass = false;
        while (j < n && source[j] !== '\n') {
          const c = source[j];
          if (c === '\\') j++;
          else if (c === '[') inClass = true;
          else if (c === ']') inClass = false;
          else if (c === '/' && !inClass) {
            end = j;
            break;
          }
          j++;
        }
      }
      if (end === -1) {
        out += ch; // division
        i++;
        lastSig = '/';
        lastWord = '';
      } else {
        out += source.slice(i, end + 1);
        i = end + 1;
        lastSig = ')'; // a regex ends a value: the next `/` is a division
        lastParenControlHead = false;
        lastWord = '';
      }
    } else {
      if (ch === '(') {
        parenIsControlHead.push(controlHeadWords.has(lastWord) && !wordAfterDot);
      } else if (ch === ')') {
        lastParenControlHead = parenIsControlHead.pop() === true;
      }
      if (ch === '{') braceDepth++;
      else if (ch === '}') {
        braceDepth--;
        if (templateDepths.length > 0 && templateDepths[templateDepths.length - 1] === braceDepth) {
          templateDepths.pop();
          out += ch;
          i++;
          readTemplate();
          continue;
        }
      }
      if (/[A-Za-z0-9_$]/.test(ch)) {
        const continuesWord = /[A-Za-z0-9_$]/.test(source[i - 1] || '');
        if (!continuesWord) wordAfterDot = lastSig === '.';
        lastWord = continuesWord ? lastWord + ch : ch;
        lastSig = ch;
      } else if (!/\s/.test(ch)) {
        lastSig = ch;
        lastWord = '';
      }
      out += ch;
      i++;
    }
  }
  return out;
}

/**
 * Remove a trailing `//` comment from one line, using the same string- and
 * regex-aware scan as `stripComments`, so `'http://x', include: {...}` and
 * `/\/\//g, include: {...}` both keep their code. A block comment on the line is
 * blanked too.
 */
export function stripLineComment(line) {
  return stripComments(line);
}

/**
 * The comment strip this check used before Equoria-w4ep5, kept unchanged as the
 * second of the two strips every line is checked against: block comments removed
 * by a whole-file regex (newlines kept), then a trailing `//` cut on each line
 * where it sits outside a single, double or template quote. It knows nothing of
 * regex literals and is fooled by a quoted `/*`, but any misread stays inside one
 * line or one block-comment span; it never depends on a regex-or-division guess.
 *
 * @param {string} source
 * @returns {string[]} one entry per line of `source`
 */
export function stripCommentsLineByLine(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .split(/\r?\n/)
    .map((line) => {
      let quote = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quote) {
          if (ch === '\\') i++;
          else if (ch === quote) quote = null;
        } else if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch;
        } else if (ch === '/' && line[i + 1] === '/') {
          return line.slice(0, i);
        }
      }
      return line;
    });
}

export const riderScheduleRx = /(?<![A-Za-z0-9_$])riderRetirementSchedule(?![A-Za-z0-9_$])/;

export const keyRx = /\b['"]?retirementSchedule['"]?\s*:/;

// Pattern 2: any mention of a schedule-module function name.
export const identRx = /\b(ensureRetirementSchedule|drawRetirementAge|readRetirementAge)\b/;

// The two forms a DRAW_TRIGGER_FILE may use. Anything else that mentions a
// schedule identifier in those files is still a violation — in particular an
// assignment/return/interpolation that CAPTURES the age.
//   (a) the by-path named import of ensureRetirementSchedule alone;
//   (b) a statement whose entire content is `await ensureRetirementSchedule(...)`
//       — the value is discarded, so no age can escape through it.
export const drawTriggerImportRx =
  /^\s*import\s*\{\s*ensureRetirementSchedule\s*\}\s*from\s*['"][^'"]*groomRetirementScheduleService\.mjs['"]\s*;?\s*$/;
export const drawTriggerDiscardedCallRx =
  /^\s*await\s+ensureRetirementSchedule\s*\([^;]*\)\s*;\s*$/;

// PATTERN 3 — RE-PUBLICATION from a file that is itself exempt from pattern 2.
//
// Found by probing pattern 2 against the defect it was written for: restoring
// `export { drawRetirementAge, ensureRetirementSchedule }` to
// groomRetirementService.mjs left the check GREEN, because that file is an owner
// file and owner files are exempt from pattern 2 outright. Pattern 2 does still
// close the leak in effect — every CONSUMER of the barrel would be caught — but
// the check should name the line that publishes the age API, not only the line
// that consumes it. So the exempt files (owner + draw-trigger) are additionally
// forbidden from RE-EXPORTING a schedule function or star-exporting the schedule
// module.
//
// The schedule module itself is not subject to this: `export function
// drawRetirementAge()` and its own default export are how the API exists at all.
export const scheduleModuleFile =
  'backend/modules/grooms/services/groomRetirementScheduleService.mjs';
export const reExportListRx =
  /^\s*export\s*\{[^}]*\b(?:ensureRetirementSchedule|drawRetirementAge|readRetirementAge)\b/;
export const reExportStarRx =
  /^\s*export\s+\*\s+(?:as\s+\w+\s+)?from\s*['"][^'"]*groomRetirementScheduleService\.mjs['"]/;

function walkDir(dir, results) {
  const entries = readdirSyncTolerant(dir, { withFileTypes: true }, 'no-retirement-schedule-leak');
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__' || entry.name === 'tests') {
        continue;
      }
      walkDir(full, results);
    } else if (
      entry.isFile() &&
      /\.mjs$/.test(entry.name) &&
      !/\.(test|spec)\.mjs$/.test(entry.name)
    ) {
      results.push(full);
    }
  }
}

/**
 * Scan `<repoRoot>/backend` and return every violation. Parameterised on the root
 * so a test can drive the scan, owner-file paths included, against a temporary
 * copy of the tree instead of mutating tracked source (Equoria-xig8c).
 *
 * Each line is checked against two comment strips, `stripComments` (whole file,
 * string/template/regex aware) and `stripCommentsLineByLine` (the strip used
 * before Equoria-w4ep5, unchanged), and a pattern that matches in EITHER is a
 * violation. What that guarantees, and only that: every line the pre-w4ep5 scan
 * reported is still reported, whatever `stripComments` guesses, so the scan is
 * never blinder than it was; `stripComments` can only add findings (a quoted
 * `/*`, a quote or `//` inside a regex). It also keeps every over-report of the
 * old strip (a comment after `/'/` is still read as code). Code that BOTH strips
 * hide is still missed, and so is anything built at runtime (see WHAT THIS DOES
 * NOT CATCH).
 *
 * @param {string} repoRoot
 * @returns {{kind: string, file: string, line: number, snippet: string}[]}
 */
export function scanRetirementScheduleLeaks(repoRoot) {
  const backendRoot = path.join(repoRoot, 'backend');
  const violations = [];
  if (!fs.existsSync(backendRoot)) {
    return violations;
  }

  const files = [];
  walkDir(backendRoot, files);

  for (const file of files) {
    const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
    const isOwner = ownerFiles.has(rel);
    const isDrawTrigger = drawTriggerFiles.has(rel);
    // Files exempt from pattern 2 are still forbidden to RE-PUBLISH the API
    // (pattern 3) — except the schedule module, which owns the declarations.
    // So an owner file is no longer skipped outright: patterns 1 and 2 do not
    // apply to it, pattern 3 does.
    const checkReExport = rel !== scheduleModuleFile;
    // The groom schedule module is exempt from patterns 1-3 only (`isOwner`,
    // handled below); the rider check still applies to it (Equoria-mt4f9).
    const isRiderOwner = riderOwnerFiles.has(rel);

    const source = readScannedFileSyncTolerant(file, 'no-retirement-schedule-leak');
    if (source === null) continue; // vanished mid-scan (ENOENT) — skip, noticed
    const lines = source.split(/\r?\n/);
    // Two comment strips, line numbers preserved; a match in either counts.
    const wholeFileLines = stripComments(source).split(/\r?\n/);
    const lineByLineLines = stripCommentsLineByLine(source);
    const isTimeBack = riderRawTableExemptFiles.has(rel);
    let timeBackTableLineSeen = false;

    for (let i = 0; i < lines.length; i++) {
      const a = wholeFileLines[i] ?? '';
      const b = lineByLineLines[i] ?? '';
      const variants = a === b ? [a] : [a, b];
      const matches = (rx) => variants.some((code) => rx.test(code));

      if (checkReExport && (matches(reExportListRx) || matches(reExportStarRx))) {
        violations.push({
          kind: 're-export',
          file: rel,
          line: i + 1,
          snippet: lines[i].trim().slice(0, 120),
        });
        // Already reported as the more specific defect; do not also report the
        // same line as a bare identifier reference.
        continue;
      }
      if (!isRiderOwner && matches(riderScheduleRx)) {
        violations.push({
          kind: 'rider-schedule',
          file: rel,
          line: i + 1,
          snippet: lines[i].trim().slice(0, 120),
        });
      }
      if (!isRiderOwner && matches(riderRawTableRx)) {
        // The time-back rule's own `table:` line, once per file, in every strip.
        const exemptLine =
          isTimeBack &&
          !timeBackTableLineSeen &&
          variants.every(
            (code) => !riderRawTableRx.test(code) || riderTimeBackTableLineRx.test(code)
          );
        if (exemptLine) {
          timeBackTableLineSeen = true;
        } else {
          violations.push({
            kind: 'rider-schedule-table',
            file: rel,
            line: i + 1,
            snippet: lines[i].trim().slice(0, 120),
          });
        }
      }
      if (isTimeBack && !isRiderOwner && matches(riderAgeColumnRx)) {
        violations.push({
          kind: 'rider-schedule-age',
          file: rel,
          line: i + 1,
          snippet: lines[i].trim().slice(0, 120),
        });
      }
      if (isOwner) continue; // patterns 1 and 2 do not apply inside an owner file

      if (matches(keyRx)) {
        violations.push({
          kind: 'include-key',
          file: rel,
          line: i + 1,
          snippet: lines[i].trim().slice(0, 120),
        });
      }
      const identVariants = variants.filter((code) => identRx.test(code));
      if (identVariants.length > 0) {
        const allowedHere =
          isDrawTrigger &&
          identVariants.every(
            (code) => drawTriggerImportRx.test(code) || drawTriggerDiscardedCallRx.test(code)
          );
        if (!allowedHere) {
          violations.push({
            kind: 'schedule-api',
            file: rel,
            line: i + 1,
            snippet: lines[i].trim().slice(0, 120),
          });
        }
      }
    }
  }

  return violations;
}

// CONTRIBUTING.md "CLI scripts and destructive side effects": the scan runs only
// when this file is the process entry point, so a test can
// IMPORT the exemption contract above and assert its narrowness directly,
// without writing to a tracked source file to find out. run-all.sh invokes this
// as `node <script>`, so the guard is satisfied there.
function main() {
  const violations = scanRetirementScheduleLeaks(repoRoot);

  if (violations.length === 0) {
    process.stdout.write(
      `[no-retirement-schedule-leak] OK — retirementSchedule, riderRetirementSchedule and the schedule-module functions appear only where they are owned (Equoria-sg79g, Equoria-mt4f9)\n`
    );
    process.exit(0);
  }

  const keyCount = violations.filter((v) => v.kind === 'include-key').length;
  const apiCount = violations.filter((v) => v.kind === 'schedule-api').length;
  const reExportCount = violations.filter((v) => v.kind === 're-export').length;
  const riderCount = violations.filter(
    (v) =>
      v.kind === 'rider-schedule' ||
      v.kind === 'rider-schedule-table' ||
      v.kind === 'rider-schedule-age'
  ).length;

  let message = `[no-retirement-schedule-leak] FAIL — ${violations.length} violation(s).\n`;
  if (keyCount + apiCount + reExportCount > 0) {
    message +=
      `  ${keyCount} retirementSchedule include/select key(s), ` +
      `${apiCount} schedule-module function reference(s) outside the files that own them, and ` +
      `${reExportCount} re-publication(s) of the schedule API (Equoria-sg79g).\n` +
      `  Only groomRetirementScheduleService.mjs and groomRetirementService.mjs may query the\n` +
      `  GroomRetirementSchedule relation or handle the retirement age. Move the read into one of\n` +
      `  those two files, or expose a safe accessor from them, instead of including/selecting the\n` +
      `  relation or calling ensureRetirementSchedule / drawRetirementAge / readRetirementAge\n` +
      `  elsewhere. The two hire controllers may trigger the draw only as a value-discarding\n` +
      `  \`await ensureRetirementSchedule(tx, groom.id);\` statement. NO file outside\n` +
      `  groomRetirementScheduleService.mjs may re-export the schedule API or star-export that\n` +
      `  module — that is how the age reached the whole backend through the grooms barrel.\n`;
  }
  if (riderCount > 0) {
    message +=
      `  ${riderCount} riderRetirementSchedule / rider_retirement_schedules reference(s) outside the\n` +
      `  three rider owner files (Equoria-mt4f9). A rider's retirement age is hidden: only\n` +
      `  riderRetirementScheduleService.mjs, riderRetirementService.mjs and\n` +
      `  riderRetirementBackfillService.mjs may touch that relation or table. Move the read into\n` +
      `  one of them, or expose a safe accessor that never returns the age. timeBackRules.mjs may\n` +
      `  name the table only on its one \`table: 'rider_retirement_schedules',\` rule line and may\n` +
      `  never name retirementAge.\n`;
  }
  process.stderr.write(`${message}  See CLAUDE.md.\n\n`);
  for (const v of violations) {
    process.stderr.write(`  [${v.kind}] ${v.file}:${v.line}  ${v.snippet}\n`);
  }
  process.exit(1);
}

if (isMainScript(import.meta.url)) {
  main();
}
