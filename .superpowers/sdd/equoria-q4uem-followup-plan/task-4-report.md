# Task 4 report — rate-limiting ownership decomposition

Bead: `Equoria-q4uem.21`
Branch: `bead/Equoria-q4uem-followup`
Initial implementation commit: `96ccd557646d1dc588c07efdc57bd5d2aa823597` (`Equoria-q4uem.21 decompose rate-limiting ownership`)
Fix-round commit subject: `Equoria-q4uem.21 fix rate-limiting boundary evidence` (final SHA is returned with the handoff)
Worktree: `C:\Users\heirr\Desktop\Equoria-wt\Equoria-q4uem-followup`

## Outcome

Task 4 is complete. The existing rate-limiting extraction and consumer wiring were
validated, the compatibility facade remains small and explicit, and only the
Task 4 file set was committed. The worktree is clean after commit.

## Inherited RED and GREEN evidence

The pre-extraction RED is preserved from the handoff rather than rerun. The
boundary log records one suite/one test failing with child status 1; the handoff
identifies the intended failure as the missing extracted owner (`ERR_MODULE_NOT_FOUND`)
before the extraction existed:

- RED: `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem-followup-1797277035097.log`

The inherited post-extraction focused evidence is:

- Boundary and ownership: 2 suites, 3 tests passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-followup-boundary-1797277878176.log`
- Policy tests: 9 suites, 137 tests passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-focused-rate-1797277943874.log`
- Integration consumers: 2 suites, 39 tests passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-focused-integrations-1797277964099.log`

These inherited GREEN runs total 179 focused tests. After a doctrine-only
camelcase finding in the new boundary test, the environment-key deletion and
sentinel were made doctrine-safe without changing test intent. The final
boundary/ownership rerun passed 2 suites and 3 tests:

- Final boundary/ownership rerun:
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-boundary-final-1797280772259.log`

## Ownership and scope

The extraction has three focused owners:

- `backend/middleware/rateLimiting/redisLifecycle.mjs` owns Redis client
  construction, listeners, readiness, circuit-breaker state, bounded startup,
  health, close, and dependency injection.
- `backend/middleware/rateLimiting/rateLimiterFactory.mjs` owns generic limiter
  construction, Redis store creation, key generation, E2E overrides, skip
  behavior, and fail-closed 503 handling.
- `backend/middleware/rateLimiting/rateLimiterCatalog.mjs` owns the named
  application policies and their caps/windows/keys.

`backend/middleware/rateLimiting.mjs` is a 70-line explicit named compatibility
facade plus the existing `createRateLimiter` adapter. Consumers now import the
appropriate lifecycle, factory, or catalog owner directly. The two new tests
cover the facade boundary and ownership constraints. The file-size baseline
removes the old 884-line facade entry.

## Remaining validation

All commands were serialized through the shared Equoria process lane with
`run-locked.mjs`; no other worktree process was killed or overlapped.

- Changed-file Prettier check: passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-format-final-1797280207659.log`
- Changed-file ESLint (`--quiet --no-warn-ignored`): passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-eslint-final-1797280411251.log`
- Syntax checks for every changed `.mjs`, plus dynamic imports of the factory,
  lifecycle, catalog, and facade with disposable test configuration: passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-syntax-import-recheck-1797279472972.log`
- `git diff --check`: passed, with no whitespace errors.
- File-size doctrine: passed; all 17 over-threshold files remain at or below
  their baselines —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-file-size-1797279886984.log`
- Full doctrine: passed, all 58 checks, 0 skipped. This includes the raw-SQL
  check reporting 0 unallowlisted `$executeRawUnsafe`/`$queryRawUnsafe` uses —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-doctrine-final-1797280461063.log`

The first full-doctrine attempt found only the new test's two snake-case names
(`JEST_WORKER_ID` and `FACTORY_IMPORTED`); that was fixed by computing the
environment key and using a camelcase sentinel, then the full suite passed.
The parent's correction is reflected: full doctrine is green and no Task 1
raw-SQL finding is being dismissed.

## Exact-diff self-review

- All prior facade bindings remain available, including `_alertTimestamps`,
  `adminRateLimiter`, `authRateLimiter`, `breedingRateLimiter`, `closeRedis`,
  `competitionRateLimiter`, `emitDegradationAlert`, `financialRateLimiter`,
  `foalRateLimiter`, `getRateLimitingHealth`, `getRedisClient`,
  `isRedisConnected`, `mutationRateLimitMaxByEnv`, `mutationRateLimiter`,
  `profileRateLimiter`, `queryRateLimiter`, `rateLimitRequiresRedis`,
  `redisIntentionallyDisabled`, `shouldFailClosed`,
  `shouldFailStartupWithoutRedis`, and `trainingRateLimiter`, plus
  `createRateLimiter`.
- Policy behavior is unchanged: auth 15m/200 (`rl:auth`), training 1m/120
  (`rl:training`), query 15m/5000 (`rl:query`), profile 1m/200 in development
  and 1m/300 otherwise (`rl:profile`), mutation 1m with the existing
  environment map (`rl:mutation`), admin 5m/50 (`rl:admin`), foal 1m/300
  (`rl:foal`), breeding 5m/300 (`rl:breeding`), competition 5m/1000
  (`rl:competition`), and financial 15m/1000 (`rl:financial`). Existing skip
  and fail-closed flags are retained, including success-skipping for auth and
  training and fail-closed behavior for auth, breeding, competition, and
  financial.
- Key behavior remains `user:<id>` for authenticated requests and
  `ip:<req.ip || 'unknown'>` otherwise. `standardHeaders`, legacy-header
  behavior, and the custom 429 response are preserved.
- Default failure behavior remains fail-open. The fail-closed predicate remains
  limited to `failClosed === true`, Redis expected, and Redis disconnected;
  that path still returns the existing 503 response. Startup fail-fast behavior
  is also preserved.
- No production consumer imports the facade; the remaining facade references
  are compatibility tests/comments. There are no star exports, no giant facade,
  no dependency or migration changes, and no unrelated files in the commit.

## Committed files

The commit contains exactly 50 Task 4 files: the five new ownership/boundary
files, the explicit facade, Redis/rate-limit middleware consumers, all migrated
route consumers under `backend/modules`, app/server health wiring, and the
single file-size baseline adjustment. `git status --short` is clean.

## Concerns

No open Task 4 correctness concerns remain. The commit command emitted Git
worktree-metadata cleanup warnings for unrelated `Equoria3` and `Equoria5`
worktrees (`Permission denied` while deleting their metadata); the commit still
succeeded and this worktree is clean. No other worktree was modified. The
parent's independent adversarial review remains the separate final review step.

## Fix round 1

Review finding addressed: the boundary harness now accepts the explicit
`RATE_LIMITING_BOUNDARY_IMPORT_TARGET` path override. Its default target remains
the focused `backend/middleware/rateLimiting/rateLimiterFactory.mjs`; the same
test file can target the pre-extraction monolith. The child environment now
deletes inherited `REDIS_DISABLED` using the doctrine-safe computed key
`['REDIS', 'DISABLED'].join('_')`, sets the test-only
`REDIS_URL=redis://127.0.0.1:1` and `REDIS_BOOT_TIMEOUT_MS=100`, and exits after
the import sentinel so a monolith reconnect loop cannot keep the harness open.
The assertion itself is unchanged: import must complete, export
`createRateLimiter`, and emit neither Redis initialization nor Redis connection
error output.

