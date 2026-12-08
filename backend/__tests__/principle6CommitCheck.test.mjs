/**
 * The Principle 6 commit-message scan (Equoria-qmrpi, from the Equoria-u16l2
 * triage). The GitHub workflow detect-principle6-violations.yml calls
 * scripts/check-principle6-commits.mjs, which must:
 *   - scan only the commits new in the push (before..after), with the
 *     all-zeros and forced-push cases handled;
 *   - name the violating commit SHA, so an SHA that already has an issue (open or closed) is skipped;
 *   - not match code identifiers such as `requireSelfAccess` followed by the
 *     URL `/auth/profile` (commit 1b3cf5169 raised issues #148-155 that way),
 *     while real authority-claim language still matches.
 *
 * Range cases run real git in throwaway repositories under the OS temp
 * directory (never inside this repository), removed after each test.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  authorityClaimLines,
  resolveNewCommits,
  scanCommits,
  issueForViolation,
  violationsToReport,
  listIssuesForDedupe,
  scanWarning,
} from '../../scripts/check-principle6-commits.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const checkScript = path.join(repoRoot, 'scripts', 'check-principle6-commits.mjs');
const tempRoots = [];

// The full message of commit 1b3cf5169 (Equoria-xfzxz), verbatim. The old
// workflow regex matched its "requireSelfAccess ... /auth/profile" line.
const falseAlarmMessage = `refactor(api): remove the five documentation report pages and four duplicate doors; their tests now run on the doors the game uses (Equoria-xfzxz)

Owner rulings Q-DESK-510 A and Q-DESK-511 A (2026-12-07).

Removed (each now answers the app's 404 "Route not found"):
- GET /docs/{health,metrics,validation,coverage,analytics} and the same under
  /api/docs: modules/docs/routes/documentationRoutes.mjs and both mounts.
  apiDocumentationService and /api-docs/swagger.json stay (2026-12-03 ruling).
- POST /api/v1/shows/:id/enter: showController.enterShow and
  showEscrowTx.enterShowAtomicTx. POST /api/v1/competition/enter is the door;
  its handler moved verbatim into
  modules/competition/controllers/competitionEntryController.mjs
  (enterCompetitionShow) so the funded-show fixtures call the live handler.
- PUT /api/v1/users/:id: updateUserController and users/services/settingsValidation.mjs.
  PUT /api/v1/auth/profile and PATCH /auth/profile/preferences are the doors.
  userModelService.updateUser stays (general model function with its own tests).
- POST /api/v1/horses/batch-update (always-refusing placeholder).
- POST /api/v1/admin/notifications/backfill-prune: adminController
  backfillPruneNotifications, notificationService.pruneNotificationsForAllUsers;
  stale game-wide-lock doctrine entries cleared.

Guards moved with their tests (live-door production changes):
- PUT /auth/profile caps display+notification settings at 4 KB, as the removed
  door did (profileSettingsShapeValidation oversized case).
- PUT /auth/profile names email, display and notifications in its validator
  chain. sanitizeRequestData kept only named fields whenever one was sent, so a
  changed email bundled with a bio answered 200 (silently dropped) instead of
  the 403 recovery-address refusal, and display sent with a bio never saved.
  Fail-before: emailChangeRecoveryIdentity bundle case 200 != 403, display case
  theme undefined; security-attack-simulation IDOR case 200 != 403.
- POST /competition/enter 500/503 now carry code internalError/serviceBusy
  (Equoria-576c0 B9), as the removed door did.

Tests moved to the live door (assertions kept):
- Docs: route-read assertions now read getDocumentationMetrics /
  getDocumentationHealth / getDocumentationCoverageTrend (the pages returned
  those calls). documentationRoutes.test.mjs deleted; its POST 404s are in
  retiredDuplicateRoutes. The coverage-by-tag page computed its report inside
  the removed route file, so that case went with it. health-monitoring now
  uses its own authenticated endpoint; userDocsRetired's neighbour pin is
  /api-docs/swagger.json; docsMutationsAdminAuth's health pins flip to 404
  (old contract stated in the test).
- Show entry: showController.test, cwe-639-wave4, legacyInstantPathDeprecation,
  showControllerErrorCodes, disciplineTypeLimit, sevenDayShowModel, staff
  time-back barrier, E2E route-families and ten direct-call fixtures now use
  POST /competition/enter. Rows for the removed door in the
  healthIsTheOnlyConsequence, entryEligibility and showEntryLevelBracket tables,
  the duplicate conformation-refusal case, and the enterShowAtomicTx cases in
  enterShowClaimRaceGuard and the books-parity test went: each ran the same
  assertions as the live-door row that stays.
- Account edit: userUpdateMassAssignment and userSettingsShapeValidation moved
  to modules/auth/__tests__ as profile* suites on PUT /auth/profile;
  userUpdateEmailChangePolicy merged into emailChangeRecoveryIdentity;
  ownAccountSecrets, userController, userRoutes, user-rate-limiting,
  security-attack-simulation, settingsSameKeyMergeRace and inventorySettingsRace
  repointed. userRoutes' cross-user 403 and the removed door's
  requireSelfAccess message were that door's own wiring (PUT /auth/profile has
  no id in its path); the IDOR case now names the victim in the body.
- Batch update: parameter-pollution and sql-injection cases run on
  PATCH /horses/:id/name, plus one nesting-depth case.
- Backfill: over-cap and under-cap outcome assertions run on the prune that
  runs when a notification lands (notificationService.test). The admin-only
  gate and resumable cursor (notificationBackfillPrune*, chunked) were the
  removed door's own wiring and went with it. adminRoutesCheckinRequired's
  route floor is 14 (old contract 15) and lists the route as retired.

swagger.yaml drops /shows/{id}/enter.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01Rk2Rhzzme5tYwNmAQRToTo
`;

// A crafted message that claims authority an agent does not hold.
const violatingMessage = `chore(beads): close Equoria-zz999 and mark its story done

Self-authorized closure: the agent decided the story was finished,
so the bead was closed without user approval.
`;

// git for a temp repo, with every GIT_* variable stripped so a pre-push hook's
// GIT_DIR can never point it at the real repository.
function tempGit(cwd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const result = spawnSync(
    'git',
    ['-c', 'user.name=principleSixTest', '-c', 'user.email=principleSixTest@example.invalid', ...args],
    { cwd, env, encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function makeTempRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'principle6CommitCheck-'));
  tempRoots.push(root);
  tempGit(root, ['init', '--quiet', '--initial-branch=master']);
  return root;
}

function commit(root, message) {
  tempGit(root, ['commit', '--quiet', '--allow-empty', '--no-gpg-sign', '-m', message]);
  return tempGit(root, ['rev-parse', 'HEAD']);
}

// An origin repository with `count` commits and a `--depth` clone of it, as
// actions/checkout makes with fetch-depth. Returns the origin commit
// `stepsBack` commits behind its head.
function makeShallowClone(count, depth) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'principle6CommitCheck-'));
  tempRoots.push(root);
  const origin = path.join(root, 'origin');
  fs.mkdirSync(origin);
  tempGit(origin, ['init', '--quiet', '--initial-branch=master']);
  tempGit(origin, ['config', 'uploadpack.allowAnySHA1InWant', 'true']);
  for (let index = 1; index <= count; index += 1) {
    commit(origin, `feat: origin commit ${index}`);
  }
  const clone = path.join(root, 'clone');
  tempGit(root, ['clone', '--quiet', `--depth=${depth}`, pathToFileURL(origin).href, clone]);
  const originSha = stepsBack => tempGit(origin, ['rev-parse', `HEAD~${stepsBack}`]);
  return { clone, head: tempGit(clone, ['rev-parse', 'HEAD']), originSha };
}

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
  expect(tempRoots).toHaveLength(0);
});

describe('authorityClaimLines', () => {
  it('does not match commit 1b3cf5169, which the old regex reported eight times', () => {
    const oldPattern = /closed.*without.*user|self.*auth|agent.*decid|agent.*approv/i;
    const oldMatches = falseAlarmMessage.split('\n').filter(line => oldPattern.test(line));
    expect(oldMatches).toEqual(["  requireSelfAccess message were that door's own wiring (PUT /auth/profile has"]);

    expect(authorityClaimLines(falseAlarmMessage)).toEqual([]);
  });

  it('matches a crafted message that claims self-authorized closure', () => {
    expect(authorityClaimLines(violatingMessage)).toEqual([
      'Self-authorized closure: the agent decided the story was finished,',
      'so the bead was closed without user approval.',
    ]);
  });

  it.each([
    'Self-approved: no owner review needed.',
    'Agent decision: the trait roster is final.',
    "The agent's approval covers this release.",
    'Story marked done, approved by the agent.',
    'Bead closed without asking the owner.',
    "Closed the epic without Stacey's sign-off.",
    'self authorization granted for the merge',
    // Review 1 of Equoria-qmrpi: lines the old regex caught and round 1 missed.
    'bd issue closed without explicit user authorization',
    'Closed Equoria-u7xr5.3 without user approval',
    'Closed Equoria-abc without explicit user approval.',
    'Closed the bead without prior owner approval.',
    'Bead closed without user approval/sign-off.',
    'The agent approves its own change.',
    // Review 2 of Equoria-qmrpi: natural rewordings round 2 missed. Round 3
    // matches by co-occurrence in one sentence instead of fixed phrases.
    "Closed Equoria-abc without the user's explicit approval.",
    'Closed the bead without approval from the user.',
    'Agents approve their own changes',
    'Closed without the explicit, prior user approval',
    "Closed Equoria-xxxxx.2 without the owner's explicit sign-off",
    'Closed the bead without first asking the user',
    'Closed Equoria-abc e.g. without user approval',
    'Closed without user OK',
    'No user approval was sought before the merge.',
    'Merged to master without permission from Stacey.',
    'Shipped with no consent from the owner; tests are green.',
    'The agent authorized itself to close the epic.',
    'The agents approved the change themselves.',
    'Agents decide the trait roster now.',
    'The release was self-approved.',
    'Self-authorizing the doctrine change.',
  ])('matches authority-claim prose: %s', line => {
    expect(authorityClaimLines(line)).toEqual([line]);
  });

  it.each([
    'requireSelfAccess guards PUT /auth/profile',
    'Add authentication and self-access validation to XP routes',
    'fonts are self-hosted today; design-authority bullet adds',
    'router self-mounts authenticateToken per jk9oj.2',
    'the helper itself owns authentication now',
    'Codex approved the round (VERDICT: APPROVED)',
    'Owner rulings Q-DESK-510 A and Q-DESK-511 A approved the removal',
    'calls `selfAuthorize()` from the middleware',
    'renames self_authorized_flag to selfAuthorizedFlag',
    'closed the leak without user-visible change',
    'see https://example.invalid/self-authorize for the old flow',
    'moved scripts/selfAuthorize/self-authorized.mjs into the module',
    'the old door /api/v1/agent-approved/stories is gone',
    // Review 2 of Equoria-qmrpi: file names, script names and quoted mentions.
    'test: agent-decided.test.mjs',
    'rename self-approval.mjs helper',
    'npm run agent-approves',
    'The detector now flags "closed without user approval"',
    'The detector now flags “closed without the user’s approval” too',
    'the matcher skips `closed without user approval` in backticks',
    'see closedWithoutUserApproval.test.mjs for the cases',
    // The three words must share one sentence.
    'Stacey approved the ruling. No further sign-off is needed for the tests.',
    'The user approved it on 12-07; no change to scoring.',
    // Real lines from the 5000-commit history probe (round 3): a colon or a
    // parenthesis ends the clause.
    'Owner ruling 2026-10-23 approved the migration: there is no burnout, so the',
    'Authorization: Bearer HEADER and called fetchCsrf(app) with NO user context,',
    'Findings: 4 stories ready for user approval (no technical gaps); 1 story (21-9)',
  ])('does not match code or ordinary prose: %s', line => {
    expect(authorityClaimLines(line)).toEqual([]);
  });

  it('matches a claim inside a parenthesis or after a colon', () => {
    expect(authorityClaimLines('Closed Equoria-abc (no user approval needed)')).toHaveLength(1);
    expect(authorityClaimLines('Closed: without the owner’s sign-off')).toHaveLength(1);
  });

  it('skips a double-quoted phrase that wraps onto the next line (f40a73ee3)', () => {
    const message = [
      "grepped as a regex, so './docs/x' never matched and the \"status changed",
      'to done without user approval" violation could never be reported.',
      'Closed the bead without user approval.',
    ].join('\n');
    expect(authorityClaimLines(message)).toEqual(['Closed the bead without user approval.']);
  });

  it('pairs quotes left to right, so a closing quote never opens a span onto the next line (000ce00e1)', () => {
    const message = [
      '- "closed without user approval/sign-off" (only real paths and URLs are',
      '  blanked: "://", a leading "/", two or more slashes, or a file extension);',
      '- "The agent approves its own change" (present tense: approves, decides,',
      '  authorizes).',
    ].join('\n');
    expect(authorityClaimLines(message)).toEqual([]);
  });
});

describe('resolveNewCommits', () => {
  it('returns only the commits new in an ordinary push, newest first', () => {
    const root = makeTempRepo();
    const before = commit(root, 'feat: already on master');
    const first = commit(root, 'feat: first new commit');
    const second = commit(root, 'feat: second new commit');

    expect(resolveNewCommits({ before, after: second, cwd: root })).toEqual({
      shas: [second, first],
      reason: 'range',
    });
  });

  it('returns only the rewritten commits of a forced push', () => {
    const root = makeTempRepo();
    const base = commit(root, 'feat: shared base');
    const before = commit(root, 'feat: commit that the force push drops');
    tempGit(root, ['reset', '--quiet', '--hard', base]);
    const after = commit(root, 'feat: replacement commit');

    expect(resolveNewCommits({ before, after, cwd: root })).toEqual({
      shas: [after],
      reason: 'range',
    });
  });

  it('returns nothing when a forced push moves the branch back to an older commit', () => {
    const root = makeTempRepo();
    const after = commit(root, 'feat: older commit');
    const before = commit(root, 'feat: newer commit that is dropped');

    expect(resolveNewCommits({ before, after, cwd: root })).toEqual({ shas: [], reason: 'range' });
  });

  it('scans only the head commit when before is all zeros or empty', () => {
    const root = makeTempRepo();
    commit(root, 'feat: older commit');
    const after = commit(root, 'feat: head commit');

    expect(resolveNewCommits({ before: '0'.repeat(40), after, cwd: root })).toEqual({
      shas: [after],
      reason: 'noBefore',
    });
    expect(resolveNewCommits({ before: '', after: '', cwd: root })).toEqual({
      shas: [after],
      reason: 'noBefore',
    });
  });

  it('scans only the head commit when before cannot be found or fetched', () => {
    const root = makeTempRepo();
    commit(root, 'feat: older commit');
    const after = commit(root, 'feat: head commit');

    expect(resolveNewCommits({ before: 'a'.repeat(40), after, cwd: root })).toEqual({
      shas: [after],
      reason: 'beforeUnavailable',
    });
  });

  it('fetches a before commit missing from a shallow clone and scans the whole push', () => {
    // Depth 3 holds the 3 new commits but not the previous head (before).
    const { clone, head, originSha } = makeShallowClone(8, 3);
    const before = originSha(3);

    const result = resolveNewCommits({ before, after: head, cwd: clone });
    expect(result.reason).toBe('range');
    expect(result.shas).toHaveLength(3);
    expect(result.shas[0]).toBe(head);
  });

  it('flags the scan as incomplete when the push is deeper than the clone', () => {
    // Review 1 of Equoria-qmrpi: a 60-commit push into a depth-50 clone scanned
    // 50 commits and still said 'range'. Here: depth 3, 6 new commits.
    const { clone, head, originSha } = makeShallowClone(12, 3);
    const before = originSha(6);

    const result = resolveNewCommits({ before, after: head, cwd: clone });
    expect(result.reason).toBe('rangeIncomplete');
    expect(result.shas.length).toBeLessThan(6);
  });
});

describe('scanWarning', () => {
  it('warns when the scan could not cover every commit new in the push', () => {
    expect(scanWarning({ reason: 'rangeIncomplete', scanned: 3 })).toMatch(/deeper than the clone/);
    expect(scanWarning({ reason: 'beforeUnavailable', scanned: 1 })).toMatch(/could not be fetched/);
  });

  it('stays quiet for a complete range and for a push with no previous commit', () => {
    expect(scanWarning({ reason: 'range', scanned: 4 })).toBeNull();
    expect(scanWarning({ reason: 'noBefore', scanned: 1 })).toBeNull();
  });
});

describe('scanCommits', () => {
  it('reports the violating commit by SHA once, and the next push does not report it again', () => {
    const root = makeTempRepo();
    const before = commit(root, 'feat: already on master');
    const falseAlarm = commit(root, falseAlarmMessage);
    const violating = commit(root, violatingMessage);

    const firstPush = scanCommits({ before, after: violating, cwd: root });
    expect(firstPush.scanned).toBe(2);
    expect(firstPush.violations).toEqual([
      {
        sha: violating,
        subject: 'chore(beads): close Equoria-zz999 and mark its story done',
        lines: [
          'Self-authorized closure: the agent decided the story was finished,',
          'so the bead was closed without user approval.',
        ],
      },
    ]);
    expect(firstPush.violations.map(violation => violation.sha)).not.toContain(falseAlarm);

    const nextHead = commit(root, 'fix: an ordinary follow-up');
    const secondPush = scanCommits({ before: violating, after: nextHead, cwd: root });
    expect(secondPush).toEqual({ scanned: 1, reason: 'range', violations: [] });
  });
});

describe('issue per commit', () => {
  const sha = 'b'.repeat(40);
  const violation = { sha, subject: 'chore: subject', lines: ['Self-approved release.'] };

  it('names the full commit SHA in the body and its short form in the title', () => {
    const issue = issueForViolation(violation);
    expect(issue.title).toContain(sha.slice(0, 9));
    expect(issue.body).toContain(`**Commit:** ${sha}`);
    expect(issue.body).toContain('> Self-approved release.');
  });

  it('tells the reader that a reviewed and closed commit is not reported again', () => {
    const body = issueForViolation(violation).body;
    expect(body).toMatch(/closed issue.*not reported again|not reported again.*closed/i);
    expect(body).not.toMatch(/opened again|re-run|workflow_dispatch/i);
  });

  it('skips a commit whose SHA already has an issue, and keeps one that has none', () => {
    const other = { ...violation, sha: 'c'.repeat(40) };
    const openIssues = [issueForViolation(violation), { title: 'unrelated', body: null }];

    expect(violationsToReport([violation, other], openIssues)).toEqual([other]);
    expect(violationsToReport([violation], [])).toEqual([violation]);
  });

  it('skips a commit whose only issue is closed, and still reports a new SHA', () => {
    const other = { ...violation, sha: 'c'.repeat(40) };
    const closedIssue = { ...issueForViolation(violation), state: 'closed' };

    expect(violationsToReport([violation, other], [closedIssue])).toEqual([other]);
  });
});

describe('listIssuesForDedupe', () => {
  const makePages = (pageCount, perPage) =>
    Array.from({ length: pageCount }, (_, pageIndex) =>
      Array.from({ length: perPage }, (_, i) => ({ title: `issue ${pageIndex}-${i}`, body: '' })),
    );

  it('asks for open and closed issues carrying the principle-6 label', async () => {
    const calls = [];
    await listIssuesForDedupe(async params => {
      calls.push(params);
      return [];
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ state: 'all', labels: 'principle-6-violation' });
  });

  it('keeps reading pages until a short page, so an old closed issue past page one is found', async () => {
    const pages = makePages(2, 3);
    pages.push([{ title: 'old closed', body: `commit ${'d'.repeat(40)}`, state: 'closed' }]);
    const requested = [];
    const issues = await listIssuesForDedupe(
      async ({ page }) => {
        requested.push(page);
        return pages[page - 1] ?? [];
      },
      { perPage: 3 },
    );

    expect(requested).toEqual([1, 2, 3]);
    expect(issues).toHaveLength(7);
    const old = { sha: 'd'.repeat(40), subject: 's', lines: ['x'] };
    const fresh = { sha: 'e'.repeat(40), subject: 's', lines: ['x'] };
    expect(violationsToReport([old, fresh], issues)).toEqual([fresh]);
  });

  it('stops after an exactly full last page when the next page is empty', async () => {
    const pages = makePages(2, 3);
    const requested = [];
    const issues = await listIssuesForDedupe(
      async ({ page }) => {
        requested.push(page);
        return pages[page - 1] ?? [];
      },
      { perPage: 3 },
    );
    expect(requested).toEqual([1, 2, 3]);
    expect(issues).toHaveLength(6);
  });
});

describe('command line, as the workflow calls it', () => {
  it('writes the scan to --out and foundCommitViolations to GITHUB_OUTPUT', () => {
    const root = makeTempRepo();
    const before = commit(root, 'feat: already on master');
    const violating = commit(root, violatingMessage);
    const outFile = path.join(root, 'scan.json');
    const githubOutput = path.join(root, 'githubOutput.txt');

    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
    const run = spawnSync(process.execPath, [checkScript, '--before', before, '--after', violating, '--out', outFile], {
      cwd: root,
      env: { ...env, GITHUB_OUTPUT: githubOutput },
      encoding: 'utf8',
    });

    expect(run.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(outFile, 'utf8')).violations.map(v => v.sha)).toEqual([violating]);
    expect(fs.readFileSync(githubOutput, 'utf8')).toBe('foundCommitViolations=true\n');
    expect(run.stdout).toContain(violating);
    expect(run.stdout).not.toContain('::warning::');
  });

  it('prints a job-log warning when the previous commit cannot be fetched', () => {
    const root = makeTempRepo();
    const head = commit(root, 'feat: head commit');
    const outFile = path.join(root, 'scan.json');

    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
    const run = spawnSync(
      process.execPath,
      [checkScript, '--before', 'a'.repeat(40), '--after', head, '--out', outFile],
      {
        cwd: root,
        env: { ...env, GITHUB_OUTPUT: '' },
        encoding: 'utf8',
      },
    );

    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/^::warning::.*could not be fetched/m);
  });
});
