# Equoria CI, Deployment, and Operations Map

**Status:** Active source-first runbook
**Owner:** Runtime and deployment configuration
**Last verified:** 2026-10-28
**Load only when:** changing or diagnosing CI, hooks, Railway, deployment gates, release operations, database-pool sizing, process/replica count, or cross-process runtime behavior
**Do not load for:** ordinary feature implementation or testing command discovery

Equoria uses GitHub Actions, repository doctrine checks, Husky hooks, and
Railway. This is a small, pre-revenue game operated by one owner;
do not introduce enterprise deployment layers, paid observability, or another
hosted service. This file routes operators to live configuration; it does not
copy workflow status, job counts, issue state, or historical incident conclusions.

## Loading rule

Load this file only when changing or diagnosing CI workflows, hooks, Railway
configuration, deployment gates, or release operations. For ordinary
implementation and testing, use the commands in `AGENTS.md` without loading
this file.

## Live sources

| Concern                           | Authority                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------- |
| CI and scheduled automation       | `.github/workflows/*.yml`                                                           |
| Workflow dependency actions       | `.github/dependabot.yml`                                                            |
| Doctrine enforcement              | `scripts/doctrine-checks/run-all.sh` and its scripts                                |
| Local Git hooks                   | `.husky/`                                                                           |
| Frontend hosting/build            | `scripts/build-production.mjs`; the backend serves `frontend/dist` on Railway       |
| Shared-checkout detection         | `scripts/session/session-guard.sh`, `scripts/session/claim.sh`                      |
| Production build                  | `npm run build:production` (`scripts/build-production.mjs`), run by Railpack and CI |
| Railway build/start/health policy | `.railway/railway.ts` (applied with `railway config plan` / `apply`)                |
| Commands and runtime floor        | root and package `package.json` files                                               |
| Beta E2E orchestration            | `playwright.beta-readiness.config.ts`, `docs/testing/BETA_PROFILE.md`               |
| Database-pool behavior            | `packages/database/dbPoolConfig.mjs` and focused tests                              |
| Process and SSE behavior          | `backend/server.mjs`, cluster/SSE guards, ADR-011                                   |
| Secrets/environment contract      | tracked `.env.example` files and workflow environment blocks                        |

Enumerate `.github/workflows/` before making a claim about workflow ownership. Do not rely on a prose list or an old incident report; workflows are added, renamed, and consolidated over time.

## Where each check runs (Equoria-zstml)

**Tests run on GitHub, not on the laptop.** The full check runs there after every
push to `master` (owner ruling q233, 2026-10-28), and the changed tests run there
before the push (owner ruling 2026-12-21, Equoria-0frao, which replaced "the
laptop runs only the changed tests"). The hook runs on every push; never skip it
with `--no-verify`. "Changed tests on GitHub before landing" below has the
steps. A branch other than `master` is pushed untested, and the hook says so.
`EQUORIA_CHANGED_TESTS=local` asks for the laptop's own test run instead.

| Check                                | Laptop, `.husky/pre-push`                                                                                                                          | GitHub Actions, every push to `master` and every PR                          |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Backend Jest                         | Not run: `master` needs GitHub's passing result for this commit. With `EQUORIA_CHANGED_TESTS=local`: related test files only, serial, capped at 30 | Whole suite, 19 shards (`test.yml` Backend Tests) + Coverage Gate            |
| Frontend Vitest                      | The same; with `local`: 2 workers, capped at 40                                                                                                    | Whole suite with coverage, 7 shards (`test.yml` Frontend Tests)              |
| ESLint + Prettier                    | Changed backend/frontend files only, CI's rules                                                                                                    | Whole tree (`test.yml` Lint & Format; Doctrine Gate's lint-and-format check) |
| Typecheck                            | Not run                                                                                                                                            | `tsc` inside the frontend build (`ci-cd.yml` Build Validation)               |
| Doctrine checks                      | `run-all.sh --fast`: all but the whole-tree lint check (~45s)                                                                                      | `run-all.sh`, every check (`doctrine-gate.yml`)                              |
| Security, E2E, beta readiness, build | Not run                                                                                                                                            | `test.yml` jobs of those names; `security-scan.yml`, `codeql.yml`            |

**The hook** (`.husky/pre-push`), in order, each step failing closed:

1. `scripts/session/session-guard.sh prepush` (see below).
2. `scripts/preflight/candidate-state.mjs before` (see below).
3. `bash scripts/doctrine-checks/run-all.sh --fast`. `--fast` skips only the
   checks listed in `FAST_SKIP` in that file — today
   `check-backend-lint-and-format.mjs` (whole-tree eslint and prettier, about
   1.6 GB) — and prints each skip. Measured 2026-10-28: about 45 s, 30 s of it
   in `check-no-tracked-data-rename.sh`.
4. `scripts/preflight/changed-checks.mjs`. It works out what the push changes
   (for each pushed ref: remote tip, or for a new branch its merge-base with
   `origin/master`, to the pushed commit; plus modified and untracked files in
   the working tree), runs eslint and prettier on the changed backend and
   frontend files, and then, for `master`, requires GitHub's result for the
   changed tests. With
   `EQUORIA_CHANGED_TESTS=local` it instead runs the related backend Jest files
   through the `test:backend:targeted` profile with `--forceExit` (after the
   database probes `db-probe.mjs` and `db-health.mjs`), and the related frontend
   Vitest files through the frontend `test:run` profile. Related means: test
   files the push changes; tests named after a changed source file
   (`horseService.mjs` → `horseService.test.mjs`,
   `horseService.integration.test.mjs`), in its directory or `__tests__/`, or
   anywhere in the package when the name is not generic (`index`, `utils`, …);
   and tests whose text names a changed file's repository path (hook and
   workflow sentinels). Over a cap it keeps the changed tests first and prints
   how many it left to GitHub. Before a local test run it counts other
   jest/vitest/playwright/sharded-runner node processes; an unreadable count is
   busy, and it waits up to 10 minutes, then refuses. Every child process runs
   without the hook's `GIT_*` variables.
5. `candidate-state.mjs after`.

A deletion-only push (`git push origin --delete <branch>`) runs steps 1-3 and
nothing else; deleting `master` or a tag is refused. A push to `master` that
changes no code still needs GitHub's result (about 2 minutes); with
`EQUORIA_CHANGED_TESTS=local` it has no tests to run and passes. To run the hook
by hand, without a push: `EQUORIA_CHANGED_TESTS=local git hook run pre-push`.

**What neither way proves before a landing**, and the full gate does after it:
tests that reach a changed module only through imports, effects of config,
schema, setup-file, dependency and workflow changes on every test, typecheck,
Playwright, Storybook browser tests and the root `tests/` Jest suites. A landed push means
"the changed code passed its own tests"; the full gate's run is the verdict.
Read it after pushing: `gh run list --branch master --limit 10`.