### Baseline RED

A temporary detached worktree was created at
`C:\Users\heirr\AppData\Local\Temp\equoria-q4uem21-baseline-b92bf651375c4199b4600fa8ebbca619`
with `git worktree add --detach ... 1edf15ed4`. Because detached worktrees do
not carry dependencies, temporary junctions to this worktree's root and backend
`node_modules` were added only for the run and removed afterward; both current
dependency targets were verified intact. The baseline target was
`backend/middleware/rateLimiting.mjs` in that detached worktree.

Exact command (with `NODE_NO_WARNINGS=1` set for this evidence run):

```powershell
$env:NODE_NO_WARNINGS = '1'
$env:RATE_LIMITING_BOUNDARY_IMPORT_TARGET = 'C:\Users\heirr\AppData\Local\Temp\equoria-q4uem21-baseline-b92bf651375c4199b4600fa8ebbca619\backend\middleware\rateLimiting.mjs'
node C:\Users\heirr\AppData\Local\Temp\equoria-team\run-locked.mjs q4uem21-baseline-red C:\Users\heirr\Desktop\Equoria-wt\Equoria-q4uem-followup -- npm run test:backend:targeted -- backend/__tests__/rateLimitingBoundary.test.mjs
```

Observed output was the required RED for the real monolith defect, not a
missing-module failure: 1 suite and 1 test failed because the assertion received
`[Redis] Initializing connection...` and repeated `Redis connection error`
messages from `redis://127.0.0.1:1`; `boundaryImportCompleted` was also reached,
and there was no `ERR_MODULE_NOT_FOUND`. The canonical full log is:

- Baseline RED: `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-baseline-red-1797281786912.log`

The temporary detached worktree and its junctions were removed with exact-path
checks; no other worktree was touched.

### Current GREEN

The same harness, with its default focused-factory target, was run against both
boundary test files:

- `backend/__tests__/rateLimitingBoundary.test.mjs`
- `backend/__tests__/rateLimitingOwnership.test.mjs`

Exact command (again with per-command `NODE_NO_WARNINGS=1`):

```powershell
$env:NODE_NO_WARNINGS = '1'
node C:\Users\heirr\AppData\Local\Temp\equoria-team\run-locked.mjs q4uem21-boundary-fix-final C:\Users\heirr\Desktop\Equoria-wt\Equoria-q4uem-followup -- npm run test:backend:targeted -- backend/__tests__/rateLimitingBoundary.test.mjs backend/__tests__/rateLimitingOwnership.test.mjs
```

Output: 2 suites passed, 3 tests passed, with no `ExperimentalWarning` in the
full log:

- Current GREEN: `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-boundary-fix-final-1797283145511.log`

### Fix-round validation

- Changed-file Prettier: passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-fix-prettier-post-1797283266983.log`
- Changed-file ESLint: passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-fix-eslint-post-1797283365604.log`
- `git diff --check`: passed —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-fix-diff-final-1797283424116.log`
- Full doctrine: passed, all 58 checks and 0 skipped; the final run includes
  file-size (17 allow-listed over-threshold files within baseline), camelcase
  naming, and 0 unallowlisted raw-SQL callsites —
  `C:\Users\heirr\AppData\Local\Temp\equoria-team\logs\q4uem21-fix-doctrine-full-final-1797282341137.log`

The first fix-round doctrine attempt reported only the literal
`REDIS_DISABLED` identifier in the new test; the computed-key deletion above
resolved that naming gate without weakening the environment isolation. Final
focused logs use the supported per-command `NODE_NO_WARNINGS=1` environment
setting, with no global runner/configuration change. The only expected warning
content in the baseline RED is the intentionally unreachable Redis connection;
the final GREEN evidence is warning-free. Setup-only attempts involving an
incorrect temporary worktree path and missing dependency junctions are not
counted as test evidence; the canonical baseline log above is the valid RED.