The full sharded backend profile still exists for a deliberate local run —
`npm run test:backend:full` (about 7 minutes, most of the laptop's memory).
Nothing runs it automatically.

**GitHub side, the needs graph.** No test job waits for `Lint & Format` (2026-10-28):
from 10:21 UTC that day every master run had lint red on one Prettier drift and
therefore skipped the backend matrix, the frontend suite and the security gate.
`backend-tests` waits only for `db-preflight`. Downstream jobs (Coverage Gate,
E2E, Production Build, Beta Readiness, Deployment Gate) still wait for the
test jobs they summarise, and `Critical Jobs Ran` fails a run on which any of
them was skipped. One legitimate skip exists (owner ruling q364,
Equoria-rhet): a push or PR whose changed paths are all Markdown files or under
`docs/` skips Beta Readiness and Deployment Gate. The `changes` job decides with
plain `git diff`; anything else, an empty diff, or an unusable base commit runs
the gate. The sentinel mirrors both conditions. Branch protection does not require these checks yet
(Equoria-zstml's later step), so a red GitHub run does not block a push; it
has to be read.

Never introduce `continue-on-error`, skip flags, bypass headers, failure-swallowing shell syntax, or relaxed assertions to manufacture a passing gate.

## Changed tests on GitHub before landing (Equoria-0frao)

The default since 2026-12-21. A push to `master` needs GitHub's passing result
for the exact commit; without one the pre-push hook refuses it and never falls
back to the laptop. The result replaces the local test run and only that: the
session guard, both candidate-state checks, the doctrine checks and
eslint/prettier on the changed files still run.

`EQUORIA_CHANGED_TESTS` chooses the way, and the hook prints which one it took:

| Value              | What the push needs                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| unset, or `remote` | `master`: GitHub's result. Any other single branch: nothing more; the hook prints `NOT TESTED`. Refused: see below |
| `local`            | The related tests pass on this laptop. For a commit that changes the check itself, or when GitHub Actions is down  |
| anything else      | Refused                                                                                                            |

Set `local` for one command, never in a profile or a settings file.

**Branches other than `master`** (Equoria-k3h3j) go through once doctrine and lint
pass, because Railway deploys only `master`. With either setting the hook refuses
a tag, sent or deleted, several refs in one push (deleting several branches is
fine), deleting `master`, a name easily mistaken for `master` or `remoteCheck/` (`Master`,
`origin/master`, `remotecheck/x`), a name with unusual characters, and a push it
cannot read, such as one whose source contains spaces. A push with nothing to
send fails with "nothing to push".

The orchestrator lands beads with `land-bead-remote.sh`, which does the three
steps below, and uses `land-bead-batched.sh` (laptop tests) only for a commit that
changes the check itself. Both are on the laptop, not in Git. By hand:

1. **Ask.** `git push origin HEAD:refs/heads/remoteCheck/<name>`.
   Nothing deploys or lands from `remoteCheck/**`, so this push needs no result.
   It starts `.github/workflows/changed-tests.yml`: a standard runner with its
   own Postgres, migrated and seeded like `test.yml`.
2. **Run.** `scripts/preflight/remote-run.mjs` runs what
   `scripts/preflight/remote-selection.mjs` selects: every changed test file (no
   cap), the related tests `changed-checks.mjs` picks (by name, capped; readers of
   a changed picture, model or other file, tests that read a changed code file by
   its name, and importers of changed code, not capped: `related-tests.mjs`;
   everything under `frontend/public` counts as a file that is read), the bay-breed test, and the migration parity and replay tests when breed data or a
   migration changed. Up to 50 test files run in one job. A commit with more is
   split into parts of at most 50, one job each, side by side, because hundreds
   of files do not fit one job's 90 minutes (Equoria-nflo6); the first job,
   "Plan the parts", works out how many. Backend files run one at a time within
   a job. Only when every file of its part is reported and every test in it ran
   and passed does a job upload an evidence file naming the commit, the master
   tip, the part and each test file. A skipped or filtered-out test fails the
   run.
3. **Verify.** `node scripts/preflight/remote-verify.mjs --wait-minutes 110`
   waits and decides; the hook asks the same question again, once, when master
   is pushed. It selects and splits the tests again on the laptop, from the commit,
   and requires each part's own evidence, listing exactly the files of that part,
   so together the parts ran every needed file once. While waiting, a network or GitHub error is asked
   again; one that is still there at the end of the wait blocks. Lines starting
   `NOT RUN` name changed tests this check does not cover.

**What blocks:** no run for this exact commit and workflow file; a run that is
queued, running, cancelled, skipped, timed out or failed; a newer run that is not
green; a pull-request or fork run; a missing, extra, repeated or unfinished part;
a skipped or missing test step; missing or
expired evidence (kept 7 days), or evidence from another commit, run or attempt;
a master that moved since the tests ran; a needed test file that did not run, or
in which any test was skipped; a test file listed twice or in another part; and
any error while asking GitHub. "Re-run failed jobs" does not help: the parts that
passed then belong to the earlier attempt. Use "Re-run all jobs" or push again.

**A commit that changes the check itself** must land with local tests
(`EQUORIA_CHANGED_TESTS=local`), because its own edited copy would be judging
it. The one list of such files is `scripts/preflight/check-definition.mjs`: the workflow, the hook,
`scripts/preflight/`, every Jest, Vitest, Vite, PostCSS, Tailwind and TypeScript
configuration, the test setup files and what they import, any `__mocks__` or
`node_modules` entry, and `.gitattributes`, `.npmrc` and `.env` files. One
import is left out on purpose: the frontend setup loads
`frontend/src/lib/api/leaderboards.ts` (and what that imports) for the names of
the leaderboards; it is game code, so a change to it does not block. A
`package.json` or lock file counts too, unless the change is only ordinary
dependencies: scripts, any other field, a test tool (Jest, Vitest, Vite, jsdom,
MSW, Storybook, Testing Library) or a package from outside the npm registry
blocks. Two places check it, and they are not equally strong:

- The landing script (`land-bead-remote.sh`, on the laptop, not in Git) runs
  master's copy of the list from outside the branch, so a branch cannot edit its
  way past it.
- The hook and `remote-verify.mjs` run the branch's own copy. They stop an
  ordinary edit, but on a push by hand a commit that also edits the list or the
  verifier could remove the block. Land through the script.

**Security.** The repository is public. The workflow starts only on a push to
`remoteCheck/**`, which needs write access; it has a read-only token, no
secrets, and throwaway test credentials. Never add a pull-request trigger to it.

**Not proved here,** as with the local run: Playwright, `*.perf.test.mjs`,
related tests over the cap, tests of a code file that more than 40 tests load
(printed as a hub), tests that reach the change through a longer chain of
imports or by scanning folders of code, and tests that read a code file under a
name built at run time. The full gate on master still covers them. Evidence is written by the
branch's own run, so it guards against mistakes, not against someone with write
access who sets out to forge it.

Delete the request branch afterwards:
`gh api -X DELETE repos/machsheltie/Equoria/git/refs/heads/remoteCheck/<name>`.

## One session per checkout (Equoria-9ai5g)

Two Claude sessions in one working tree is a fourth shared mutable resource,
and the worst of them: one session's `reset`, `checkout --`, `stash` or branch
move destroys the other's unpushed work, and one session's in-progress commit
silently becomes an ancestor of the other's push. On 2026-09-11 that nearly
sent a half-finished revert to `master` inside an 80-commit push; nothing
detected it, an unrelated `git merge` refusal did.

The owner's ruling was to DETECT, not prevent. `scripts/session/session-guard.sh`
implements it:

| When          | Entry point                      | Behavior                                                                                                                                                                                                                        |
| ------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session start | `bash scripts/session/claim.sh`  | Claims the checkout. Reports a live foreign claim with its age and tells you to use a worktree. Always exits 0.                                                                                                                 |
| Commit        | `.husky/pre-commit` (first line) | Refuses when the claim belongs to another live session **and** this commit stages paths that session's snapshot did not contain. Staged paths that were all in its snapshot produce a warning instead.                          |
| Push          | `.husky/pre-push` (first check)  | Judges the refs on stdin, not `HEAD`. Refuses when the claim is foreign and live **and** the pushed commits touch paths that session never had dirty, or when the pushed commits carry more than one author/committer identity. |

**It catches one direction, not two.** The guard bites at the non-holder's
pre-commit and at the non-holder's push. A push by the session that _holds_ the
claim is checked only for differing author/committer identities — and every
session here commits as the same git user — so the holder pushing a branch that
already contains another session's commit is **not** caught at push. It is
caught earlier, when that other session tried to commit into the tree. The two
hooks are not two layers over the same direction.

The claim lives in `"$(git rev-parse --git-dir)"/equoria-session.json` — inside
the git directory, so it is never tracked and never appears in the working
tree. For a linked worktree that path is the worktree's own private gitdir, so
each worktree carries its own claim. That is the point: separate worktrees are
the fix, not the failure.

- Session identity comes from `EQUORIA_SESSION_ID`, else `CLAUDE_CODE_SESSION_ID`
  (Claude Code exports it into hook processes), else `CLAUDE_PID`. With none of
  them the token falls back to a parent pid, which git changes on every hook
  run — so that case is marked **weak** and the guard only warns, never
  refuses. A plain `git commit` by a human with no Claude environment is never
  blocked, and a claim written weakly is taken over silently.
- A claim is stale when the process that made it (`CLAUDE_PID`, recorded in the
  claim) is gone, so a restarted session takes the tree over automatically
  rather than being locked out. When liveness cannot be determined the claim
  expires after 2h; a claim whose process is provably alive expires after 8h.
  Takeover is always a warning, never a refusal.
- A corrupt, empty or truncated claim file is reported by name, rewritten, and
  the operation proceeds. It never refuses on behalf of a session it cannot
  name.
- Every refusal is overridable with `EQUORIA_SESSION_OVERRIDE=1` and prints what
  it found first. It is never silent.
- No-op under `CI=true` or `GITHUB_ACTIONS`. Cost measured on Windows Git Bash:
  ~0.5s pre-commit, ~0.2s pre-push.
- `sh scripts/session/session-guard.sh status` prints the current claim, whether
  it is yours, and whether it is stale.

To claim automatically, add this alongside the existing `SessionStart` hooks in
`.claude/settings.json`:

```json
{
  "hooks": [
    { "command": "bash \"$CLAUDE_PROJECT_DIR\"/scripts/session/claim.sh", "type": "command" }
  ]
}
```

What it cannot see: a push by the claim holder carrying another session's commit
(above); work committed before any claim existed; two sessions that share one
session token; any session with no identity in its environment; and destruction
rather than creation — `git reset --hard`, `git checkout --`, `git stash` and a
branch force still discard the other session's uncommitted work silently, and
no hook exists for them.

## Test-run logger output (Equoria-xnph5)

Under `NODE_ENV=test` the winston Console transport in `backend/utils/logger.mjs`
is muted, so expected-failure tests (login errors, aborted purchases) no longer
bury real failures in CI shard logs. Transports a test attaches itself (Stream
capture, as the logger and redaction tests do) still receive every line.
Set `EQUORIA_TEST_LOGS=1` to see the lines while debugging, for example
`EQUORIA_TEST_LOGS=1 npm run test:backend:targeted -- <path-to-test>`.
Development and production logging are unchanged.

## Pre-push candidate validation (Equoria-hqrqk)

The pre-push gate tests the working tree of the checkout it runs in, while git
publishes the commits named on the hook's stdin. `.husky/pre-push` captures
that stdin once and replays it to the session guard and to
`scripts/preflight/candidate-state.mjs`, which runs before the doctrine checks
and again after the changed-file checks:

- **Before:** refuses when a pushed commit is not the checked-out `HEAD`, when
  a file under a code root (`backend/`, `frontend/`, `packages/`, `scripts/`,
  `tests/`, `samples/`, `config/`, `utils/`, `plugins/`, `.github/`, `.husky/`
  and the root manifests and gate configs) is modified, staged or untracked,
  or when the remote tip is not an ancestor of what is pushed (git would reject
  it after the gate ran). Fails closed on any git error.
  `EQUORIA_PUSH_ALLOW_NON_FF=1` allows a deliberate non-fast-forward only, and
  never on `master`: landed commits are not rewritten, so rebase or land a
  revert (Equoria-eq9sv).
- **After:** re-reads `HEAD` and tracked files, so a green result is never
  attached to a tree edited while the checks ran. Untracked artifacts the suite leaves
  behind are tolerated here.
- **Not refused:** differences outside the code roots (docs, `EquoriaBible/`)
  print a note. At least one backend test reads a file under
  `EquoriaBible/RelevantFiles/`, so a modified bible file can still change a
  verdict; this is a stated gap, not a guarantee.

Admission is separate. The hook's changed-file checks wait for an idle machine
by counting test processes (above). A manual `npm run test:backend:full` takes
the lock in `backend/scripts/gate-lock.mjs`, whose scope limits are documented
in that file; the hook does not take that lock, because a changed sentinel that
starts the sharded runner would then deadlock against it.

## Backend sampling and coverage (Equoria-6w2ir)

Run 49052763051 hit the 30-minute limit on shard 2 after just 28 of 164 breed
sampling suites, which used 2,618 worker-seconds for about 24.6 million draws.
At 7692fa0fd, the suites declared about 80 million draws. The CI matrix
splits the direct `modules/horses/__tests__/*CoatColors.test.mjs` suites by
the first three letters of the breed name, case-insensitively, with the last
range also taking any other prefix. The ranges are weighted by measured suite
time, not by letter or suite count: names starting A–C alone cost about as
much as K–Z. Rebalance whenever a shard's job time passes about 20 minutes
(the job limit is 30). Run 49406392457 had shard 4 (A–C) at 1,595 s of Jest
time and 27.5 minutes of job time; a few more breeds in A–C pushed run
49444737502 past the limit (Equoria-2qejr). The first seven-shard split then
put the slowest breeds (camargue, belgianRidingPony, angloArabian, auxois)
and the short tests together on shard 1, which hit the limit in runs
49516363426 and 49518795742. The eight-shard split passed in runs 49537995650
and 49540731726, but the same shard took very different times on different
runners (shard 8: 912 s and 1,655 s of Jest time for identical suites, shard 6:
1,505 s and 801 s), and shards 6, 7 and 8 reached 26, 23 and 28 minutes.

Equoria-w6a5p: the twelve-shard split was already at its limit. Quality Gate run
50423688518 (7b20a0582) cancelled shard 6 at the 30-minute limit, and shards 5 and 8
took 22.6 and 25.5 minutes; run 50428393602 had shards 5, 6 and 7 at 25.4, 27.7 and
25.8 minutes, and run 50308592012 had shard 12 at 23.4. Job time of the same shard
differed by up to 1.7 times between runners (shard 1: 12.0 and 19.3 minutes for the
same suites), so a shard planned for 20 minutes on a typical runner can still pass 30
on a slow one. Breed coat suites keep landing (Novoalexandrian, Soviet Heavy Draft,
Marwari, Vyatka, Shire, with Kiso and Sorraia pending), each 140 to 400 s on CI.

Measured job times before the change:

| Shard | Old range / work       | Run 50423688518 job | Run 50428393602 job | Run 50308592012 job |
| ----- | ---------------------- | ------------------: | ------------------: | ------------------: |
| 1     | aaa–baq, tests/        |            19.3 min |            12.0 min |                     |
| 2     | integration + modules  |            18.1 min |            15.4 min |                     |
| 3     | serial tree suites     |             9.8 min |             9.8 min |                     |
| 4     | bar–bot, staff         |            16.8 min |            20.5 min |                     |
| 5     | bou–com, grooms, users |            22.6 min |            25.4 min |                     |
| 6     | con–geq, competition   | cancelled at 30 min |            27.7 min |            21.5 min |
| 7     | ger–keq                |            19.3 min |            25.8 min |                     |
| 8     | ker–meq, eight modules |            25.5 min |           cancelled |            18.2 min |
| 9     | mer–ork                |            19.3 min |           cancelled |                     |
| 10    | orl–rur                |            20.3 min |           cancelled |                     |
| 11    | rus–tok                |            17.0 min |           cancelled |                     |
| 12    | tol–zzz                |            25.3 min |           cancelled |            23.4 min |

The model, fitted on the job logs of those runs (per-suite times are the mean over every
log that printed them; Jest prints a time only for suites over 5 s, so unprinted suites
count 3 s; the six suites with no CI time yet count 280 s each): Jest time is 0.51 times the
summed breed-suite times, plus a fixed part for the module groups that share a shard
(grooms and users 108 s, competition 165 s, staff 225 s, the eight lighter modules 228 s);
the job adds about 1.4 minutes of setup. This reproduced the measured Jest times of the
sampling-only shards within 2 percent (shard 7: 0.51 times 2,147 s = 1,095 s against 1,096 s).

The eighteen-shard split below replaces the twelve-shard one (Equoria-w6a5p). The ranges
are the best sixteen-way division of the 257 breed suites (the sum of their times is
23,814 s, 0.51 of which is 12,145 s of Jest time) with the module groups placed where they
cost least, so no breed shard is predicted above 15.2 minutes on a typical runner and
none above 19.0 minutes on a runner 1.25 times slower.

| Shard | Breed prefix range | Other work                                                                       | Breed suites | Predicted job time | At 1.25x |
| ----- | ------------------ | -------------------------------------------------------------------------------- | -----------: | -----------------: | -------: |
| 1     | aaa–auu            | `tests/` (not integration), seed, scripts, models, eslint-plugins, grooms, users |           30 |           15.2 min | 19.0 min |
| 4     | auv–boq            | none                                                                             |           19 |           14.6 min | 18.3 min |
| 5     | bor–cat            | none                                                                             |           21 |           14.9 min | 18.7 min |
| 6     | cau–dol            | none                                                                             |           24 |           15.0 min | 18.7 min |
| 7     | dom–gak            | none                                                                             |           16 |           15.2 min | 19.0 min |
| 8     | gal–ham            | competition                                                                      |           15 |           15.2 min | 19.0 min |
| 9     | han–kem            | none                                                                             |           19 |           15.2 min | 19.0 min |
| 10    | ken–mam            | none                                                                             |           14 |           15.1 min | 18.9 min |
| 11    | man–meq            | none                                                                             |            9 |           14.5 min | 18.2 min |
| 12    | mer–noq            | none                                                                             |           21 |           15.2 min | 18.9 min |
| 13    | nor–pem            | staff                                                                            |           11 |           15.1 min | 18.8 min |

The rows for shards 14 to 18 were superseded by Equoria-cecf7; their ranges are below.

Shard 2 (integration tests, the remaining modules and the quiet timing suites) was unchanged
at about 16.4 minutes predicted (18.1 minutes on the slowest measured runner); shard 3
(serial) takes about 10. One more 250 s breed suite adds about 2 minutes to whichever shard
it lands in. Rebalance again when a shard passes about 20 minutes on a typical runner, or
any shard lands at 25 minutes or more: move a coat boundary from the heaviest shard toward
a lighter neighbour first, and add a shard only when the ranges cannot fit. The boundaries
sit at the first prefix of each range, so a new breed lands in the range its first three
letters fall in; shards 4, 5, 6 and 7 have the most room
(Equoria-cecf7 predictions). Nineteen shards run eight at a
time (Equoria-2rtli; two before). The repository is public and the plan allows 20
concurrent jobs. A push to `master` starts other jobs in this and other workflows: up to
11 were still running as the shards started (12 gate runs sampled 2026-12-21), plus the fifth,
sixth and seventh frontend shards added since (Equoria-peyl9, Equoria-vf5xx,
Equoria-gfhcu), plus two
from the path-filtered cookie authentication workflow, which runs its four jobs in two
pairs. The worst case is therefore 24 jobs, or 25 with a changed-tests run
(Equoria-0frao): GitHub queues the ones over 20 until a job ends. About three minutes
later four were left. Each shard repeats about 1.4 minutes of setup.

To rebalance, change the range starts in the shard patterns of `test.yml`
(each range ends one prefix before the next one starts), keep shard 18 as the
last range, and update the same boundaries in `backend/__tests__/ciBackendShards.test.mjs`.
`check-ci-shard-exclusivity.mjs` proves every suite lands in exactly one shard
(2,290 Jest files, 19 shards, 0 overlaps, 0 uncovered).

Equoria-cecf7 (this replaces the shard 2 and 14-18 figures above): gate run 51241924419
(503af606c) passed with shard 2 at 24.9 minutes and shard 16 at 20.4. Per-file times from its
memory records (below) showed both held many files, not one slow one: the longest file took
148 s. The same shard differed by up to 1.8 times between that run and two earlier ones.

Three groups of `modules/horses/__tests__/` suites that are not breed sampling moved off shard 2:

| Shard | Group                                                    | Files | Work in that run |
| ----- | -------------------------------------------------------- | ----: | ---------------: |
| 4     | `*ShadeStreams`, `*ShadeFamilies`, `*ShadeColors` suites |     5 |            403 s |
| 5     | the other suites not named `.integration.test.mjs`       |   151 |            368 s |
| 11    | `.integration.test.mjs` suites starting a-e              |   154 |            331 s |

`foalingJob` and `enhancedMilestoneEvaluationTest` take the game-wide lock exclusive and stay
on shard 2. Shards 4, 5 and 11 run without `CiSamplingSequencer`, since none of the three groups
had an exclusive suite when they moved. The pattern keeps only the two named above on shard 2: an
exclusive suite added to a moved group later waits for the other worker's current file.

Three coat ranges moved: shard 14 is now pen-saq, 15 sar-sph, 16 spi-tuq, 17 tur-wid and
18 wie-zzz plus other names
(any name with a character outside a-z among its first three). Predicted job minutes on the runner
speeds of that run, with the
coat suites of breed batches 3 and 4 counted at 150 s each: shard 2 15.8, shard 16 15.2, and no
shard above 15.9. A new `breedColorBatch*.integration` suite now lands on shard 11.

Equoria-d3n1k (this replaces the shard 1, 3-7, 12-14 and 16-18 figures above): over 14 gate
runs of 2026-12-28 and 29 shard 5 averaged 20.0 minutes (23.4 at most), shard 3 18.7 (22.4)
and shard 18 16.0 (18.4). No single file was the cause: shard 5 held 219 files and shard 3 389. The longest file, `kentuckyMountainSaddleCoatColors` at about 450 s, sits on shard 10
(11.1 minutes) and was not split. Run 52372169827, cancelled at 30 minutes, was a different
fault: its checkout step alone took 25 minutes 33 seconds, which no balance prevents.

| Change                                                                                  | Files |
| --------------------------------------------------------------------------------------- | ----: |
| New serial shard 19: `backend/__tests__/{integration,jobs,middleware,helpers,scripts}/` |    73 |
| Other horses suites leave shard 5: names a and c-f to shard 6                           |    94 |
| ... names b to shard 7                                                                  |    21 |
| ... all other names to shard 12                                                         |    74 |
| Coat ranges: shard 4 now starts at arg (was auv)                                        |     4 |
| Coat ranges: shard 14 now starts at pfa (was pen)                                       |     5 |
| Coat ranges: shard 17 now starts at uaa (was tur)                                       |     3 |
| Coat ranges: shard 18 now starts at wif (was wie)                                       |     1 |

The coat ranges are now 1 aaa-arf, 4 arg-boq, 13 nor-pez, 14 pfa-saq, 16 spi-tzz, 17 uaa-wie
and 18 wif-zzz plus other names; the other ranges did not move. Modelled from per-file times of
six runs, no shard averages more than about 14.5 minutes (shard 19 about 6), and on a runner at
the 90th percentile of slowness none passes 18. These are estimates until two master runs
confirm them. Shards 3 and 19 are both serial, each with its own checkout and database, so a
suite that plants files cannot meet one that scans the tree. Shards 6, 7 and 12 run without
`CiSamplingSequencer`; none of the moved suites is exclusive.

To measure again, download a run's `backend-memory-shard-*` artifacts and take each file's
setup-to-teardown time (`gh run download <run> -p 'backend-memory-shard-*'`). That covers every
file, not only the slow ones Jest prints, and the union of `testPath` values is the list of files
that ran.

After the breed split, shard 2 took 1,704 seconds in run 49058834011 and
timed out in run 49092763666. The matrix now pairs breed batches with
modules under `backend/modules/<domain>/`, including nested
`__tests__` directories. Shard 13 takes staff except for the ticket
target checks described below. Shard 1 takes grooms and users, and
shard 8 takes competition (Equoria-w6a5p moved these from shards 4, 5 and 6). These 305 suites accounted for about
1,005 worker-seconds in the first run. For future rebalancing, compare job
durations with per-worker intervals between suite teardowns in the memory
records below. Two workers can run at once, so their summed time exceeds
elapsed time.

Run 49097170493 reached the 30-minute limit on shard 4 after 61 of 114
suites. The exclusive `staffTimeBackWeeklyRewardOwed` suite took 252.1 s
and overlapped 249 s of the 252.8 s `belgianRidingPonyCoatColors` suite
on the other worker. The shared game-wide lock can make exclusive suites
wait. These intervals do not measure lock wait time.

Shards 1, 8, 13 and 18 use `backend/tests/config/CiSamplingSequencer.mjs` in the same
Jest coverage run. It queues exclusive module suites first, other module
suites next and direct breed sampling last, keeping Jest's order within
each group. With a fresh cache, `--listTests` moved shard 4's first breed
from position 7 to 55, after all 21 exclusive and 33 other staff suites.
This controls queue order only. Workers can overlap at group boundaries,
and runner speed still affects whether the job finishes in time.

In run 49103370819, `staffTicketRecipientsAuthz` and `staffTicketTargetsAuthz`
ran concurrently on shard 4 (now shard 13). The first suite files tickets that notify
every current resolver. The second checks that rejected requests write
nothing. Its admin received two extra notifications while the ticket and
log counts stayed unchanged. CI now runs only one staff suite on shard 3,
`modules/staff/__tests__/staffTicketTargetsAuthz.integration.test.mjs`.
This keeps its database separate from ticket writers on shard 13.

Shard 2 keeps `tests/integration/`, the remaining parallel module suites
and a separate pass for its quiet timing suites. Shards 3 and 19 run the
suites that modify or scan the tree, one suite at a time. At most eight
matrix jobs run at once, each on its own runner and database, with at
most two Jest workers per job. `check-ci-shard-exclusivity.mjs` checks
the full tracked inventory for overlaps, gaps and the exact quiet selection.

Among the backend shards, shard 3 alone checks out full commit history, without
old file contents (`fullHistory: true` in the matrix; Equoria-6ywww), because the
two-deploys suite reads it. The Security Gate runs that suite too and checks out
the same way. `ciBackendShards.test.mjs` fails if the suite file moves, if it
moves to a shard without the flag, or if a workflow job that starts backend tests
is not on its list.

Each job must upload `coverage-shard-<n>`. Coverage Gate downloads those
artifacts into separate directories. `backend/scripts/collect-ci-coverage.mjs`
reads the checked-out matrix and requires a nonempty coverage map for
every shard. Only the merged map goes to `nyc report`, which enforces
`backend/.nycrc.json`.

## Frontend shards (Equoria-orvio)

`test.yml` runs the frontend Vitest suite as seven shards
(`Frontend Tests (Shard n)`), each on its own runner with the same two workers
as before. One job had run out of its 15 minutes: Quality Gate run 51143101526
was still logging passing files when it was cancelled. A third of its test time
was one file, `horseStallImage.test.ts`, which decodes every coat painting
pixel by pixel (about four times slower under coverage) and grew with each set
of paintings. A shard cannot split a file, so those checks now sit in
`horseCutOuts.part1.test.ts` to `part27`. A file that reads many pictures should
be dealt out the same way.

`Frontend Tests (Vitest)` is the required check and stands for all seven. It
runs even when a shard fails or is cancelled (`if: always()`, which
`check-critical-jobs-mirrors.mjs` accepts on this job and `security-gate` only). First it runs
`scripts/check-frontend-shards.mjs`, which fails closed unless the matrix
succeeded, every shard sent its results and its list of files, and the lists
together hold every `*.test.*`, `*.spec.*` and `*.stories.*` file git tracks
under `frontend/src` exactly once, at this commit.

That file comparison is there because a shard can pass while leaving files out.
`RequireAllProjectsReporter` (Equoria-bnwip) stands down inside a shard, and
the merge only asks that each project ran something in one of the seven. Each
shard writes its list with `frontend/src/test/shardFilesReporter.ts`. The check
lists the expected files from git, not from Vitest, so it cannot repeat what
Vitest dropped. A new kind of test file, or a new Vitest project, has to be
added to the patterns in the script; until then the check is red.

The job then merges the results (`vitest --merge-reports`), which gives the one
`frontend-coverage` artifact. No frontend coverage thresholds are set today. One
added to `vitest.config.ts` would also apply to each shard's partial coverage,
so switch it off on the shard command then and leave it to the merge step.

"Re-run failed jobs" is safe to use here. A shard that is not run again keeps
the result and list its earlier attempt uploaded, and GitHub's download action
reaches them: "By default with no token specified, the action will only be able
to download from the current workflow run and any previous run attempts"
([GitHub Blog, Get started with v4 of GitHub Actions
Artifacts](https://github.blog/news-insights/product-news/get-started-with-v4-of-github-actions-artifacts/)).
No re-run of these jobs has been tried here yet. If an earlier upload were not
reachable, the check would fail on the missing file, not pass; "Re-run all jobs"
then makes every file again.

Add a shard when one passes about 8 minutes: change the matrix list and the
count on the check's command line together
(`backend/__tests__/ciFrontendShards.test.mjs` holds them equal). The fifth was
added when shard 2 of four took 9.3 minutes (run 51482537946), the sixth when one of
five reached 7.3 in gates 51563434454 (shard 2) and 51555251783 (shard 4) (Equoria-vf5xx),
the seventh when shard 4 of six took 8.7 in gate 52413835754 (Equoria-gfhcu).
Whole job, in minutes, over six shards (run 51585375308):

| Attempt | 1   | 2   | 3   | 4   | 5   | 6   |
| ------- | --- | --- | --- | --- | --- | --- |
| 1       | 3.9 | 5.3 | 3.7 | 3.1 | 5.6 | 5.4 |
| 2       | 5.4 | 5.3 | 3.6 | 4.3 | 4.4 | 3.4 |

Vitest deals files out by a hash of their path and cannot weigh them, so the shards
stay uneven: each of the 27 `horseCutOuts` parts takes about as long as thirty
ordinary files, and where they land changes whenever a test file is added or removed.
Runners differ too: shard 1 of five took from 2.8 to 4.4 minutes of Vitest in four gates.

## Security suite parts (Equoria-z0zk2)

The security suite (`backend/jest.config.security.mjs`) took 12 to 19 minutes in
one job with a limit of 20, and run 52351321161 was cancelled at the limit after
its last test file had passed. `test.yml` now runs it as two parts side by side
(`Security Tests (Part n)`), each on its own runner and database with the same
two workers. Jest's `--shard` deals the files out by a hash of their path.

`Security Gate` keeps its name and stands for both parts; the Beta Readiness Gate
and the Deployment Gate wait for it. It runs even when a part fails, is cancelled
or is skipped (`if: always()`), and first runs
`backend/scripts/check-security-parts.mjs`, which fails unless the parts ended
`success`, both sent their results, together they ran every file the config
selects exactly once and every test in it (a skipped, `.only` or todo test
fails it), each part's coverage file equals the coverage map inside its own
results, and their merged coverage meets the config's
`coverageThreshold`. A part sees only its share of the coverage, so the parts
switch the thresholds off on the command line and this is the only place that
judges them. The check knows percentage limits on single files; a `global` or
folder threshold added to the config fails it until it is taught. The allowlist
sentinel and the two dependency audits then run in the same job.

Add a part when one passes about 12 minutes: change the matrix list and the count
on the check's command line together (`backend/__tests__/ciSecurityParts.test.mjs`
holds them equal).

## Browser test shards (Equoria-obet7)

`test.yml` runs the main Playwright suite as eight shards (`E2E Tests (Shard n)`),
each on its own runner with its own database, backend and frontend, one worker
and the same retries as before. One job had outgrown its 30 minutes: run
51480178492 was cancelled with all 604 browser tests (27.2 minutes) and all 19
accessibility tests (1.7 minutes) green. The accessibility suite runs whole,
once, on shard 1. A shard may take 20 minutes.

Four shards in turn outgrew that limit (Equoria-rtofe): in run 52733235276 shard 2
was cancelled at 20 minutes with 289 of its 295 tests passed and none failed.

Five shards then ran out of room (Equoria-phzdp): in run 52833807046 shard 1 was
stopped at 20 minutes with every finished test passing. Its setup took 7 minutes
instead of the usual 2 to 3, because Ubuntu's package mirror crawled inside
"Install Playwright browsers" (seen on 2 of 35 machines), and the suite had also
grown (972 to 1,036 tests in one day). So a shard's tests must leave room for that
setup: its test step stays near 9 minutes.

Test step per shard in minutes under eight shards, weights `3:13:8:20:11:16:16:13`,
shard 1 with the accessibility suite (about 7 minutes). Worked out from the time of
each test in seven gates of 2026-12-30; these are the two slowest of them.

| Run         | 1   | 2   | 3   | 4   | 5   | 6   | 7   | 8   |
| ----------- | --- | --- | --- | --- | --- | --- | --- | --- |
| 52823290285 | 7.2 | 7.7 | 7.9 | 8.4 | 7.7 | 8.5 | 6.8 | 8.4 |
| 52833807046 | 8.4 | 8.3 | 7.7 | 7.9 | 7.4 | 7.3 | 5.9 | 7.5 |

A job adds 2 to 3 minutes of setup to its test step, 7 when the download stalls.
The weights matter as much as the number of shards: the slow specs sit together,
and shard 1 also carries the accessibility suite. Every shard has its own
database, backend and frontend, so shards share nothing.

**How the tests are dealt out.** Playwright cuts the suite, in its own order,
into eight consecutive pieces (`--shard`). Its order is the files in name order,
except that each file with worker fixtures of its own comes after all the others.
A `serial` group is never cut. Any other file can be, between two tests: a `beforeAll` then runs again on the next shard,
but what an earlier _test_ left behind is gone. So a test may rely only on its own
steps, its `beforeAll` and the global setup; tests that build on each other go in
`test.describe.serial`. A test that is suddenly red after a shard boundary moved
is usually breaking this rule. `PWTEST_SHARD_WEIGHTS` on the
shard job gives each shard its share of the tests; the shares are parts of their
sum. Playwright does not document that variable. If an upgrade drops it, the cut
is even again: slower, still complete.

**The result.** `E2E Tests (Playwright)` (job `e2e-tests`) stands for all eight, and
Deployment Gate waits for it. It runs even when a shard fails, is cancelled or is
skipped (`always()` around the shards' own condition, which
`check-critical-jobs-mirrors.mjs` requires on this job). It asks Playwright for the
unsplit list of tests, and `scripts/check-e2e-shards.mjs` fails unless the matrix
succeeded, every shard and the accessibility suite sent a report, and those
reports hold every listed test, run and passed, exactly once. A skipped test
therefore fails it. Every spec file git tracks under `tests/e2e`, except
`readiness/` (its own gate) and `baseline/` (a screenshot tool), must be on the
list. Its log gives each shard's test count and minutes. Each shard uploads its
own `playwright-report-<n>`, the accessibility one inside shard 1's.

**When to change it.**

- One shard's job passes 14 minutes while another is under 10: move the weights.
  The minutes per shard are in the result job's log. Work them out from the time of
  each test in the latest gates' `e2e-results-<n>` artifacts, never from an older
  table: weights are shares of the test count, and new specs move every boundary.
- One passes 14 minutes and the shards already take about the same time: add a shard. Change the
  matrix list, the weights (one per shard) and the count on the check's command
  line together; `backend/__tests__/ciE2eShards.test.mjs` holds them equal.
- Make the same change to Burn-In, below. `ciBurnInShards.test.mjs` is red until you do.
- A shard whose "Install Playwright browsers" step took more than a minute says
  nothing about the weights: judge it by another run.
- Never raise the time limit instead.

## Weekly Burn-In shards (Equoria-peyl9)

The scheduled run on Sunday also runs the browser suite three times over, to find
tests that only sometimes fail. One pass had grown to about 27 minutes, so three
no longer fitted the 60 minutes of one job. `Burn-In (Shard n)` deals the tests out
exactly as the browser shards do (same count, same weights), and each shard runs
its own part three times in a row against one database. It stops at its first failed
pass. Shard 1 then runs the backend integration suite three times. The
accessibility suite is not part of Burn-In, as before the split.

Worked out from the same runs as the browser table: one pass takes 1.0 to 1.3
minutes on shard 1 and 5.6 to 8.5 minutes on shards 2 to 8, so those jobs take
about 19 to 28 minutes.

Every pass uses the database the passes before it left. A test can therefore fail from
the second pass on because of what a later test in the same shard left behind, and never
fail in the browser job.

Two shards run at a time (`max-parallel: 2`), so eight shards take about an hour and
a half from start to finish. The weekly run and a normal gate each use eight runners for
backend shards, and the account allows 20 jobs at once: two leaves room for a push
made at the same moment. Nothing waits for Burn-In except its own result and
Critical Jobs Ran.

`Burn-In (Flaky Detection)` (job `burn-in`) is the result. It runs even when a shard
fails, is cancelled or is skipped, and `scripts/check-e2e-shards.mjs`, given the
number of passes, fails unless every pass holds every browser test, run and passed,
exactly once. Critical Jobs Ran watches both jobs on the weekly run.

Playwright retries a failed test twice in CI (`playwright.config.ts`), in Burn-In as
in the browser job. The browser job accepts a test that passes on a retry. Burn-In does
not (Equoria-vf5xx): its script sets `PW_FAIL_ON_FLAKY=1`, which switches on Playwright's
`failOnFlakyTests`, so the pass fails and its shard stops there. The result job names the
test, as `passed only on a retry`; the shard's log has the error of the first try. Fix
the test or the bug it found; do not unset the variable. Proven in run 51585375168 with
a planted test that failed once.

When a shard's job passes 45 of its 60 minutes, add a shard to both jobs. The browser
job's own rule (14 minutes) asks for one sooner.

## Backend memory records (Equoria-8yra7)

Backend Tests shard 2 once failed a 1.5 GB RSS check that the Windows laptop
(Node 24) cannot reproduce, so every CI backend run records its own memory.
When `CI` is set, `PrismaCleanupEnvironment` calls
`backend/__tests__/helpers/ciMemoryRecorder.mjs`, which appends one JSON line at
each test file's setup (after the per-file garbage collection) and at its
teardown to `backend/test-results/memory-<pid>.jsonl`, one file per Jest
process. It never throws into the run and does nothing outside CI.
`test.yml` uploads the files on every shard run, green or red, as the artifact
`backend-memory-shard-<n>` (7 days).

Each line: `time`, `pid`, `phase` (`setup` or `teardown`), `testPath`, and bytes
for `rss`, `heapUsed`, `heapTotal`, `external`, `arrayBuffers`, plus on Linux
`VmRSS`, `VmHWM`, `RssAnon`, `RssFile` from `/proc/self/status`.

To read it, download the artifact from the failed run and look at one pid's
file in time order. `RssAnon` rising while `heapUsed` stays flat is native or
malloc memory (Prisma engine, glibc arenas), not a JS leak. `heapUsed` rising
is retained JavaScript. A `teardown` line minus the same file's `setup` line is
what that file itself grew by; a `setup` line minus the previous file's `setup`
line is what it left behind. To list the lines in order:

```bash
cat memory-*.jsonl | jq -s 'sort_by(.pid,.time) | map({testPath,phase,rss,heapUsed,RssAnon})' | less
```

## Busy screen speed check (Equoria-y1ntp)

Owner ruling Q-DESK-934: the stable, the horse page and the show list are ready in
about one second on ordinary home internet, and a 100-horse stable is no slower
than a small one. `backend/__tests__/busyScreens.perf.test.mjs` checks it in
`test.yml`'s Performance Tests job, which does not block a deployment and is not
part of pre-push.

**Before a release,** read that job for the exact commit:
`gh workflow run test.yml --ref <branch>` (a push to `master` already runs it),
then `gh run view <id>`. Its log prints each screen's time, database statements
and kilobytes for players with 1, 5 and 100 horses.

It fails when a screen takes more than 1,000 ms (server time, plus 50 ms for each
round of requests, plus the bytes sent at 25 Mbit/s), when the 100-horse player
needs more database statements than the 1-horse or 5-horse player, or when a
screen is more than 250 ms slower for 100 horses than for 5. It does not see
drawing, pictures, the size of the page's own code, or Railway's speed; the
stable page's drawing is timed in a real browser by Equoria-7ho8q.6.10's check.

Fix a slow or growing read; never raise a limit. When a page starts to ask for
something else, change the table at the top of the file with it.

## Railway invariant

`.railway/railway.ts` (Railway Infrastructure as Code) owns the production build, start, healthcheck and restart policy. The builder is Railpack (native Node build, no repository Dockerfile since 2026-09-30, Equoria-6q7cf); its `buildCommand` is `npm run build:production`, the same fail-fast command the CI `production-build` job runs, and the start command uses repository-relative paths because Railpack runs it from the app directory. The backend serves `frontend/dist` directly; nothing is copied into `backend/public`. Known CLI quirk (5.58.0): the plan renders `builder: 'RAILPACK'` as `null` and the apply treats null as no change, so the file keeps the plan clean but cannot move a service off `DOCKERFILE`; that switch is an `environmentPatchCommit` through `railway api` (the exact command is in the file's comment), verified by reading `environment { config }`. Railway does not read it at deploy time: a change takes effect only after `railway config plan` is reviewed and `railway config apply` is run against the linked project, so an edit without an apply is drift, not a deployment change. Prisma migration deployment must succeed before the backend starts; a non-zero migration exit must abort deployment. Preserve the direct/pooler URL behavior already encoded there and verify changes against the doctrine check that enforces fail-fast migration startup. The former `railway.toml` (Config as Code) is deprecated by Railway and was migrated on 2026-09-22; do not recreate it.

No document authorizes production deployment, rollback, secret changes, database mutation, branch-protection changes, or external service changes. Those actions require the authority implied by the user's request and must target the exact environment.

## Workflow-change checklist

1. Read every trigger, path filter, permission, environment, dependency, and downstream consumer in the live workflow.
2. Confirm which workflow owns the check; avoid duplicate owners and contradictory gates.
3. Preserve least-privilege permissions and pinned/approved action versions.
4. Use synthetic test secrets only; never print, persist, or upload real secrets.
5. Ensure failures propagate and required artifacts remain available for diagnosis.
6. Run YAML/static validation plus the affected local command and doctrine suite, then verify the change per "Verifying a workflow change before it reaches master" below — both layers, static and dispatch-on-a-branch.
7. Re-check branch-protection or platform configuration separately when it is part of the authorized scope; repository YAML cannot prove external settings.

## Verifying a workflow change before it reaches master (Equoria-axyem.6)

A workflow file is not compiled, not imported, and covered by no test. Its only
execution environment is GitHub Actions on a branch that has a matching trigger
— which, for the push/PR gates, means `master`. That is how the dead
`verify_migration.js` step (a `run:` referencing a file that had been deleted)
executed broken on `master` for 18 days without anyone noticing. Every workflow
edit carries the same exposure. Do both layers below.

### 1. Static — `check-workflows-lint`

`scripts/doctrine-checks/check-workflows-lint.mjs` is a small Node check (owner
ruling Q-DESK-532 A, 2026-12-08: it replaced actionlint, so no external tool is
installed on the laptop or in CI). It parses every `*.yml` / `*.yaml` file in
`.github/workflows/` with `js-yaml`, already a root dependency. It is
auto-discovered by `run-all.sh`, so the pre-push hook and the Doctrine Gate job
already run it. It fails on:

- YAML errors: syntax, duplicate keys, more than one document, a file that is
  not a mapping;
- unknown top-level keys, a missing `on` or `jobs`, an invalid job id;
- unknown keys at job, `strategy` and step level; a job without `runs-on` or
  without a non-empty `steps` list (a job that calls a reusable workflow with
  `uses` may declare neither);
- a step without exactly one of `run` / `uses`, a repeated step id;
- `needs` naming a missing job or the job itself, a `needs` cycle, and a
  `needs.<job>` expression in a job that does not need `<job>`;
- `${{ }}` expression syntax: an unterminated `${{`, an empty expression,
  double-quoted strings, a lone `=`, unbalanced parentheses or brackets,
  dangling operators, unknown functions and unknown contexts. Job and step
  `if:` values are checked as expressions even without `${{ }}`.

It has no allowlist or baseline. A missing `.github/workflows/`, or one with no
workflow files, fails the check (exit 2) rather than passing it vacuously. The
planted-violation tests are `backend/__tests__/workflowFilesDoctrine.test.mjs`;
an alternate repository root can be passed as the first argument to prove a
planted defect without editing the tree.

It does not lint shell inside `run:` blocks and does not resolve action
versions or inputs. It also cannot see a step that references a file which no
longer exists. That is precisely the `verify_migration.js` defect — which is why
layer 2 is not optional.

### 2. Dynamic — run the changed workflow off `master` via `workflow_dispatch`

Workflows that declare `workflow_dispatch:` today: `test.yml`, `ci-cd.yml`,
`codeql.yml`, `security-scan.yml`, `evidence-verification.yml`,
`update-visual-baselines.yml`, `detect-principle6-violations.yml`.

`gh workflow run --ref <branch>` executes **the workflow file as it exists on
that branch**, not the copy on `master`. So a feature branch is a real
execution environment for your edit, with no new tooling, no `act`, and nothing
merged.

```bash
# 1. Publish the branch carrying your workflow edit (never master).
#    The hook runs doctrine and lint, and says the changed tests were not run.
git push origin <your-branch>

# 2. Trigger the edited workflow against that branch.
gh workflow run <workflow-file>.yml --ref <your-branch>

# 3. Watch it. The run appears within a few seconds.
gh run list --branch <your-branch> --limit 5
gh run watch <run-id>            # or poll `gh run list` on an interval

# 4. Read the result, per job.
gh run view <run-id>
gh run view <run-id> --log-failed   # only the failing steps' logs

# 5. Clean up when the evidence is recorded.
git push origin --delete <your-branch>
```

What you are proving is that **your edited workflow parsed, dispatched, and its
steps executed**. A red run is still valid evidence of that, as long as the
failures are pre-existing and you say which. What is _not_ evidence: a green run
of the `master` copy, or a lint pass alone.

If the workflow you changed has no `workflow_dispatch:` trigger, add one
minimally (no inputs, or one optional input) as part of the change. It costs
nothing on push/PR and makes the file verifiable forever after.

### Ordering

Static first (it is seconds and catches most of it), dynamic second, then the
rest of the workflow-change checklist below.

## Deployment-change checklist

1. Read `.railway/railway.ts`, `scripts/build-production.mjs`, health/readiness routes, and affected environment templates.
2. Determine whether the change is backward compatible across old/new application instances and database schema.
3. Apply `docs/migration-deploy-checklist.md` for every dependency-major,
   schema, or data migration, including its additional authentication-sensitive
   checks when that trigger matches.
4. Define an explicit failure/rollback observation before deployment; do not invent unimplemented feature-flag or rollback services.
5. Verify the built artifact and startup path, not only a development server.

Historical CI recovery proposals, readiness reports, generated workflow inventories, and fleet handoffs are evidence only in the archive. They never override live configuration.

## Runtime scaling guardrails

Railway currently starts `node server.mjs` directly; the startup path does not
fork Node cluster workers. `CLUSTER_ENABLED` and `WEB_CONCURRENCY` are signals
consumed by guards, not a complete launcher. Confirm the live startup path
before claiming otherwise. The SSE multi-instance guard
(`backend/utils/sseMultiInstanceGuard.mjs`) therefore treats cluster mode as
present only when one of those two variables is set explicitly; the host CPU
count alone never counts (2026-10-01: the 48-core Railway host produced a false
"cluster mode is active with 48 workers" alert on every deploy until then).

`packages/database/dbPoolConfig.mjs` currently owns Prisma pool defaults and
environment overrides. The production budget is `connection_limit=3` per
process, `pool_timeout=30`, `connect_timeout=30` (`getPoolConfig`; pinned by
`backend/__tests__/dbPoolConfig.test.mjs`). Precedence: a `connection_limit`
already in the `DATABASE_URL` query string wins, then `DB_POOL_SIZE`, then the
default. The runtime `DATABASE_URL` is Railway Postgres
(`${{Postgres.DATABASE_URL}}`), reached directly with no external pooler, and
migrations use the same URL unless `DIRECT_URL` is set
(`.railway/railway.ts`). Three is deliberate (owner ruling
2026-10-26, no added hosting costs; Equoria-cmw85.10): one Railway process
serves requests and nightly jobs from the same pool, and each locked cron job
holds one connection in its advisory-lock transaction for the whole run
(`backend/utils/cronLock.mjs`). Revisit only when real play shows pool waits or
Prisma P2024 errors, and then follow the checklist below.

Every backend process has its own pool, so potential
connections grow with replicas, workers, overlapping deploys, tests,
migrations, administration, and other services. Never derive a safe pool or
replica count from a generic formula or an assumed PostgreSQL maximum.

The SSE event bus is process-local. Multiple serving processes can delay live
events until polling catches up. Cross-process fan-out must be implemented and
verified before multi-process deployment is treated as safe. Also review cron
uniqueness, schedulers, caches, rate limiting, graceful shutdown, and startup
preloads for multi-process semantics.

Before any production capacity change:

1. Measure concurrent demand, transaction duration, pool wait/P2024 errors,
   CPU, memory, and database activity.
2. Confirm the actual database/pooler mode, plan limits, reserved capacity,
   deploy overlap, and operational consumers.
3. Budget connections across every simultaneous process with recovery
   headroom.
4. Resolve or explicitly gate every process-local subsystem, especially SSE.
5. Load-test the proposed topology and verify shutdown, scheduler uniqueness,
   limiting, caches, and saturation behavior.
6. Change configuration, tests, deployment guidance, observability, and the
   rollback value together.

Increasing a timeout does not create capacity. Source, current platform limits,
and measured telemetry outrank every number in prose.
